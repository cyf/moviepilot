use chrono::TimeDelta;
use moviepilot_core::{
    accounts::{generate_totp_at, Access, Accounts, MfaVerificationMethod, Role},
    db::Database,
    mcp::McpConfig,
    vault::Vault,
    AppError, Engine, Result,
};
use reqwest::StatusCode;
use serde_json::{json, Value};
use std::{collections::BTreeSet, sync::Arc};

struct FixtureVault;

impl Vault for FixtureVault {
    fn get(&self, _: &str) -> Result<String> {
        Err(AppError::new(
            "credentials",
            "Fixture credential unavailable.",
        ))
    }

    fn set(&self, _: &str, _: &str) -> Result<()> {
        Ok(())
    }
}

fn current_unix_seconds() -> u64 {
    chrono::Utc::now().timestamp().max(0) as u64
}

#[test]
fn totp_clock_skew_replay_and_recovery_codes_are_enforced() {
    let root = tempfile::tempdir().unwrap();
    let database = Database::open(&root.path().join("moviepilot.db")).unwrap();
    let accounts = Accounts::new(&database);
    let password = uuid::Uuid::new_v4().simple().to_string();
    let owner = accounts.initialize("owner", &password).unwrap();

    let setup = accounts.mfa_setup(owner.id, Some("MoviePilot")).unwrap();
    assert!(setup.otpauth_uri.starts_with("otpauth://totp/"));
    assert!(setup.otpauth_uri.contains(&setup.secret));

    let t0 = 1_700_000_010u64;
    let code_t0 = generate_totp_at(&setup.secret, t0).unwrap();
    let recovery = accounts.mfa_enable_at(owner.id, &code_t0, t0).unwrap();
    assert_eq!(recovery.recovery_codes.len(), 8);

    // Replaying the same time step must fail.
    assert_eq!(
        accounts
            .mfa_verify_at(owner.id, &code_t0, t0)
            .unwrap_err()
            .code,
        "mfa_code_replayed"
    );

    // Previous step (-1) is within skew, but <= last_verified_step so it is rejected as replayed.
    let code_prev = generate_totp_at(&setup.secret, t0 - 30).unwrap();
    assert_eq!(
        accounts
            .mfa_verify_at(owner.id, &code_prev, t0)
            .unwrap_err()
            .code,
        "mfa_code_replayed"
    );

    // +1 step is accepted via bounded clock skew.
    let code_next = generate_totp_at(&setup.secret, t0 + 30).unwrap();
    let outcome = accounts.mfa_verify_at(owner.id, &code_next, t0).unwrap();
    assert!(outcome.verified);
    assert_eq!(outcome.method, MfaVerificationMethod::Totp);

    // +2 steps is outside +/-1 skew window.
    let code_far = generate_totp_at(&setup.secret, t0 + 60).unwrap();
    assert_eq!(
        accounts
            .mfa_verify_at(owner.id, &code_far, t0)
            .unwrap_err()
            .code,
        "mfa_invalid_code"
    );

    // Recovery code is single-use and case/hyphen-insensitive.
    let first_recovery = recovery.recovery_codes[0]
        .replace('-', " ")
        .to_ascii_lowercase();
    let recovery_outcome = accounts
        .mfa_verify_at(owner.id, &first_recovery, t0)
        .unwrap();
    assert_eq!(recovery_outcome.method, MfaVerificationMethod::RecoveryCode);
    assert_eq!(recovery_outcome.recovery_codes_remaining, 7);

    assert_eq!(
        accounts
            .mfa_verify_at(owner.id, &recovery.recovery_codes[0], t0)
            .unwrap_err()
            .code,
        "mfa_invalid_code"
    );
}

