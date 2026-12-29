use moviepilot_core::{
    accounts::{Access, Accounts},
    agent::{ModelConfig, ModelProtocol},
    mcp::McpConfig,
    vault::Vault,
    Engine, Result,
};
use reqwest::StatusCode;
use serde_json::{json, Value};
use std::{
    collections::{BTreeSet, HashMap},
    sync::{Arc, Mutex},
};
use tempfile::tempdir;
use wiremock::{
    matchers::{header, method, path, query_param},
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

async fn setup_server() -> (
    tempfile::TempDir,
    Arc<Engine>,
    String,
    String,
    String,
    reqwest::Client,
) {
    let profile = tempdir().unwrap();
    let engine = Engine::with_vault(profile.path(), Arc::new(MemoryVault::default())).unwrap();

    let accounts = Accounts::new(&engine.db);
    let password = uuid::Uuid::new_v4().simple().to_string();
    let owner = accounts.initialize("owner", &password).unwrap();
    let admin_token = accounts
        .issue_token(
            owner.id,
            Access::Rest {
                operations: BTreeSet::from(["compatibility_api".into()]),
            },
            chrono::TimeDelta::days(1),
        )
        .unwrap()
        .token;

    let scoped_out_token = accounts
        .issue_token(owner.id, Access::Desktop, chrono::TimeDelta::days(1))
        .unwrap()
        .token;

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
    (profile, engine, base, admin_token, scoped_out_token, http)
}

#[tokio::test]
async fn github_and_llm_routes_require_admin_compatibility_auth() {
    let (_profile, _engine, base, _admin_token, viewer_token, http) = setup_server().await;

    for route in [
        format!("{base}/api/v1/github/config"),
        format!("{base}/api/v1/github/rate-limit"),
        format!("{base}/api/v1/llm/status"),
        format!("{base}/api/v1/llm/providers"),
        format!("{base}/api/v1/llm/openai/models"),
        format!("{base}/api/v1/llm/anthropic/models"),
    ] {
        let unauth = http.get(&route).send().await.unwrap();
        assert_eq!(unauth.status(), StatusCode::UNAUTHORIZED, "route={route}");

        let forbidden = http
            .get(&route)
            .bearer_auth(&viewer_token)
            .send()
            .await
            .unwrap();
        assert_eq!(forbidden.status(), StatusCode::FORBIDDEN, "route={route}");
    }
}

#[tokio::test]
async fn github_routes_happy_path_and_secret_redaction() {
    let (_profile, _engine, base, token, _viewer, http) = setup_server().await;
    let github_mock = MockServer::start().await;
    let secret_token = "ghp_test_secret_token_do_not_leak";

    Mock::given(method("GET"))
        .and(path("/rate_limit"))
        .and(header(
            "authorization",
            format!("Bearer {secret_token}").as_str(),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "resources": { "core": { "limit": 5000, "remaining": 4999 } }
        })))
        .mount(&github_mock)
        .await;

    Mock::given(method("GET"))
        .and(path("/repos/octocat/hello-world"))
        .and(header(
            "authorization",
            format!("Bearer {secret_token}").as_str(),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "id": 1296269,
            "full_name": "octocat/hello-world"
        })))
        .mount(&github_mock)
        .await;

    Mock::given(method("GET"))
        .and(path("/repos/octocat/hello-world/releases"))
        .and(query_param("page", "1"))
        .and(query_param("per_page", "10"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!([
            { "tag_name": "v1.0.0" }
        ])))
        .mount(&github_mock)
        .await;

    Mock::given(method("GET"))
        .and(path("/repos/octocat/hello-world/releases/latest"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "tag_name": "v1.0.0"
        })))
        .mount(&github_mock)
        .await;

    Mock::given(method("GET"))
        .and(path("/repos/octocat/hello-world/contents/README.md"))
        .and(query_param("ref", "main"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "name": "README.md",
            "type": "file"
        })))
        .mount(&github_mock)
        .await;

    Mock::given(method("GET"))
        .and(path("/repos/octocat/hello-world/git/trees/main"))
        .and(query_param("recursive", "1"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "sha": "main",
            "tree": [{ "path": "README.md", "type": "blob" }]
        })))
        .mount(&github_mock)
        .await;

    Mock::given(method("GET"))
        .and(path("/repos/octocat/missing"))
        .respond_with(ResponseTemplate::new(404).set_body_json(json!({"message": "Not Found"})))
        .mount(&github_mock)
        .await;

    // Default config
    let initial: Value = http
        .get(format!("{base}/api/v1/github/config"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(initial["success"], true);
    assert_eq!(initial["data"]["api_base_url"], "https://api.github.com");
    assert_eq!(initial["data"]["token_saved"], false);

    // Save mock URL and secret token
    let saved_resp = http
        .put(format!("{base}/api/v1/github/config"))
        .bearer_auth(&token)
        .json(&json!({
            "api_base_url": github_mock.uri(),
            "token": secret_token,
            "use_proxy": false
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(saved_resp.status(), StatusCode::OK);
    let saved_text = saved_resp.text().await.unwrap();
    assert!(
        !saved_text.contains(secret_token),
        "saved config response leaked token"
    );
    let saved: Value = serde_json::from_str(&saved_text).unwrap();
    assert_eq!(saved["data"]["token_saved"], true);

    // Rate limit
    let rate_limit: Value = http
        .get(format!("{base}/api/v1/github/rate-limit"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(rate_limit["success"], true);
    assert_eq!(rate_limit["data"]["resources"]["core"]["remaining"], 4999);

    // Repo
    let repo: Value = http
        .get(format!("{base}/api/v1/github/repos/octocat/hello-world"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(repo["data"]["full_name"], "octocat/hello-world");

    // Releases
    let releases: Value = http
        .get(format!(
            "{base}/api/v1/github/repos/octocat/hello-world/releases?page=1&per_page=10"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(releases["data"][0]["tag_name"], "v1.0.0");

    // Latest release
    let latest: Value = http
        .get(format!(
            "{base}/api/v1/github/repos/octocat/hello-world/releases/latest"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(latest["data"]["tag_name"], "v1.0.0");

    // Contents
    let contents: Value = http
        .get(format!(
            "{base}/api/v1/github/repos/octocat/hello-world/contents/README.md?ref=main"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(contents["data"]["name"], "README.md");

    // Tree
    let tree: Value = http
        .get(format!(
            "{base}/api/v1/github/repos/octocat/hello-world/git/trees/main?recursive=1"
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(tree["data"]["tree"][0]["path"], "README.md");

    // Upstream 404 does not leak token
    let missing = http
        .get(format!("{base}/api/v1/github/repos/octocat/missing"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap();
    assert_eq!(missing.status(), StatusCode::NOT_FOUND);
    let missing_text = missing.text().await.unwrap();
    assert!(!missing_text.contains(secret_token));
}

#[tokio::test]
async fn github_routes_reject_ssrf_and_invalid_segments() {
    let (_profile, _engine, base, token, _viewer, http) = setup_server().await;

    for bad_base in [
        "http://169.254.169.254/latest/meta-data",
        "http://10.0.0.1",
        "http://192.168.1.10",
        "http://localhost:8080",
        "https://evil.example.com",
        "file:///etc/passwd",
        "https://user:pass@api.github.com",
    ] {
        let resp = http
            .put(format!("{base}/api/v1/github/config"))
            .bearer_auth(&token)
            .json(&json!({ "api_base_url": bad_base }))
            .send()
            .await
            .unwrap();
        assert_eq!(
            resp.status(),
            StatusCode::BAD_REQUEST,
            "expected 400 for api_base_url={bad_base}"
        );
    }

    for bad_raw in [
        "http://127.0.0.1:8080/secret",
        "http://169.254.169.254/latest/meta-data",
        "https://127.0.0.1/secret",
        "https://evil.example.com/payload.json",
        "http://raw.githubusercontent.com/octocat/hello-world/main/README.md",
        "https://user:pass@raw.githubusercontent.com/octocat/hello-world/main/README.md",
    ] {
        let resp = http
            .get(format!("{base}/api/v1/github/raw"))
            .query(&[("url", bad_raw)])
            .bearer_auth(&token)
            .send()
            .await
            .unwrap();
        assert_eq!(
            resp.status(),
            StatusCode::BAD_REQUEST,
            "expected 400 for raw url={bad_raw}"
        );
    }

    // Invalid path segments
    for bad_route in [
        format!("{base}/api/v1/github/repos/octocat/bad..repo"),
        format!("{base}/api/v1/github/repos/octocat/hello-world/contents/%252e%252e/secret"),
        format!("{base}/api/v1/github/repos/octocat/hello-world/contents/a%2f..%2fb"),
    ] {
        let resp = http
            .get(&bad_route)
            .bearer_auth(&token)
            .send()
            .await
            .unwrap();
        assert_eq!(
            resp.status(),
            StatusCode::BAD_REQUEST,
            "expected 400 for route={bad_route}"
        );
    }
}

#[tokio::test]
async fn llm_openai_and_anthropic_routes_work_without_leaking_keys() {
    let (_profile, engine, base, token, _viewer, http) = setup_server().await;
    let openai_mock = MockServer::start().await;
    let anthropic_mock = MockServer::start().await;
    let openai_key = "sk-openai-secret-key-999";
    let anthropic_key = "sk-ant-secret-key-888";

    Mock::given(method("GET"))
        .and(path("/models"))
        .and(header(
            "authorization",
            format!("Bearer {openai_key}").as_str(),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "object": "list",
            "data": [{ "id": "gpt-4o-mini" }, { "id": "gpt-4.1" }]
        })))
        .mount(&openai_mock)
        .await;

    Mock::given(method("POST"))
        .and(path("/chat/completions"))
        .and(header(
            "authorization",
            format!("Bearer {openai_key}").as_str(),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "id": "chatcmpl-1",
            "object": "chat.completion",
            "choices": [{
                "index": 0,
                "message": { "role": "assistant", "content": "OK" },
                "finish_reason": "stop"
            }]
        })))
        .mount(&openai_mock)
        .await;

    Mock::given(method("GET"))
        .and(path("/models"))
        .and(header("x-api-key", anthropic_key))
        .and(header("anthropic-version", "2023-06-01"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "data": [{ "id": "claude-sonnet-4-5" }],
            "has_more": false
        })))
        .mount(&anthropic_mock)
        .await;

    Mock::given(method("POST"))
        .and(path("/messages"))
        .and(header("x-api-key", anthropic_key))
        .and(header("anthropic-version", "2023-06-01"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "id": "msg_1",
            "type": "message",
            "role": "assistant",
            "content": [{ "type": "text", "text": "Hello from Anthropic" }],
            "stop_reason": "end_turn"
        })))
        .mount(&anthropic_mock)
        .await;

    let openai_provider = engine
        .save_model_provider(
            ModelConfig {
                id: String::new(),
                revision: String::new(),
                name: "OpenAI Mock".into(),
                enabled: true,
                protocol: ModelProtocol::OpenaiChat,
                base_url: openai_mock.uri(),
                model: "gpt-4o-mini".into(),
                credential_required: true,
                max_output_tokens: 1024,
                stream: false,
            },
            Some(openai_key.into()),
        )
        .unwrap();

    let anthropic_provider = engine
        .save_model_provider(
            ModelConfig {
                id: String::new(),
                revision: String::new(),
                name: "Anthropic Mock".into(),
                enabled: true,
                protocol: ModelProtocol::Anthropic,
                base_url: anthropic_mock.uri(),
                model: "claude-sonnet-4-5".into(),
                credential_required: true,
                max_output_tokens: 1024,
                stream: false,
            },
            Some(anthropic_key.into()),
        )
        .unwrap();

    // Status & providers never expose raw keys
    let status_text = http
        .get(format!("{base}/api/v1/llm/status"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .text()
        .await
        .unwrap();
    assert!(!status_text.contains(openai_key));
    assert!(!status_text.contains(anthropic_key));
    let status: Value = serde_json::from_str(&status_text).unwrap();
    assert_eq!(status["success"], true);
    assert_eq!(status["data"]["enabled"], true);
    assert_eq!(status["data"]["ready_count"], 2);

    let providers_text = http
        .get(format!("{base}/api/v1/llm/providers"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .text()
        .await
        .unwrap();
    assert!(!providers_text.contains(openai_key));
    assert!(!providers_text.contains(anthropic_key));

    // Models & test endpoints
    let models: Value = http
        .get(format!(
            "{base}/api/v1/llm/models?provider_id={}",
            openai_provider.config.id
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(models["success"], true);
    assert_eq!(models["data"]["models"], json!(["gpt-4.1", "gpt-4o-mini"]));

    let test_res: Value = http
        .post(format!(
            "{base}/api/v1/llm/providers/{}/test",
            openai_provider.config.id
        ))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(test_res["success"], true);
    assert_eq!(test_res["data"]["reply"], "OK");

    // OpenAI compatibility routes
    let oai_models: Value = http
        .get(format!("{base}/api/v1/llm/openai/models"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(oai_models["object"], "list");
    assert_eq!(oai_models["data"].as_array().unwrap().len(), 2);

    let oai_chat: Value = http
        .post(format!("{base}/api/v1/llm/openai/chat/completions"))
        .bearer_auth(&token)
        .json(&json!({
            "messages": [{ "role": "user", "content": "hi" }]
        }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(oai_chat["choices"][0]["message"]["content"], "OK");

    // Anthropic compatibility routes
    let ant_models: Value = http
        .get(format!("{base}/api/v1/llm/anthropic/models"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(ant_models["data"][0]["id"], "claude-sonnet-4-5");

    let ant_msg: Value = http
        .post(format!("{base}/api/v1/llm/anthropic/messages"))
        .bearer_auth(&token)
        .json(&json!({
            "messages": [{ "role": "user", "content": "hello" }]
        }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(ant_msg["content"][0]["text"], "Hello from Anthropic");

    // Validation rejections
    let stream_rejected = http
        .post(format!("{base}/api/v1/llm/openai/chat/completions"))
        .bearer_auth(&token)
        .json(&json!({
            "stream": true,
            "messages": [{ "role": "user", "content": "hi" }]
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(stream_rejected.status(), StatusCode::BAD_REQUEST);

    let wrong_protocol = http
        .post(format!("{base}/api/v1/llm/openai/chat/completions"))
        .bearer_auth(&token)
        .json(&json!({
            "provider_id": anthropic_provider.config.id,
            "messages": [{ "role": "user", "content": "hi" }]
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(wrong_protocol.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn github_and_llm_routes_honor_system_proxy_when_unconfigured() {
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
    let github_hits = Arc::new(AtomicUsize::new(0));
    let llm_hits = Arc::new(AtomicUsize::new(0));
    let gh_seen = github_hits.clone();
    let llm_seen = llm_hits.clone();

    let proxy_task = tokio::spawn(async move {
        loop {
            let Ok((mut stream, _)) = listener.accept().await else {
                break;
            };
            let gh_seen = gh_seen.clone();
            let llm_seen = llm_seen.clone();
            tokio::spawn(async move {
                let mut buf = [0u8; 4096];
                let Ok(n) = stream.read(&mut buf).await else {
                    return;
                };
                let request = String::from_utf8_lossy(&buf[..n]);
                if request.starts_with("CONNECT api.github.com:443 ") {
                    gh_seen.fetch_add(1, Ordering::Relaxed);
                    let _ = stream
                        .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                        .await;
                    return;
                }
                let body = if request.starts_with("GET http://llm-proxy.invalid/models ") {
                    llm_seen.fetch_add(1, Ordering::Relaxed);
                    json!({ "object": "list", "data": [{ "id": "gpt-proxied" }] }).to_string()
                } else {
                    return;
                };
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(response.as_bytes()).await;
            });
        }
    });

    let (_profile, engine, base, token, _viewer_token, http) = setup_server().await;
    let proxy_url = format!("http://{proxy_addr}");
    let _env = EnvGuard::set(&[
        ("http_proxy", None),
        ("https_proxy", None),
        ("ALL_PROXY", None),
        ("all_proxy", None),
        ("no_proxy", None),
        ("HTTP_PROXY", Some(proxy_url.as_str())),
        ("HTTPS_PROXY", Some(proxy_url.as_str())),
        ("NO_PROXY", Some("127.0.0.1,localhost")),
    ]);

    // Default GitHub config has `use_proxy: false` and `https://api.github.com`.
    // It must still route through the OS system proxy (`HTTPS_PROXY`).
    let _ = http
        .get(format!("{base}/api/v1/github/rate-limit"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap();
    assert_eq!(github_hits.load(Ordering::Relaxed), 1);

    engine
        .save_model_provider(
            ModelConfig {
                id: String::new(),
                revision: String::new(),
                name: "Proxied OpenAI".into(),
                enabled: true,
                protocol: ModelProtocol::OpenaiChat,
                base_url: "http://llm-proxy.invalid".into(),
                model: "gpt-proxied".into(),
                credential_required: false,
                max_output_tokens: 1024,
                stream: false,
            },
            None,
        )
        .unwrap();

    let models: Value = http
        .get(format!("{base}/api/v1/llm/openai/models"))
        .bearer_auth(&token)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(models["data"][0]["id"], "gpt-proxied");
    assert_eq!(llm_hits.load(Ordering::Relaxed), 1);

    proxy_task.abort();
}
