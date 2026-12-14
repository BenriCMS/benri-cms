pub(crate) fn test_mailer() -> Mailer {
    Mailer {
        transport: Arc::new(DisabledTransport),
        from: "BenriCMS <no-reply@example.test>".parse().unwrap(),
        public_url: "https://example.test".into(),
    }
}

use super::*;
use std::sync::Mutex;

#[derive(Default)]
struct CaptureTransport(Mutex<Vec<String>>);
#[async_trait]
impl MailTransport for CaptureTransport {
    async fn send(&self, message: Message) -> Result<()> {
        self.0
            .lock()
            .unwrap()
            .push(String::from_utf8(message.formatted()).unwrap());
        Ok(())
    }
    fn name(&self) -> &'static str {
        "capture"
    }
    fn automatic_delivery(&self) -> bool {
        true
    }
}

#[test]
fn tokens_are_percent_encoded_as_utf8_bytes_and_safe_characters_are_preserved() {
    let mailer = test_mailer();
    assert_eq!(
        mailer.invitation_url("safe_AZ-09.~"),
        "https://example.test/accept-invite?token=safe_AZ-09.~"
    );
    assert_eq!(
        mailer.password_recovery_url("a+b&c=ż"),
        "https://example.test/reset-password?token=a%2Bb%26c%3D%C5%BC"
    );
    assert_eq!(url_encode_token("\"<> #/?"), "%22%3C%3E%20%23%2F%3F");
}

#[tokio::test]
async fn disabled_mail_reports_manual_configuration_and_never_succeeds_at_delivery() {
    let mailer = test_mailer();
    let status = mailer.status();
    assert_eq!(status.transport, "disabled");
    assert!(!status.configured);
    assert!(!status.automatic_delivery);
    assert!(
        mailer
            .send_test("recipient@example.test")
            .await
            .unwrap_err()
            .to_string()
            .contains("disabled")
    );
    assert!(
        mailer
            .send_test("not an email")
            .await
            .unwrap_err()
            .to_string()
            .contains("Recipient")
    );
}

#[tokio::test]
async fn invitations_recovery_and_test_messages_are_multipart_and_do_not_inject_token_markup() {
    let transport = Arc::new(CaptureTransport::default());
    let mut mailer = test_mailer();
    mailer.transport = transport.clone();
    mailer
        .send_invitation("Member <member@example.test>", "a&b\"")
        .await
        .unwrap();
    mailer
        .send_password_recovery("member@example.test", "recovery+token")
        .await
        .unwrap();
    mailer.send_test("member@example.test").await.unwrap();
    let messages = transport.0.lock().unwrap();
    assert_eq!(messages.len(), 3);
    for message in messages.iter() {
        assert!(message.contains("multipart/alternative"));
        assert!(message.contains("text/plain"));
        assert!(message.contains("text/html"));
        assert!(message.contains("member@example.test"));
        assert!(message.contains("no-reply@example.test"));
    }
    assert!(messages[0].contains("a%26b%22"));
    assert!(!messages[0].contains("a&b\""));
    assert!(messages[1].contains("recovery%2Btoken"));
    assert!(messages[2].contains("BenriCMS email test"));
    assert!(mailer.status().configured);
    assert!(mailer.status().automatic_delivery);
}

