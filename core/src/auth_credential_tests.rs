use super::*;

#[test]
fn email_validation_normalizes_and_rejects_malformed_or_oversized_input() {
    assert_eq!(
        validate_email("  User@Example.COM  ").unwrap(),
        "user@example.com"
    );
    for email in ["no-at-sign", "@example.com", "user@", ""] {
        assert_eq!(
            validate_email(email).unwrap_err().status(),
            StatusCode::BAD_REQUEST
        );
    }
    assert_eq!(
        validate_email(&format!("{}@example.com", "a".repeat(254)))
            .unwrap_err()
            .status(),
        StatusCode::BAD_REQUEST
    );
}

#[test]
fn password_policy_rejects_short_weak_common_and_oversized_passwords() {
    for password in [
        "short",
        "abcdefghijkl",
        "PASSWORD123!",
        "Administrator",
        "letmein123456",
        "qwerty123456",
    ] {
        assert_eq!(
            hash_password(password).unwrap_err().status(),
            StatusCode::BAD_REQUEST,
            "{password}"
        );
    }
    assert_eq!(
        hash_password(&"x".repeat(257)).unwrap_err().status(),
        StatusCode::BAD_REQUEST
    );
}

#[test]
fn password_hashes_are_salted_and_verify_only_the_original_secret() {
    let password = "A-safe-secret-2026";
    let first = hash_password(password).unwrap();
    let second = hash_password(password).unwrap();
    assert_ne!(first, second);
    let parsed = PasswordHash::new(&first).unwrap();
    assert!(
        Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok()
    );
    assert!(
        Argon2::default()
            .verify_password(b"incorrect-secret", &parsed)
            .is_err()
    );
    assert!(hash_password("a long lowercase passphrase").is_ok());
}

#[test]
fn credential_validation_rejects_email_before_hashing_the_password() {
    let credentials = Credentials {
        email: "invalid".into(),
        password: "valid-Password42!".into(),
        setup_token: None,
    };
    assert_eq!(
        validate_and_hash(credentials).unwrap_err().status(),
        StatusCode::BAD_REQUEST
    );
    assert!(valid_role("admin"));
    assert!(valid_role("editor"));
    for role in ["administrator", "Admin", "viewer", "", "admin "] {
        assert!(!valid_role(role));
    }
}

#[test]
fn invitation_and_recovery_tokens_are_unique_hashed_and_time_limited() {
    let before = chrono::Utc::now().timestamp();
    let invitation = new_invitation();
    let second = new_invitation();
    let recovery = new_password_recovery();
    let after = chrono::Utc::now().timestamp();
    assert_eq!(invitation.0.len(), 64);
    assert!(invitation.0.chars().all(|value| value.is_ascii_hexdigit()));
    assert_ne!(invitation.0, second.0);
    assert_ne!(invitation.0, recovery.0);
    for (token, stored, expiry) in [&invitation, &recovery] {
        assert_eq!(stored, &hash_token(token));
        assert_ne!(token, stored);
        assert!(*expiry > before);
    }
    assert!((before + INVITATION_SECONDS..=after + INVITATION_SECONDS).contains(&invitation.2));
    assert!(
        (before + PASSWORD_RECOVERY_SECONDS..=after + PASSWORD_RECOVERY_SECONDS)
            .contains(&recovery.2)
    );
    assert_ne!(hash_token("Token"), hash_token("token"));
}

#[test]
fn session_cookie_parser_matches_the_exact_cookie_name_in_any_position() {
    let mut headers = HeaderMap::new();
    assert_eq!(session_token(&headers), None);
    headers.insert(
        COOKIE,
        format!("analytics=1; {SESSION_COOKIE}=secret; other=2")
            .parse()
            .unwrap(),
    );
    assert_eq!(session_token(&headers), Some("secret"));
    headers.insert(
        COOKIE,
        format!("prefix_{SESSION_COOKIE}=wrong").parse().unwrap(),
    );
    assert_eq!(session_token(&headers), None);
    headers.insert(
        COOKIE,
        axum::http::HeaderValue::from_bytes(&[0xff]).unwrap(),
    );
    assert_eq!(session_token(&headers), None);
}

#[test]
fn user_agent_falls_back_when_absent_or_not_utf8() {
    let mut headers = HeaderMap::new();
    assert_eq!(user_agent(&headers), "Unknown device");
    headers.insert("user-agent", "Browser 1.0".parse().unwrap());
    assert_eq!(user_agent(&headers), "Browser 1.0");
    headers.insert(
        "user-agent",
        axum::http::HeaderValue::from_bytes(&[0xff]).unwrap(),
    );
    assert_eq!(user_agent(&headers), "Unknown device");
}
