use anyhow::{Context, Result, bail};
use async_trait::async_trait;
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    message::{Mailbox, MultiPart},
    transport::smtp::authentication::Credentials,
};
use serde::Serialize;
use std::{path::PathBuf, sync::Arc};
use uuid::Uuid;

#[derive(Clone)]
pub struct Mailer {
    transport: Arc<dyn MailTransport>,
    from: Mailbox,
    public_url: String,
}

#[derive(Clone, Serialize)]
pub struct MailStatus {
    pub transport: String,
    pub configured: bool,
    pub from: String,
    pub automatic_delivery: bool,
}

#[async_trait]
trait MailTransport: Send + Sync {
    async fn send(&self, message: Message) -> Result<()>;
    fn name(&self) -> &'static str;
    fn automatic_delivery(&self) -> bool;
}

struct DisabledTransport;

#[async_trait]
impl MailTransport for DisabledTransport {
    async fn send(&self, _message: Message) -> Result<()> {
        bail!("Email delivery is disabled")
    }

    fn name(&self) -> &'static str {
        "disabled"
    }

    fn automatic_delivery(&self) -> bool {
        false
    }
}

struct FileTransport {
    directory: PathBuf,
}

#[async_trait]
impl MailTransport for FileTransport {
    async fn send(&self, message: Message) -> Result<()> {
        tokio::fs::create_dir_all(&self.directory).await?;
        let path = self
            .directory
            .join(format!("{}.eml", Uuid::new_v4().simple()));
        tokio::fs::write(path, message.formatted()).await?;
        Ok(())
    }

    fn name(&self) -> &'static str {
        "file"
    }

    fn automatic_delivery(&self) -> bool {
        false
    }
}

struct SmtpTransport {
    transport: AsyncSmtpTransport<Tokio1Executor>,
}

#[async_trait]
impl MailTransport for SmtpTransport {
    async fn send(&self, message: Message) -> Result<()> {
        self.transport
            .send(message)
            .await
            .context("SMTP delivery failed")?;
        Ok(())
    }

    fn name(&self) -> &'static str {
        "smtp"
    }

    fn automatic_delivery(&self) -> bool {
        true
    }
}

impl Mailer {
    pub fn from_env(production: bool) -> Result<Self> {
        let transport_name =
            std::env::var("CMS_MAIL_TRANSPORT").unwrap_or_else(|_| "disabled".to_string());
        let from_value = std::env::var("CMS_MAIL_FROM")
            .unwrap_or_else(|_| "BenriCMS <no-reply@localhost>".to_string());
        let from = from_value
            .parse::<Mailbox>()
            .context("CMS_MAIL_FROM must be a valid mailbox")?;
        let public_url = std::env::var("CMS_PUBLIC_URL")
            .unwrap_or_else(|_| "http://localhost:3000".to_string())
            .trim_end_matches('/')
            .to_string();

        let transport: Arc<dyn MailTransport> = match transport_name.as_str() {
            "disabled" => Arc::new(DisabledTransport),
            "file" => {
                if production {
                    bail!("CMS_MAIL_TRANSPORT=file is not allowed in production");
                }
                let directory = std::env::var("CMS_MAIL_FILE_DIR")
                    .map(PathBuf::from)
                    .unwrap_or_else(|_| PathBuf::from("mail-preview"));
                Arc::new(FileTransport { directory })
            }
            "smtp" => Arc::new(SmtpTransport {
                transport: smtp_transport(production)?,
            }),
            other => bail!("Unsupported CMS_MAIL_TRANSPORT '{other}'; use disabled, file, or smtp"),
        };

        Ok(Self {
            transport,
            from,
            public_url,
        })
    }

    pub fn status(&self) -> MailStatus {
        MailStatus {
            transport: self.transport.name().to_string(),
            configured: self.transport.name() != "disabled",
            from: self.from.to_string(),
            automatic_delivery: self.transport.automatic_delivery(),
        }
    }

    pub fn invitation_url(&self, token: &str) -> String {
        format!(
            "{}/accept-invite?token={}",
            self.public_url,
            url_encode_token(token)
        )
    }

