use moviepilot_core::{
    accounts::{Access, Accounts},
    mcp::McpConfig,
    plugins::{default_marketplace_repos, MarketplaceInstallOptions, PluginUiUpdate, PluginUiView},
    vault::Vault,
    Engine, Result,
};
use reqwest::StatusCode;
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    io::{Cursor, Write},
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tempfile::tempdir;
use wiremock::{
    matchers::{method, path},
    Mock, MockServer, Request, Respond, ResponseTemplate,
};
use zip::{write::SimpleFileOptions, ZipWriter};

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

fn build_plugin_zip(plugin_dir_name: &str, version: &str, greeting: &str) -> Vec<u8> {
    let buf = Cursor::new(Vec::new());
    let mut zip = ZipWriter::new(buf);
    let options = SimpleFileOptions::default();

    let init_py = format!(
        r#"from typing import Any, Dict, List, Tuple
from bridge.base import _PluginBase
from .helper import format_greeting

class SampleMarket(_PluginBase):
    plugin_name = "Sample Market"
    plugin_desc = "Marketplace Python test plugin"
    plugin_version = "{version}"
    plugin_icon = "mdi-store"
    plugin_author = "Tester"
    plugin_config_prefix = "samplemarket_"

    def init_plugin(self, config: dict = None):
        cfg = config or {{}}
        self.enabled = bool(cfg.get("enabled", False))
        self.prefix = str(cfg.get("prefix", "{greeting}"))
        self.save_data("initialized_version", "{version}")
        self.save_data("greeting_preview", format_greeting(self.prefix, "World"))

    def get_state(self) -> bool:
        return bool(getattr(self, "enabled", False))

    def get_form(self) -> Tuple[List[dict], Dict[str, Any]]:
        return ([
            {{
                "component": "VSwitch",
                "props": {{"model": "enabled", "label": "Enabled"}}
            }},
            {{
                "component": "VTextField",
                "props": {{"model": "prefix", "label": "Greeting Prefix"}}
            }}
        ], {{"enabled": False, "prefix": "{greeting}"}})

    def get_page(self) -> List[dict]:
        return [{{
            "component": "VAlert",
            "props": {{"text": format_greeting(getattr(self, "prefix", "{greeting}"), "{version}")}}
        }}]

    def get_actions(self) -> List[dict]:
        return [{{
            "id": "ping",
            "name": "Ping",
            "description": "Verify helper module"
        }}]

    def get_api(self) -> List[dict]:
        return []

    def stop_service(self):
        pass
"#
    );

    let helper_py = r#"def format_greeting(prefix: str, target: str) -> str:
    return f"{prefix}: {target}"
"#;

    let requirements_txt = "# Runtime dependencies\nrequests>=2.31.0\nhttpx>=0.27.0\n";

    let base = format!("repo-main/plugins/{plugin_dir_name}");
    zip.start_file(format!("{base}/__init__.py"), options)
        .unwrap();
    zip.write_all(init_py.as_bytes()).unwrap();
    zip.start_file(format!("{base}/helper.py"), options)
        .unwrap();
    zip.write_all(helper_py.as_bytes()).unwrap();
    zip.start_file(format!("{base}/requirements.txt"), options)
        .unwrap();
    zip.write_all(requirements_txt.as_bytes()).unwrap();

    zip.finish().unwrap().into_inner()
}

fn build_zip_slip_archive() -> Vec<u8> {
    let buf = Cursor::new(Vec::new());
    let mut zip = ZipWriter::new(buf);
    let options = SimpleFileOptions::default();
    zip.start_file("repo-main/plugins/evil/../../escape.txt", options)
        .unwrap();
    zip.write_all(b"pwned").unwrap();
    zip.finish().unwrap().into_inner()
}

struct VersionedCatalogResponder {
    upgraded: Arc<AtomicBool>,
}

impl Respond for VersionedCatalogResponder {
    fn respond(&self, _request: &Request) -> ResponseTemplate {
        let is_upgraded = self.upgraded.load(Ordering::SeqCst);
        let version = if is_upgraded { "2.0.0" } else { "1.0.0" };
        let mut history = json!({
            "1.0.0": "Initial release"
        });
        if is_upgraded {
            history["2.0.0"] = json!("Second release");
        }
        ResponseTemplate::new(200).set_body_json(json!({
            "SampleMarket": {
                "name": "Sample Market",
                "description": "Marketplace Python test plugin",
                "labels": "Tools,Automation",
                "version": version,
                "icon": "mdi-store",
                "author": "Tester",
                "level": 1,
                "v2": true,
                "release": true,
                "history": history
            }
        }))
    }
}

