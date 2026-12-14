use super::session_idle_window;

#[test]
fn demo_session_survives_inactivity_until_absolute_expiry() {
    let lifetime = 7 * 24 * 60 * 60;
    let created = 1_800_000_000;
    let window = session_idle_window(lifetime, 60 * 60, true);
    // Even a never-used session survives every idle cutoff while valid.
    for elapsed in [60 * 60 + 1, 24 * 60 * 60, lifetime - 1] {
        assert!(created > created + elapsed - window);
    }
    assert_eq!(window, lifetime);
}

#[test]
fn regular_session_keeps_configured_idle_expiry() {
    assert_eq!(
        session_idle_window(7 * 24 * 60 * 60, 60 * 60, false),
        60 * 60
    );
    assert_eq!(session_idle_window(24 * 60 * 60, 15 * 60, false), 15 * 60);
}