    pub fn password_recovery_url(&self, token: &str) -> String {
        format!(
            "{}/reset-password?token={}",
            self.public_url,
            url_encode_token(token)
        )
    }

    pub async fn send_invitation(&self, recipient: &str, token: &str) -> Result<()> {
        let url = self.invitation_url(token);
        self.send(
            recipient,
            "You have been invited to BenriCMS",
            format!(
                "You have been invited to BenriCMS.\n\nSet your password within 48 hours:\n{url}\n"
            ),
            format!(
                "<h1>You have been invited</h1><p>Set your BenriCMS password within 48 hours.</p><p><a href=\"{url}\">Set your password</a></p>"
            ),
        )
        .await
    }

    pub async fn send_test(&self, recipient: &str) -> Result<()> {
        self.send(
            recipient,
            "BenriCMS email test",
            "Your BenriCMS email delivery configuration is working.".to_string(),
            "<h1>Email delivery is working</h1><p>Your BenriCMS configuration successfully sent this message.</p>".to_string(),
        )
        .await
    }

    pub async fn send_password_recovery(&self, recipient: &str, token: &str) -> Result<()> {
        let url = self.password_recovery_url(token);
        self.send(
            recipient,
            "Reset your BenriCMS password",
            format!(
                "A password reset was requested for your BenriCMS account.\n\nReset it within one hour:\n{url}\n\nIf you did not request this, ignore this message.\n"
            ),
            format!(
                "<h1>Reset your password</h1><p>A password reset was requested for your BenriCMS account.</p><p><a href=\"{url}\">Reset your password</a></p><p>This link expires in one hour. If you did not request this, ignore this message.</p>"
            ),
        )
        .await
    }

    async fn send(
        &self,
        recipient: &str,
        subject: &str,
        plain: String,
        html: String,
    ) -> Result<()> {
        let recipient = recipient
            .parse::<Mailbox>()
            .context("Recipient is not a valid email address")?;
        let message = Message::builder()
            .from(self.from.clone())
            .to(recipient)
            .subject(subject)
            .multipart(MultiPart::alternative_plain_html(plain, html))?;
        self.transport.send(message).await
    }
}

fn smtp_transport(production: bool) -> Result<AsyncSmtpTransport<Tokio1Executor>> {
    let host = required_env("CMS_SMTP_HOST")?;
    let security = std::env::var("CMS_SMTP_SECURITY").unwrap_or_else(|_| "starttls".to_string());
    let default_port = if security == "tls" { 465 } else { 587 };
    let port = std::env::var("CMS_SMTP_PORT")
        .ok()
        .map(|value| {
            value
                .parse::<u16>()
                .context("CMS_SMTP_PORT must be a number")
        })
        .transpose()?
        .unwrap_or(default_port);

    let mut builder = match security.as_str() {
        "starttls" => AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&host)?,
        "tls" => AsyncSmtpTransport::<Tokio1Executor>::relay(&host)?,
        "none" if !production => AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&host),
        "none" => bail!("Unencrypted SMTP is not allowed in production"),
        _ => bail!("CMS_SMTP_SECURITY must be starttls, tls, or none"),
    }
    .port(port);

    match (
        std::env::var("CMS_SMTP_USERNAME").ok(),
        std::env::var("CMS_SMTP_PASSWORD").ok(),
    ) {
        (Some(username), Some(password)) => {
            builder = builder.credentials(Credentials::new(username, password));
        }
        (None, None) if !production => {}
        (None, None) => bail!("SMTP credentials are required in production"),
        _ => bail!("CMS_SMTP_USERNAME and CMS_SMTP_PASSWORD must be provided together"),
    }

    Ok(builder.build())
}

fn required_env(name: &str) -> Result<String> {
    std::env::var(name).with_context(|| format!("{name} is required for SMTP delivery"))
}

fn url_encode_token(token: &str) -> String {
    token
        .bytes()
        .flat_map(|byte| {
            if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
                vec![byte as char]
            } else {
                format!("%{byte:02X}").chars().collect()
            }
        })
        .collect()
}


#[cfg(test)]
#[path = "mailer_tests.rs"]
mod tests;

#[cfg(test)]
pub(crate) use tests::test_mailer;
