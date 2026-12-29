#[path = "common/extism_fixture.rs"]
mod extism_fixture;

use moviepilot_core::{
    accounts::{Access, Accounts},
    mcp::McpConfig,
    models::{
        PostprocessPhase, PostprocessPolicy, PostprocessScrape, PostprocessState, PostprocessTask,
    },
    vault::Vault,
    Engine, Result,
};
use reqwest::StatusCode;
use serde_json::{json, Value};
use std::{
    collections::{BTreeSet, HashMap},
    fs,
    sync::{Arc, Mutex},
};
use tempfile::tempdir;

#[derive(Default)]
struct MemoryVault(Mutex<HashMap<String, String>>);
impl Vault for MemoryVault {
    fn get(&self, key: &str) -> Result<String> {
        Ok(self.0.lock().unwrap().get(key).cloned().unwrap_or_default())
    }
    fn set(&self, key: &str, value: &str) -> Result<()> {
        self.0.lock().unwrap().insert(key.into(), value.into());
        Ok(())
    }
}

async fn setup_server() -> (
    tempfile::TempDir,
    Arc<Engine>,
    String,
    String,
    reqwest::Client,
) {
    let profile = tempdir().unwrap();
    let package = profile.path().join("source");
    fs::create_dir(&package).unwrap();
    extism_fixture::compile_wasm(
        profile.path(),
        "parity_plugin",
        r##"
#[no_mangle]
pub extern "C" fn moviepilot_invoke() -> i32 {
    let input = read_input();
    write_output(&format!(r#"{{"result":{input}}}"#));
    0
}
"##,
        &package.join("parity_plugin.wasm"),
    );
    let manifest = json!({
        "id": "parity_plugin",
        "name": "Parity plugin",
        "version": "1.0.0",
        "sdk_version": 1,
        "wasm": "parity_plugin.wasm",
        "capabilities": ["echo"],
        "configuration": [
            {"key": "greeting", "kind": "string", "label": {"en": "Greeting"}, "default": "Hello"}
        ]
    });
    fs::write(package.join("manifest.json"), manifest.to_string()).unwrap();

    let engine = Engine::with_vault(profile.path(), Arc::new(MemoryVault::default())).unwrap();
    let preview = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    let installed = engine.install_plugin(&preview.token).await.unwrap();
    engine
        .set_plugin_enabled(&installed.id, &installed.revision, true)
        .await
        .unwrap();

    let accounts = Accounts::new(&engine.db);
    let password = uuid::Uuid::new_v4().simple().to_string();
    let owner = accounts.initialize("owner", &password).unwrap();
    let issued = accounts
        .issue_token(
            owner.id,
            Access::Rest {
                operations: BTreeSet::from(["compatibility_api".into()]),
            },
            chrono::TimeDelta::days(1),
        )
        .unwrap();

    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap()
        .port();
    engine
        .save_mcp_config(McpConfig {
            enabled: true,
            port,
            ..Default::default()
        })
        .await
        .unwrap();

    let base = format!("http://127.0.0.1:{port}");
    let http = reqwest::Client::builder().no_proxy().build().unwrap();
    (profile, engine, base, issued.token, http)
}

#[tokio::test]
async fn transfer_history_cleanup_and_discard_routes_work_end_to_end() {
    let (_profile, engine, base, token, http) = setup_server().await;

    // Auth required
    assert_eq!(
        http.post(format!(
            "{base}/api/v1/history/transfer/hist-1/cleanup-resolved"
        ))
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        http.post(format!(
            "{base}/api/v1/history/transfer/hist-1/discard-corrupt"
        ))
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::UNAUTHORIZED
    );

    // Missing history record returns success=false
    let missing_cleanup: Value = http
        .post(format!(
            "{base}/api/v1/history/transfer/missing-id/cleanup-resolved"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(missing_cleanup["success"], false);

    let missing_discard: Value = http
        .post(format!(
            "{base}/api/v1/history/transfer/missing-id/discard-corrupt"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(missing_discard["success"], false);
    assert!(missing_discard["data"].is_null());

    // Seed a history item and a running postprocess task
    let history_id = "hist-running";
    engine
        .db
        .put(
            "video_organization_history",
            history_id,
            &json!({
                "id": history_id,
                "path": "/library/Movies/Example Movie (2024)/Example Movie.mkv",
                "added_at": "2026-01-01T00:00:00Z",
                "media": {
                    "id": 1001,
                    "title": "Example Movie",
                    "year": "2024",
                    "kind": "movie"
                },
                "source": "/downloads/Example.Movie.2024.mkv"
            }),
        )
        .unwrap();

    let running_task = PostprocessTask {
        id: history_id.into(),
        title: "Example Movie".into(),
        state: PostprocessState::Running,
        phase: PostprocessPhase::Organization,
        policy: PostprocessPolicy::default(),
        context_key: "ctx".into(),
        organization_plan_id: Some("plan-running".into()),
        scrapes: Vec::new(),
        job_id: Some("job-1".into()),
        error_code: None,
        automatic_retries: None,
        created_at: "2026-01-01T00:00:00Z".into(),
        updated_at: "2026-01-01T00:00:00Z".into(),
    };
    engine
        .db
        .put("postprocess", history_id, &running_task)
        .unwrap();

    // cleanup-resolved succeeds and persists marker
    let resolved: Value = http
        .post(format!(
            "{base}/api/v1/history/transfer/{history_id}/cleanup-resolved"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(resolved["success"], true);
    assert_eq!(
        engine
            .db
            .get::<bool>("transfer_cleanup_resolved", history_id)
            .unwrap(),
        Some(true)
    );

    // discard-corrupt rejects a currently running task
    let running_discard: Value = http
        .post(format!(
            "{base}/api/v1/history/transfer/{history_id}/discard-corrupt"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(running_discard["success"], false);
    assert_eq!(running_discard["data"]["history_id"], history_id);
    assert!(engine
        .db
        .get::<PostprocessTask>("postprocess", history_id)
        .unwrap()
        .is_some());

    // Seed a stuck review task with organization + scrape plans and discard it
    let corrupt_id = "hist-corrupt";
    engine
        .db
        .put(
            "video_organization_history",
            corrupt_id,
            &json!({
                "id": corrupt_id,
                "title": "Stuck Movie",
                "year": "2025",
                "kind": "movie",
                "destination": "/library/Movies/Stuck Movie (2025)/Stuck Movie.mkv",
                "organized_at": "2026-01-02T00:00:00Z",
                "source": "/downloads/Stuck.Movie.2025.mkv"
            }),
        )
        .unwrap();
    engine
        .db
        .put(
            "postprocess_plans",
            "plan-corrupt",
            &json!({"id": "plan-corrupt"}),
        )
        .unwrap();
    engine
        .db
        .put(
            "scrape_plans",
            "scrape-plan-1",
            &json!({"id": "scrape-plan-1"}),
        )
        .unwrap();
    let corrupt_task = PostprocessTask {
        id: corrupt_id.into(),
        title: "Stuck Movie".into(),
        state: PostprocessState::Review,
        phase: PostprocessPhase::Organization,
        policy: PostprocessPolicy::default(),
        context_key: "ctx".into(),
        organization_plan_id: Some("plan-corrupt".into()),
        scrapes: vec![PostprocessScrape {
            item_id: "item-1".into(),
            plan_id: Some("scrape-plan-1".into()),
            completed: false,
        }],
        job_id: None,
        error_code: Some("corrupt_lease".into()),
        automatic_retries: None,
        created_at: "2026-01-02T00:00:00Z".into(),
        updated_at: "2026-01-02T00:00:00Z".into(),
    };
    engine
        .db
        .put("postprocess", corrupt_id, &corrupt_task)
        .unwrap();

    let discarded: Value = http
        .post(format!(
            "{base}/api/v1/history/transfer/{corrupt_id}/discard-corrupt"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(discarded["success"], true);
    assert_eq!(discarded["data"]["history_id"], corrupt_id);
    assert!(engine
        .db
        .get::<PostprocessTask>("postprocess", corrupt_id)
        .unwrap()
        .is_none());
    assert!(engine
        .db
        .get::<Value>("postprocess_plans", "plan-corrupt")
        .unwrap()
        .is_none());
    assert!(engine
        .db
        .get::<Value>("scrape_plans", "scrape-plan-1")
        .unwrap()
        .is_none());
    // History record itself is preserved
    assert!(engine
        .db
        .get::<Value>("video_organization_history", corrupt_id)
        .unwrap()
        .is_some());

    // Idempotent second call
    let discarded_again: Value = http
        .post(format!(
            "{base}/api/v1/history/transfer/{corrupt_id}/discard-corrupt"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(discarded_again["success"], true);
    assert_eq!(discarded_again["data"]["history_id"], corrupt_id);
}

#[tokio::test]
async fn plugin_auxiliary_routes_work_end_to_end() {
    let (_profile, engine, base, token, http) = setup_server().await;

    // Auth checks
    for url in [
        format!("{base}/api/v1/plugin/agent_pets"),
        format!("{base}/api/v1/plugin/folders"),
        format!("{base}/api/v1/plugin/runtime/parity_plugin/data"),
        format!("{base}/api/v1/plugin/runtime/parity_plugin/data/summary"),
    ] {
        assert_eq!(
            http.get(url).send().await.unwrap().status(),
            StatusCode::UNAUTHORIZED
        );
    }

    // runtime/capabilities?plugin_id=...
    let filtered: Vec<Value> = http
        .get(format!(
            "{base}/api/v1/plugin/runtime/capabilities?plugin_id=parity_plugin"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(filtered.len(), 1);
    assert_eq!(filtered[0]["id"], "parity_plugin");

    let empty_filtered: Vec<Value> = http
        .get(format!(
            "{base}/api/v1/plugin/runtime/capabilities?plugin_id=unknown"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(empty_filtered.is_empty());

    // agent_pets
    let pets: Vec<Value> = http
        .get(format!("{base}/api/v1/plugin/agent_pets"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(pets.is_empty());

    // runtime data & summary: 404 for unknown plugin
    assert_eq!(
        http.get(format!("{base}/api/v1/plugin/runtime/unknown_plugin/data"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        http.get(format!(
            "{base}/api/v1/plugin/runtime/unknown_plugin/data/summary"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::NOT_FOUND
    );

    // Seed plugin_data:parity_plugin
    engine
        .db
        .put(
            "plugin_data:parity_plugin",
            "alpha",
            &json!({"key": "alpha", "value": {"count": 3}}),
        )
        .unwrap();
    engine
        .db
        .put(
            "plugin_data:parity_plugin",
            "secret_note",
            &json!({"key": "secret_note", "value": "sensitive-payload-text"}),
        )
        .unwrap();

    let all_data: Value = http
        .get(format!("{base}/api/v1/plugin/runtime/parity_plugin/data"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(all_data["success"], true);
    assert_eq!(all_data["data"]["values"]["alpha"]["count"], 3);

    let single_key: Value = http
        .get(format!(
            "{base}/api/v1/plugin/runtime/parity_plugin/data?key=alpha"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(single_key["data"]["key"], "alpha");
    assert_eq!(single_key["data"]["value"]["count"], 3);

    let truncated: Value = http
        .get(format!(
            "{base}/api/v1/plugin/runtime/parity_plugin/data?max_chars=12"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(truncated["data"]["truncated"], true);
    assert_eq!(
        truncated["data"]["preview"]
            .as_str()
            .unwrap()
            .chars()
            .count(),
        12
    );

    let summary: Value = http
        .get(format!(
            "{base}/api/v1/plugin/runtime/parity_plugin/data/summary"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(summary["success"], true);
    assert_eq!(summary["data"]["key_count"], 2);
    assert!(!summary.to_string().contains("sensitive-payload-text"));

    // Plugin folders lifecycle
    let initial_folders: Value = http
        .get(format!("{base}/api/v1/plugin/folders"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(initial_folders, json!({}));

    assert_eq!(
        http.post(format!("{base}/api/v1/plugin/folders/Media"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    // Duplicate create -> 409
    assert_eq!(
        http.post(format!("{base}/api/v1/plugin/folders/Media"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::CONFLICT
    );
    assert_eq!(
        http.post(format!("{base}/api/v1/plugin/folders/Tools"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );

    // Update plugins with array
    assert_eq!(
        http.put(format!("{base}/api/v1/plugin/folders/Media/plugins"))
            .bearer_auth(&token)
            .json(&json!(["parity_plugin", "parity_plugin", "other_plugin"]))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );

    // Conditional update mismatch -> 409
    assert_eq!(
        http.put(format!("{base}/api/v1/plugin/folders/Media/plugins"))
            .bearer_auth(&token)
            .json(&json!({
                "plugins": ["parity_plugin"],
                "expected_plugins": ["wrong"]
            }))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::CONFLICT
    );

    // Assign plugin atomically to Tools (moves out of Media)
    assert_eq!(
        http.put(format!(
            "{base}/api/v1/plugin/folders/Tools/plugins/parity_plugin"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::OK
    );

    let folders_after_move: Value = http
        .get(format!("{base}/api/v1/plugin/folders"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(
        folders_after_move["Media"]["plugins"],
        json!(["other_plugin"])
    );
    assert_eq!(
        folders_after_move["Tools"]["plugins"],
        json!(["parity_plugin"])
    );

    // Rename folder + update metadata
    assert_eq!(
        http.patch(format!("{base}/api/v1/plugin/folders/Tools"))
            .bearer_auth(&token)
            .json(&json!({"new_name": "Utilities", "icon": "wrench"}))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    // Rename onto existing folder -> 409
    assert_eq!(
        http.patch(format!("{base}/api/v1/plugin/folders/Utilities"))
            .bearer_auth(&token)
            .json(&json!({"new_name": "Media"}))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::CONFLICT
    );

    // Remove plugin from folder
    assert_eq!(
        http.delete(format!(
            "{base}/api/v1/plugin/folders/Utilities/plugins/parity_plugin"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::OK
    );

    // Delete folder and verify 404 on second delete
    assert_eq!(
        http.delete(format!("{base}/api/v1/plugin/folders/Utilities"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    assert_eq!(
        http.delete(format!("{base}/api/v1/plugin/folders/Utilities"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::NOT_FOUND
    );

    // Bulk save folders
    assert_eq!(
        http.post(format!("{base}/api/v1/plugin/folders"))
            .bearer_auth(&token)
            .json(&json!({
                "Saved": { "plugins": ["parity_plugin"], "order": 1 }
            }))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    let saved_folders: Value = http
        .get(format!("{base}/api/v1/plugin/folders"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(saved_folders["Saved"]["plugins"], json!(["parity_plugin"]));
    assert_eq!(saved_folders["Saved"]["order"], 1);
}
