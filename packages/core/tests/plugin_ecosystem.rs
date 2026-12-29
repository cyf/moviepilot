#[path = "common/extism_fixture.rs"]
mod extism_fixture;

use moviepilot_core::{
    accounts::{Access, Accounts},
    mcp::McpConfig,
    plugins::{filter_plugin_log_lines, validate_marketplace_url, PluginLogLevel},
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
use wiremock::{
    matchers::{method, path},
    Mock, MockServer, ResponseTemplate,
};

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

async fn setup_engine_and_server() -> (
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
        "eco_plugin",
        r##"
#[no_mangle]
pub extern "C" fn moviepilot_invoke() -> i32 {
    let input = read_input();
    write_output(&format!(r#"{{"result":{input}}}"#));
    0
}
"##,
        &package.join("eco_plugin.wasm"),
    );
    let manifest = json!({
        "id": "eco_plugin",
        "name": "Ecosystem Plugin",
        "version": "1.0.0",
        "sdk_version": 1,
        "wasm": "eco_plugin.wasm",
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
async fn per_plugin_log_levels_persist_and_filter_session_logs() {
    let (_profile, engine, base, token, http) = setup_engine_and_server().await;

    // Default log level is info
    let initial: Value = http
        .get(format!("{base}/api/v1/plugin/loglevel/eco_plugin"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(initial["plugin_id"], "eco_plugin");
    assert_eq!(initial["level"], "info");

    // Unknown plugin returns 404
    assert_eq!(
        http.get(format!("{base}/api/v1/plugin/loglevel/missing_plugin"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::NOT_FOUND
    );

    // Invalid log level returns 400
    assert_eq!(
        http.put(format!("{base}/api/v1/plugin/loglevel/eco_plugin"))
            .bearer_auth(&token)
            .json(&json!({ "level": "trace" }))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::BAD_REQUEST
    );

    // Persist warning (via "warn" alias)
    let updated: Value = http
        .put(format!("{base}/api/v1/plugin/loglevel/eco_plugin"))
        .bearer_auth(&token)
        .json(&json!({ "level": "warn" }))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(updated["success"], true);
    assert_eq!(updated["level"], "warning");

    // Verify persistence via GET and direct Engine read
    let fetched: Value = http
        .get(format!("{base}/api/v1/plugin/loglevel/eco_plugin"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(fetched["level"], "warning");
    assert_eq!(
        engine.plugin_log_level("eco_plugin").unwrap(),
        PluginLogLevel::Warning
    );

    // Session logs endpoint returns configured level
    let logs_resp: Value = http
        .get(format!("{base}/api/v1/plugin/logs/eco_plugin"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(logs_resp["level"], "warning");
    assert_eq!(logs_resp["logs"], json!([]));

    // Verify log line filtering across levels including multi-line continuations
    let sample_lines = vec![
        "2026-12-29 10:00:00 DEBUG [plugin] debug detail".to_string(),
        "2026-12-29 10:00:01 INFO [plugin] normal info".to_string(),
        "2026-12-29 10:00:02 WARNING [plugin] slow response".to_string(),
        "2026-12-29 10:00:03 ERROR [plugin] request failed".to_string(),
        "  at handler.py:42".to_string(),
    ];
    assert_eq!(
        filter_plugin_log_lines(&sample_lines, PluginLogLevel::Debug).len(),
        5
    );
    assert_eq!(
        filter_plugin_log_lines(&sample_lines, PluginLogLevel::Info).len(),
        4
    );
    assert_eq!(
        filter_plugin_log_lines(&sample_lines, PluginLogLevel::Warning),
        vec![
            "2026-12-29 10:00:02 WARNING [plugin] slow response",
            "2026-12-29 10:00:03 ERROR [plugin] request failed",
            "  at handler.py:42",
        ]
    );
    assert_eq!(
        filter_plugin_log_lines(&sample_lines, PluginLogLevel::Error),
        vec![
            "2026-12-29 10:00:03 ERROR [plugin] request failed",
            "  at handler.py:42",
        ]
    );

    // Reset back to default
    let reset: Value = http
        .delete(format!("{base}/api/v1/plugin/loglevel/eco_plugin"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(reset["level"], "info");
    assert_eq!(
        engine.plugin_log_level("eco_plugin").unwrap(),
        PluginLogLevel::Info
    );
}

#[tokio::test]
async fn plugin_cloning_provides_isolated_config_and_data_and_clean_deletion() {
    let (_profile, _engine, base, token, http) = setup_engine_and_server().await;

    // Configure original plugin
    assert_eq!(
        http.put(format!("{base}/api/v1/plugin/eco_plugin"))
            .bearer_auth(&token)
            .json(&json!({ "greeting": "Original", "apiToken": "orig-secret" }))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );

    // Clone plugin with explicit suffix and name
    let cloned: Value = http
        .post(format!("{base}/api/v1/plugin/clone/eco_plugin"))
        .bearer_auth(&token)
        .json(&json!({
            "suffix": "secondary",
            "name": "Ecosystem Plugin Secondary",
            "copy_config": false
        }))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(cloned["success"], true);
    assert_eq!(cloned["instance"]["instance_id"], "eco_plugin_secondary");
    assert_eq!(cloned["instance"]["source_plugin_id"], "eco_plugin");
    assert_eq!(cloned["instance"]["name"], "Ecosystem Plugin Secondary");

    // Duplicate suffix returns 409 Conflict
    assert_eq!(
        http.post(format!("{base}/api/v1/plugin/clone/eco_plugin"))
            .bearer_auth(&token)
            .json(&json!({ "suffix": "secondary" }))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::CONFLICT
    );

    // Auto-generated suffix works when body is omitted
    let auto_clone: Value = http
        .post(format!("{base}/api/v1/plugin/clone/eco_plugin"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(auto_clone["instance"]["instance_id"], "eco_plugin_2");

    // List instances for source plugin
    let clones: Vec<Value> = http
        .get(format!("{base}/api/v1/plugin/clone/eco_plugin"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(clones.len(), 2);

    // Cloned instance has isolated default config (does not inherit orig-secret or "Original")
    let clone_cfg: Value = http
        .get(format!("{base}/api/v1/plugin/eco_plugin_secondary"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(clone_cfg["values"]["greeting"], "Hello");
    assert_eq!(clone_cfg["secrets"]["apiToken"], false);

    // Update cloned instance config independently
    assert_eq!(
        http.put(format!("{base}/api/v1/plugin/eco_plugin_secondary"))
            .bearer_auth(&token)
            .json(&json!({ "greeting": "ClonedGreeting", "apiToken": "clone-secret" }))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );

    // Invoke both instances and verify context isolation
    let orig_invoke: Value = http
        .post(format!("{base}/api/v1/plugin/invoke/eco_plugin/echo"))
        .bearer_auth(&token)
        .json(&json!({ "instance": "orig" }))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(
        orig_invoke["context"]["configuration"]["greeting"],
        "Original"
    );

    let clone_invoke: Value = http
        .post(format!(
            "{base}/api/v1/plugin/invoke/eco_plugin_secondary/echo"
        ))
        .bearer_auth(&token)
        .json(&json!({ "instance": "clone" }))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(
        clone_invoke["context"]["configuration"]["greeting"],
        "ClonedGreeting"
    );

    // Non-clone cannot be deleted via instance endpoint
    assert_eq!(
        http.delete(format!("{base}/api/v1/plugin/instances/eco_plugin"))
            .bearer_auth(&token)
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::NOT_FOUND
    );

    // Delete cloned instance
    assert_eq!(
        http.delete(format!(
            "{base}/api/v1/plugin/instances/eco_plugin_secondary"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::OK
    );

    let remaining: Vec<Value> = http
        .get(format!(
            "{base}/api/v1/plugin/instances?source_plugin_id=eco_plugin"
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
    assert_eq!(remaining.len(), 1);
    assert_eq!(remaining[0]["instance_id"], "eco_plugin_2");
}

#[tokio::test]
async fn marketplace_and_statistics_enforce_ssrf_and_merge_mocked_responses() {
    let (_profile, engine, base, token, http) = setup_engine_and_server().await;

    // SSRF / URL validation unit checks
    assert!(validate_marketplace_url("https://plugins.example.com/package.json", false).is_ok());
    assert!(validate_marketplace_url("file:///etc/passwd", false).is_err());
    assert!(validate_marketplace_url("ftp://plugins.example.com/repo.json", false).is_err());
    assert!(
        validate_marketplace_url("http://user:pass@plugins.example.com/repo.json", false).is_err()
    );
    assert!(validate_marketplace_url("http://169.254.169.254/latest/meta-data", false).is_err());
    assert!(validate_marketplace_url("http://10.0.0.1/repo.json", false).is_err());
    assert!(validate_marketplace_url("http://192.168.1.10/repo.json", false).is_err());
    assert!(validate_marketplace_url("http://127.0.0.1:8080/repo.json", false).is_err());
    assert!(validate_marketplace_url("http://localhost:8080/repo.json", false).is_err());
    assert!(validate_marketplace_url("http://metadata.internal/repo.json", false).is_err());

    // HTTP endpoints reject loopback/private marketplace URLs
    assert_eq!(
        http.put(format!("{base}/api/v1/plugin/marketplace"))
            .bearer_auth(&token)
            .json(&json!({ "repos": ["http://127.0.0.1:9999/repo.json"] }))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        http.get(format!(
            "{base}/api/v1/plugin/online?repo=http://169.254.169.254/latest/meta-data"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .status(),
        StatusCode::BAD_REQUEST
    );

    // Mount wiremock servers for marketplace catalog and statistics
    let repo_server = MockServer::start().await;
    let failing_server = MockServer::start().await;
    let stat_server = MockServer::start().await;

    Mock::given(method("GET"))
        .and(path("/package.json"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "eco_plugin": {
                "name": "Ecosystem Plugin",
                "version": "1.2.0",
                "description": "Updated ecosystem plugin",
                "author": "Tester",
                "labels": ["tools", "automation"],
                "download_count": 420,
                "rating": 4.8,
                "rating_count": 25
            },
            "remote_only": {
                "name": "Remote Only Plugin",
                "version": "0.5.0",
                "description": "Available online",
                "author": "Community",
                "labels": "media",
                "download_count": 99
            }
        })))
        .mount(&repo_server)
        .await;

    Mock::given(method("GET"))
        .and(path("/broken.json"))
        .respond_with(ResponseTemplate::new(502))
        .mount(&failing_server)
        .await;

    Mock::given(method("GET"))
        .and(path("/stats.json"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "eco_plugin": { "installs": 500, "rating": 4.9, "rating_count": 30 },
            "remote_only": { "installs": 120, "rating": 4.2, "rating_count": 5 }
        })))
        .mount(&stat_server)
        .await;

    engine
        .configure_plugin_marketplace_urls(
            vec![
                format!("{}/package.json", repo_server.uri()),
                format!("{}/broken.json", failing_server.uri()),
            ],
            Some(format!("{}/stats.json", stat_server.uri())),
            true,
        )
        .unwrap();

    // Fetch online catalog (merges healthy repo + reports broken repo error)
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
    assert_eq!(plugins.len(), 2);
    assert_eq!(online["errors"].as_array().unwrap().len(), 1);

    let eco = plugins.iter().find(|p| p["id"] == "eco_plugin").unwrap();
    assert_eq!(eco["installed"], true);
    assert_eq!(eco["has_update"], true);
    assert_eq!(eco["download_count"], 420);

    let remote_only = plugins.iter().find(|p| p["id"] == "remote_only").unwrap();
    assert_eq!(remote_only["installed"], false);
    assert_eq!(remote_only["has_update"], false);

    // Search filter works
    let filtered: Value = http
        .get(format!("{base}/api/v1/plugin/online?search=Remote"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(filtered["plugins"].as_array().unwrap().len(), 1);
    assert_eq!(filtered["plugins"][0]["id"], "remote_only");

    // Rate plugin: invalid rating rejected, valid rating persisted
    assert_eq!(
        http.post(format!("{base}/api/v1/plugin/statistic/eco_plugin"))
            .bearer_auth(&token)
            .json(&json!({ "rating": 6 }))
            .send()
            .await
            .unwrap()
            .status(),
        StatusCode::BAD_REQUEST
    );
    let rated: Value = http
        .post(format!("{base}/api/v1/plugin/statistic/eco_plugin"))
        .bearer_auth(&token)
        .json(&json!({ "rating": 5 }))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(rated["success"], true);
    assert_eq!(rated["statistic"]["user_rating"], 5);

    // Fetch statistics merged with remote stats and local user rating
    let stats: Value = http
        .get(format!("{base}/api/v1/plugin/statistic"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(stats["source"], "remote");
    assert_eq!(stats["total_installed"], 1);
    let eco_stat = stats["plugins"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["plugin_id"] == "eco_plugin")
        .unwrap();
    assert_eq!(eco_stat["installs"], 500);
    assert_eq!(eco_stat["user_rating"], 5);
}

#[tokio::test]
async fn marketplace_uses_configured_http_proxy_and_falls_back_to_system_proxy() {
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    struct EnvGuard(Vec<(&'static str, Option<std::ffi::OsString>)>);
    impl EnvGuard {
        fn set(vars: &[(&'static str, Option<&str>)]) -> Self {
            let previous = vars
                .iter()
                .map(|(key, value)| {
                    let old = std::env::var_os(key);
                    match value {
                        Some(val) => std::env::set_var(key, val),
                        None => std::env::remove_var(key),
                    }
                    (*key, old)
                })
                .collect();
            Self(previous)
        }
    }
    impl Drop for EnvGuard {
        fn drop(&mut self) {
            for (key, old) in self.0.iter().rev() {
                match old {
                    Some(val) => std::env::set_var(key, val),
                    None => std::env::remove_var(key),
                }
            }
        }
    }

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let proxy_addr = listener.local_addr().unwrap();
    let hits = Arc::new(AtomicUsize::new(0));
    let seen = hits.clone();
    let payload = json!({
        "ProxiedPlugin": {
            "name": "Proxied Plugin",
            "description": "Served via proxy",
            "version": "1.0.0",
            "author": "Tester"
        }
    })
    .to_string();
    let proxy_task = tokio::spawn(async move {
        loop {
            let Ok((mut stream, _)) = listener.accept().await else {
                break;
            };
            let seen = seen.clone();
            let payload = payload.clone();
            tokio::spawn(async move {
                let mut buf = [0u8; 4096];
                let Ok(n) = stream.read(&mut buf).await else {
                    return;
                };
                let request = String::from_utf8_lossy(&buf[..n]);
                if request.starts_with("GET http://marketplace.invalid/package.json ") {
                    seen.fetch_add(1, Ordering::Relaxed);
                    let response = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        payload.len(),
                        payload
                    );
                    let _ = stream.write_all(response.as_bytes()).await;
                }
            });
        }
    });

    let (_profile, engine, _base, _token, _http) = setup_engine_and_server().await;
    let proxy_url = format!("http://{proxy_addr}");

    // 1. Explicit http_proxy_url configured in settings.
    let mut settings = engine.settings().unwrap();
    settings.http_proxy_url = Some(proxy_url.clone());
    engine.save_settings(settings).unwrap();

    let catalog = engine
        .fetch_online_plugins(Some("http://marketplace.invalid/package.json"), None)
        .await
        .unwrap();
    assert_eq!(catalog.plugins.len(), 1);
    assert_eq!(catalog.plugins[0].id, "ProxiedPlugin");
    assert_eq!(hits.load(Ordering::Relaxed), 1);

    // 2. No http_proxy_url configured: falls back to OS system proxy env vars.
    let mut settings = engine.settings().unwrap();
    settings.http_proxy_url = None;
    engine.save_settings(settings).unwrap();

    let _env = EnvGuard::set(&[
        ("http_proxy", None),
        ("ALL_PROXY", None),
        ("all_proxy", None),
        ("no_proxy", None),
        ("HTTP_PROXY", Some(proxy_url.as_str())),
        ("NO_PROXY", Some("127.0.0.1,localhost")),
    ]);
    let catalog = engine
        .fetch_online_plugins(Some("http://marketplace.invalid/package.json"), None)
        .await
        .unwrap();
    assert_eq!(catalog.plugins.len(), 1);
    assert_eq!(catalog.plugins[0].id, "ProxiedPlugin");
    assert_eq!(hits.load(Ordering::Relaxed), 2);

    proxy_task.abort();
}