struct VersionedZipResponder {
    upgraded: Arc<AtomicBool>,
}

impl Respond for VersionedZipResponder {
    fn respond(&self, _request: &Request) -> ResponseTemplate {
        let is_upgraded = self.upgraded.load(Ordering::SeqCst);
        let bytes = if is_upgraded {
            build_plugin_zip("samplemarket", "2.0.0", "Hola")
        } else {
            build_plugin_zip("samplemarket", "1.0.0", "Hello")
        };
        ResponseTemplate::new(200)
            .insert_header("content-type", "application/zip")
            .set_body_bytes(bytes)
    }
}

async fn setup_engine_and_server() -> (
    tempfile::TempDir,
    Arc<Engine>,
    String,
    String,
    reqwest::Client,
) {
    let shim = Path::new(env!("CARGO_MANIFEST_DIR")).join("../compat");
    assert!(
        shim.join("bridge/host.py").is_file(),
        "the Python compatibility host is missing"
    );
    std::env::set_var("MOVIEPILOT_PYTHON_SHIM", &shim);

    let profile = tempdir().unwrap();
    let engine = Engine::with_vault(profile.path(), Arc::new(MemoryVault::default())).unwrap();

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
async fn marketplace_browse_install_run_upgrade_and_security() {
    assert!(!default_marketplace_repos().is_empty());

    let (_profile, engine, base, token, http) = setup_engine_and_server().await;
    let market = MockServer::start().await;
    let upgraded_flag = Arc::new(AtomicBool::new(false));

    Mock::given(method("GET"))
        .and(path("/package.v2.json"))
        .respond_with(VersionedCatalogResponder {
            upgraded: upgraded_flag.clone(),
        })
        .mount(&market)
        .await;

    Mock::given(method("GET"))
        .and(path("/archive/refs/heads/main.zip"))
        .respond_with(VersionedZipResponder {
            upgraded: upgraded_flag.clone(),
        })
        .mount(&market)
        .await;

    Mock::given(method("GET"))
        .and(path("/plugins/evil.zip"))
        .respond_with(
            ResponseTemplate::new(200)
                .insert_header("content-type", "application/zip")
                .set_body_bytes(build_zip_slip_archive()),
        )
        .mount(&market)
        .await;

    engine
        .configure_plugin_marketplace_urls(vec![market.uri()], None, true)
        .unwrap();

    // 1. Listing online marketplace plugins from package.v2.json
    let online: Value = http
        .get(format!("{base}/api/v1/plugin/online"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    let plugins = online["plugins"].as_array().unwrap();
    assert_eq!(plugins.len(), 1);
    let entry = &plugins[0];
    assert_eq!(entry["id"], "SampleMarket");
    assert_eq!(entry["version"], "1.0.0");
    assert_eq!(entry["installed"], false);
    assert_eq!(entry["has_update"], false);
    assert_eq!(entry["v2"], true);
    assert_eq!(entry["labels"], json!(["Tools", "Automation"]));
    assert_eq!(entry["history"]["1.0.0"], "Initial release");
    assert!(entry["repo_url"].as_str().unwrap().contains(&market.uri()));

    // Also verify GET /api/v1/plugin/?state=market returns the marketplace catalog
    let market_list: Vec<Value> = http
        .get(format!("{base}/api/v1/plugin/?state=market"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(market_list.len(), 1);
    assert_eq!(market_list[0]["id"], "SampleMarket");

    // 2. Install Python plugin via HTTP GET /api/v1/plugin/install/{plugin_id}
    let install_resp: Value = http
        .get(format!(
            "{base}/api/v1/plugin/install/SampleMarket?repo_url={}",
            market.uri()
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
    assert_eq!(install_resp["success"], true);
    assert_eq!(install_resp["data"]["id"], "SampleMarket");
    assert_eq!(install_resp["data"]["installed"], true);
    assert_eq!(install_resp["data"]["version"], "1.0.0");
    assert_eq!(install_resp["data"]["synthesized_manifest"], true);
    assert_eq!(install_resp["data"]["upgraded"], false);
    assert_eq!(
        install_resp["data"]["requirements"],
        json!(["requests>=2.31.0", "httpx>=0.27.0"])
    );

    // 3. Immediately enable and run the installed Python plugin via embedded PyO3 bridge
    let info = engine
        .plugin_catalog()
        .unwrap()
        .into_iter()
        .find(|p| p.id == "SampleMarket")
        .unwrap();
    assert!(
        info.error_code.is_none(),
        "manifest error: {:?}",
        info.error_code
    );
    let enabled = engine
        .set_plugin_enabled(&info.id, &info.revision, true)
        .await
        .unwrap();
    assert!(enabled.enabled);

    let form = engine
        .plugin_ui("SampleMarket", PluginUiView::Form)
        .await
        .unwrap();
    assert!(!form.elements.as_array().unwrap().is_empty());

    let mut model = form.model.as_object().cloned().unwrap_or_default();
    model.insert("enabled".into(), json!(true));
    model.insert("prefix".into(), json!("Hi"));
    engine
        .save_plugin_ui(PluginUiUpdate {
            plugin_id: "SampleMarket".into(),
            installation_revision: form.installation_revision,
            revision: form.revision,
            schema_revision: form.schema_revision,
            model: Value::Object(model),
            secrets: BTreeMap::new(),
        })
        .await
        .unwrap();

    // Verify plugin runs through PythonSession: init_plugin, get_state, get_form, get_page, get_actions
    let state = engine
        .invoke_plugin("SampleMarket", "plugin.state", json!({}))
        .await
        .unwrap();
    assert_eq!(state, json!(true));

    let init_ver: Option<Value> = engine
        .db
        .get("plugin_data:SampleMarket", "initialized_version")
        .unwrap()
        .map(|v: Value| v["value"].clone());
    assert_eq!(init_ver, Some(json!("1.0.0")));

    let greeting: Option<Value> = engine
        .db
        .get("plugin_data:SampleMarket", "greeting_preview")
        .unwrap()
        .map(|v: Value| v["value"].clone());
    assert_eq!(greeting, Some(json!("Hi: World")));

    let page = engine
        .plugin_ui("SampleMarket", PluginUiView::Page)
        .await
        .unwrap();
    let page_str = serde_json::to_string(&page).unwrap();
    assert!(
        page_str.contains("Hi: 1.0.0"),
        "unexpected page: {page_str}"
    );

    let actions = engine
        .invoke_plugin("SampleMarket", "plugin.actions", json!({}))
        .await
        .unwrap();
    assert_eq!(actions[0]["id"], "ping");

    // 4. Re-list marketplace -> installed: true; advertise v2.0.0 -> has_update: true; upgrade cleanly
    upgraded_flag.store(true, Ordering::SeqCst);
    let online_v2: Value = http
        .get(format!("{base}/api/v1/plugin/online"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    let entry_v2 = &online_v2["plugins"][0];
    assert_eq!(entry_v2["installed"], true);
    assert_eq!(entry_v2["installed_version"], "1.0.0");
    assert_eq!(entry_v2["version"], "2.0.0");
    assert_eq!(entry_v2["has_update"], true);

    let upgraded_res = engine
        .install_marketplace_plugin(
            "SampleMarket",
            MarketplaceInstallOptions {
                repo_url: Some(market.uri()),
                force: Some(false),
                version: None,
            },
        )
        .await
        .unwrap();
    assert!(upgraded_res.upgraded);
    assert_eq!(
        upgraded_res.plugin.manifest.as_ref().unwrap().version,
        "2.0.0"
    );

    let page_v2 = engine
        .plugin_ui("SampleMarket", PluginUiView::Page)
        .await
        .unwrap();
    assert!(serde_json::to_string(&page_v2)
        .unwrap()
        .contains("Hi: 2.0.0"));

    let state_after_upgrade = engine
        .invoke_plugin("SampleMarket", "plugin.state", json!({}))
        .await
        .unwrap();
    assert_eq!(state_after_upgrade, json!(true));
    let init_ver_v2: Option<Value> = engine
        .db
        .get("plugin_data:SampleMarket", "initialized_version")
        .unwrap()
        .map(|v: Value| v["value"].clone());
    assert_eq!(init_ver_v2, Some(json!("2.0.0")));

    // 5. Security checks: zip-slip path traversal rejection and unsafe repo URL rejection
    let zip_slip_err = engine
        .install_marketplace_plugin(
            "evil",
            MarketplaceInstallOptions {
                repo_url: Some(market.uri()),
                force: Some(false),
                version: None,
            },
        )
        .await
        .unwrap_err();
    assert_eq!(zip_slip_err.code, "plugin_package");

    // Unsafe / SSRF repo URL rejected via HTTP route
    assert_eq!(
        http.get(format!(
            "{base}/api/v1/plugin/install/SampleMarket?repo_url=http://169.254.169.254/latest/meta-data"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        http.get(format!(
            "{base}/api/v1/plugin/install/SampleMarket?repo_url=http://127.0.0.1:9999/unconfigured"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        http.get(format!(
            "{base}/api/v1/plugin/install/SampleMarket?repo_url=file:///etc/passwd"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::BAD_REQUEST
    );
}