#[tokio::test]
async fn file_delivery_creates_unique_message_files_and_surfaces_write_failures() {
    let directory = std::env::temp_dir().join(format!("benri-mail-tests-{}", Uuid::new_v4()));
    let transport = Arc::new(FileTransport {
        directory: directory.clone(),
    });
    let mut mailer = test_mailer();
    mailer.transport = transport;
    mailer.send_test("member@example.test").await.unwrap();
    mailer.send_test("member@example.test").await.unwrap();
    let paths = std::fs::read_dir(&directory)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect::<Vec<_>>();
    assert_eq!(paths.len(), 2);
    assert_ne!(paths[0], paths[1]);
    for path in &paths {
        assert_eq!(path.extension().unwrap(), "eml");
        assert!(
            std::fs::read_to_string(path)
                .unwrap()
                .contains("BenriCMS email test")
        );
    }
    assert_eq!(mailer.status().transport, "file");
    assert!(!mailer.status().automatic_delivery);
    mailer.transport = Arc::new(FileTransport {
        directory: paths[0].join("not-a-directory"),
    });
    assert!(mailer.send_test("member@example.test").await.is_err());
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn environment_configuration_is_validated_in_isolated_processes() {
    if let Ok(case) = std::env::var("BENRI_MAILER_TEST_CASE") {
        match case.as_str() {
            "default" => {
                let mailer = Mailer::from_env(false).unwrap();
                assert!(!mailer.status().configured);
                assert!(
                    mailer
                        .invitation_url("x")
                        .starts_with("http://localhost:3000/")
                );
            }
            "file" => {
                let mailer = Mailer::from_env(false).unwrap();
                assert_eq!(mailer.status().transport, "file");
                assert_eq!(
                    mailer.invitation_url("x"),
                    "https://mail.example.test/accept-invite?token=x"
                );
            }
            "file-production" => assert!(
                Mailer::from_env(true)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("not allowed in production")
            ),
            "bad-from" => assert!(
                Mailer::from_env(false)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("valid mailbox")
            ),
            "unknown" => assert!(
                Mailer::from_env(false)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("Unsupported")
            ),
            "smtp-missing-host" => assert!(
                Mailer::from_env(false)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("CMS_SMTP_HOST")
            ),
            "smtp-bad-port" => assert!(
                Mailer::from_env(false)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("must be a number")
            ),
            "smtp-production-none" => assert!(
                Mailer::from_env(true)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("Unencrypted")
            ),
            "smtp-unknown-security" => assert!(
                Mailer::from_env(false)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("must be starttls")
            ),
            "smtp-partial-credentials" => assert!(
                Mailer::from_env(false)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("provided together")
            ),
            "smtp-production-no-credentials" => assert!(
                Mailer::from_env(true)
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("required in production")
            ),
            "smtp" | "smtp-tls" | "smtp-starttls" => {
                let status = Mailer::from_env(false).unwrap().status();
                assert_eq!(status.transport, "smtp");
                assert!(status.automatic_delivery);
            }
            _ => panic!("Unknown fixture case"),
        }
        return;
    }
    let cases: Vec<(&str, Vec<(&str, &str)>)> = vec![
        ("default", vec![]),
        (
            "file",
            vec![
                ("CMS_MAIL_TRANSPORT", "file"),
                ("CMS_PUBLIC_URL", "https://mail.example.test///"),
            ],
        ),
        ("file-production", vec![("CMS_MAIL_TRANSPORT", "file")]),
        ("bad-from", vec![("CMS_MAIL_FROM", "invalid")]),
        ("unknown", vec![("CMS_MAIL_TRANSPORT", "unsupported")]),
        ("smtp-missing-host", vec![("CMS_MAIL_TRANSPORT", "smtp")]),
        (
            "smtp-bad-port",
            vec![
                ("CMS_MAIL_TRANSPORT", "smtp"),
                ("CMS_SMTP_HOST", "localhost"),
                ("CMS_SMTP_PORT", "bad"),
            ],
        ),
        (
            "smtp-production-none",
            vec![
                ("CMS_MAIL_TRANSPORT", "smtp"),
                ("CMS_SMTP_HOST", "localhost"),
                ("CMS_SMTP_SECURITY", "none"),
            ],
        ),
        (
            "smtp-unknown-security",
            vec![
                ("CMS_MAIL_TRANSPORT", "smtp"),
                ("CMS_SMTP_HOST", "localhost"),
                ("CMS_SMTP_SECURITY", "invalid"),
            ],
        ),
        (
            "smtp-partial-credentials",
            vec![
                ("CMS_MAIL_TRANSPORT", "smtp"),
                ("CMS_SMTP_HOST", "localhost"),
                ("CMS_SMTP_SECURITY", "none"),
                ("CMS_SMTP_USERNAME", "test"),
            ],
        ),
        (
            "smtp-production-no-credentials",
            vec![
                ("CMS_MAIL_TRANSPORT", "smtp"),
                ("CMS_SMTP_HOST", "localhost"),
            ],
        ),
        (
            "smtp",
            vec![
                ("CMS_MAIL_TRANSPORT", "smtp"),
                ("CMS_SMTP_HOST", "localhost"),
                ("CMS_SMTP_SECURITY", "none"),
            ],
        ),
        (
            "smtp-tls",
            vec![
                ("CMS_MAIL_TRANSPORT", "smtp"),
                ("CMS_SMTP_HOST", "localhost"),
                ("CMS_SMTP_SECURITY", "tls"),
                ("CMS_SMTP_USERNAME", "test"),
                ("CMS_SMTP_PASSWORD", "test"),
            ],
        ),
        (
            "smtp-starttls",
            vec![
                ("CMS_MAIL_TRANSPORT", "smtp"),
                ("CMS_SMTP_HOST", "localhost"),
                ("CMS_SMTP_SECURITY", "starttls"),
            ],
        ),
    ];
    for (case, variables) in cases {
        let mut command = std::process::Command::new(std::env::current_exe().unwrap());
        command.args([
            "--exact",
            "mailer::tests::environment_configuration_is_validated_in_isolated_processes",
            "--nocapture",
        ]);
        for variable in [
            "CMS_MAIL_TRANSPORT",
            "CMS_MAIL_FROM",
            "CMS_MAIL_FILE_DIR",
            "CMS_PUBLIC_URL",
            "CMS_SMTP_HOST",
            "CMS_SMTP_PORT",
            "CMS_SMTP_SECURITY",
            "CMS_SMTP_USERNAME",
            "CMS_SMTP_PASSWORD",
        ] {
            command.env_remove(variable);
        }
        command.env("BENRI_MAILER_TEST_CASE", case);
        for (key, value) in variables {
            command.env(key, value);
        }
        let output = command.output().unwrap();
        assert!(
            output.status.success(),
            "{case}: {}",
            String::from_utf8_lossy(&output.stdout)
        );
    }
}
