#[path = "common/extism_fixture.rs"]
mod extism_fixture;

use moviepilot_core::{
    accounts::{Access, Accounts},
    mcp::McpConfig,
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

#[tokio::test]
async fn plugin_and_workflow_http_routes_enforce_auth_and_redact_secrets() {
    let profile = tempdir().unwrap();
    let package = profile.path().join("source");
    fs::create_dir(&package).unwrap();
    extism_fixture::compile_wasm(
        profile.path(),
        "remote_plugin",
        r##"
#[no_mangle]
pub extern "C" fn moviepilot_invoke() -> i32 {
    let input = read_input();
    write_output(&format!(r#"{{"result":{input}}}"#));
    0
}
"##,
        &package.join("remote_plugin.wasm"),
    );
    let manifest = json!({
        "id": "remote_plugin",
        "name": "Remote plugin",
        "version": "1.0.0",
        "sdk_version": 1,
        "wasm": "remote_plugin.wasm",
        "capabilities": ["echo"],
        "configuration": [
            {"key": "greeting", "kind": "string", "label": {"en": "Greeting"}, "default": "Hello"},
            {"key": "apiToken", "kind": "secret", "label": {"en": "API token"}}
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
    let token = issued.token;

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

    assert_eq!(
        http.get(format!("{base}/api/v1/plugin/"))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::UNAUTHORIZED
    );

    let list: Vec<Value> = http
        .get(format!("{base}/api/v1/plugin/"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!(list[0]["id"], "remote_plugin");
    assert_eq!(list[0]["runtime"], "extism");

    let installed_ids: Vec<String> = http
        .get(format!("{base}/api/v1/plugin/installed"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(installed_ids, vec!["remote_plugin"]);

    let runtime: Value = http
        .get(format!("{base}/api/v1/plugin/runtime"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(runtime["runtimes"], json!(["extism", "python"]));

    let caps: Vec<Value> = http
        .get(format!("{base}/api/v1/plugin/runtime/capabilities"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(caps[0]["capabilities"], json!(["echo"]));

    assert_eq!(
        http.put(format!("{base}/api/v1/plugin/remote_plugin"))
            .bearer_auth(&token)
            .json(&json!({"greeting": "Updated", "apiToken": "super-secret-value"}))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );

    let cfg: Value = http
        .get(format!("{base}/api/v1/plugin/remote_plugin"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(cfg["values"]["greeting"], "Updated");
    assert_eq!(cfg["secrets"]["apiToken"], true);
    assert!(!cfg.to_string().contains("super-secret-value"));

    let invoked: Value = http
        .post(format!("{base}/api/v1/plugin/invoke/remote_plugin/echo"))
        .bearer_auth(&token)
        .json(&json!({"ping": 1}))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(invoked["params"], json!({"ping": 1}));
    assert_eq!(invoked["context"]["configuration"]["greeting"], "Updated");

    let actions: Vec<Value> = http
        .get(format!("{base}/api/v1/workflow/actions"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(actions.iter().any(|a| a["type"] == "InvokePluginAction"));
    assert!(actions.iter().any(|a| a["type"] == "SendEventAction"));

    let plugin_actions: Vec<Value> = http
        .get(format!("{base}/api/v1/workflow/plugin/actions"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(plugin_actions.len(), 1);
    assert_eq!(plugin_actions[0]["plugin_id"], "remote_plugin");
    assert_eq!(plugin_actions[0]["action_id"], "echo");

    assert_eq!(
        http.post(format!("{base}/api/v1/plugin/reload/remote_plugin"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    assert_eq!(
        http.get(format!("{base}/api/v1/plugin/reset/remote_plugin"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    assert_eq!(
        http.delete(format!("{base}/api/v1/plugin/remote_plugin"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
}