#[tokio::test]
async fn mfa_remote_routes_cover_enrollment_challenge_recovery_disable_and_secret_safety() {
    let profile = tempfile::tempdir().unwrap();
    let engine = Engine::with_vault(profile.path(), Arc::new(FixtureVault)).unwrap();
    let accounts = Accounts::new(&engine.db);
    let password = uuid::Uuid::new_v4().simple().to_string();
    let owner = accounts.initialize("owner", &password).unwrap();

    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    engine
        .save_mcp_config(McpConfig {
            enabled: true,
            port,
            tools: vec!["moviepilot_dashboard".into()],
            ..Default::default()
        })
        .await
        .unwrap();

    let base = format!("http://127.0.0.1:{port}");
    let http = reqwest::Client::builder().no_proxy().build().unwrap();

    // Unauthenticated request is rejected.
    assert_eq!(
        http.get(format!("{base}/api/v1/mfa/status"))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::UNAUTHORIZED
    );

    // MCP token is forbidden on MFA routes.
    let mcp = accounts
        .issue_token(
            owner.id,
            Access::Mcp {
                tools: BTreeSet::from(["moviepilot_dashboard".into()]),
            },
            TimeDelta::days(1),
        )
        .unwrap();
    assert_eq!(
        http.get(format!("{base}/api/v1/mfa/status"))
            .bearer_auth(&mcp.token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::FORBIDDEN
    );

    // Compatibility API token works on /api/v1/mfa/*.
    let rest = accounts
        .issue_token(
            owner.id,
            Access::Rest {
                operations: BTreeSet::from(["compatibility_api".into()]),
            },
            TimeDelta::days(1),
        )
        .unwrap();
    let token = &rest.token;

    // Initial status: disabled, not pending, 0 recovery codes.
    let status: Value = http
        .get(format!("{base}/api/v1/mfa/status"))
        .bearer_auth(token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(status["success"], true);
    assert_eq!(status["data"]["enabled"], false);
    assert_eq!(status["data"]["pending"], false);
    assert_eq!(status["data"]["recovery_codes_remaining"], 0);

    // Setup generates secret and otpauth URI.
    let setup: Value = http
        .post(format!("{base}/api/v1/mfa/setup"))
        .bearer_auth(token)
        .json(&json!({"issuer": "MoviePilot"}))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    let secret = setup["data"]["secret"].as_str().unwrap().to_owned();
    let uri = setup["data"]["otpauth_uri"].as_str().unwrap();
    assert!(!secret.is_empty());
    assert!(uri.starts_with("otpauth://totp/"));
    assert!(uri.contains(&format!("secret={secret}")));

    // Invalid code cannot enable MFA.
    let bad_enable = http
        .post(format!("{base}/api/v1/mfa/enable"))
        .bearer_auth(token)
        .json(&json!({"code": "000000"}))
        .send()
        .await
        .unwrap();
    if bad_enable.status().is_success() {
        // Guard against the 1-in-1,000,000 chance that 000000 is valid right now.
        let retry = http
            .post(format!("{base}/api/v1/mfa/enable"))
            .bearer_auth(token)
            .json(&json!({"code": "999999"}))
            .send()
            .await
            .unwrap();
        assert_eq!(retry.status(), StatusCode::CONFLICT);
    } else {
        assert_eq!(bad_enable.status(), StatusCode::BAD_REQUEST);
    }

    // Enable MFA using a valid TOTP code from the previous step (-30s) so current and +30s steps remain unused.
    let now = current_unix_seconds();
    let enable_code = generate_totp_at(&secret, now.saturating_sub(30)).unwrap();
    let enabled: Value = http
        .post(format!("{base}/api/v1/mfa/enable"))
        .bearer_auth(token)
        .json(&json!({"code": enable_code}))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    let recovery_codes: Vec<String> = enabled["data"]["recovery_codes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap().to_owned())
        .collect();
    assert_eq!(recovery_codes.len(), 8);

    // Once enabled, setup/generate must refuse to return the secret again.
    let repeat_setup = http
        .post(format!("{base}/api/v1/mfa/generate"))
        .bearer_auth(token)
        .send()
        .await
        .unwrap();
    assert_eq!(repeat_setup.status(), StatusCode::CONFLICT);
    let repeat_body: Value = repeat_setup.json().await.unwrap();
    assert!(!repeat_body.to_string().contains(&secret));

    // Status never leaks the secret or recovery codes.
    let status_after: Value = http
        .get(format!("{base}/api/v1/mfa/status"))
        .bearer_auth(token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(status_after["data"]["enabled"], true);
    assert_eq!(status_after["data"]["pending"], false);
    assert_eq!(status_after["data"]["recovery_codes_remaining"], 8);
    assert!(status_after["data"].get("secret").is_none());
    assert!(status_after["data"].get("recovery_codes").is_none());

    // Stored DB record must not contain plaintext recovery codes.
    let stored = engine
        .db
        .get::<Value>("account_mfa", &owner.id.to_string())
        .unwrap()
        .unwrap();
    let stored_json = stored.to_string();
    for code in &recovery_codes {
        assert!(!stored_json.contains(code));
    }

    // Challenge with current-step TOTP code succeeds, and replaying it fails.
    let challenge_code = generate_totp_at(&secret, now).unwrap();
    let challenge_ok: Value = http
        .post(format!("{base}/api/v1/mfa/challenge"))
        .bearer_auth(token)
        .json(&json!({"code": challenge_code}))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(challenge_ok["data"]["verified"], true);
    assert_eq!(challenge_ok["data"]["method"], "totp");

    let replay = http
        .post(format!("{base}/api/v1/mfa/verify"))
        .bearer_auth(token)
        .json(&json!({"code": challenge_code}))
        .send()
        .await
        .unwrap();
    assert_eq!(replay.status(), StatusCode::BAD_REQUEST);
    let replay_body: Value = replay.json().await.unwrap();
    assert_eq!(replay_body["error"]["code"], "mfa_code_replayed");

    // Verify and consume a single-use recovery code.
    let used_recovery = &recovery_codes[0];
    let recovery_ok: Value = http
        .post(format!("{base}/api/v1/mfa/recovery-codes/verify"))
        .bearer_auth(token)
        .json(&json!({"code": used_recovery}))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(recovery_ok["data"]["verified"], true);
    assert_eq!(recovery_ok["data"]["method"], "recovery_code");
    assert_eq!(recovery_ok["data"]["recovery_codes_remaining"], 7);

    // Reusing the same recovery code fails.
    let recovery_reuse = http
        .post(format!("{base}/api/v1/mfa/recovery-codes/verify"))
        .bearer_auth(token)
        .json(&json!({"code": used_recovery}))
        .send()
        .await
        .unwrap();
    assert_eq!(recovery_reuse.status(), StatusCode::BAD_REQUEST);

    // Regenerate recovery codes using next-step (+30s) TOTP code; old recovery codes are invalidated.
    let regen_code = generate_totp_at(&secret, now + 30).unwrap();
    let regenerated: Value = http
        .post(format!("{base}/api/v1/mfa/recovery-codes/regenerate"))
        .bearer_auth(token)
        .json(&json!({"code": regen_code}))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    let new_recovery_codes: Vec<String> = regenerated["data"]["recovery_codes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap().to_owned())
        .collect();
    assert_eq!(new_recovery_codes.len(), 8);
    assert_ne!(new_recovery_codes, recovery_codes);

    // Old unused recovery code is no longer valid.
    assert_eq!(
        http.post(format!("{base}/api/v1/mfa/recovery-codes/verify"))
            .bearer_auth(token)
            .json(&json!({"code": recovery_codes[1]}))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::BAD_REQUEST
    );

    // Disable MFA using one of the new recovery codes.
    let disable_ok: Value = http
        .post(format!("{base}/api/v1/mfa/disable"))
        .bearer_auth(token)
        .json(&json!({"code": new_recovery_codes[0]}))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(disable_ok["success"], true);

    let status_final: Value = http
        .get(format!("{base}/api/v1/mfa/status"))
        .bearer_auth(token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(status_final["data"]["enabled"], false);
    assert_eq!(status_final["data"]["pending"], false);
    assert_eq!(status_final["data"]["recovery_codes_remaining"], 0);

    // Desktop session for a Viewer account can manage its own MFA independently.
    let viewer = accounts.create("viewer", &password, Role::Viewer).unwrap();
    let viewer_session = accounts
        .issue_token(viewer.id, Access::Desktop, TimeDelta::hours(1))
        .unwrap();
    let viewer_setup: Value = http
        .post(format!("{base}/api/v1/mfa/setup"))
        .bearer_auth(&viewer_session.token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(!viewer_setup["data"]["secret"].as_str().unwrap().is_empty());

    engine.stop_mcp_server().await.unwrap();
}
