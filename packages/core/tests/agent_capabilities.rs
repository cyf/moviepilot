use moviepilot_core::{
    agent::*,
    downloads::connections::DownloaderConfig,
    media_server::connections::MediaServerConfig,
    models::*,
    storage_browser::{StorageConnectionConfig, StorageConnectionCredentials},
    vault::Vault,
    AppError, Engine, Result,
};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc, Mutex,
    },
    time::Duration,
};
use tempfile::tempdir;
use wiremock::{
    matchers::{header, path},
    Mock, MockServer, Request, ResponseTemplate,
};

#[derive(Default)]
struct MemoryVault {
    values: Mutex<HashMap<String, String>>,
}

impl Vault for MemoryVault {
    fn get(&self, key: &str) -> Result<String> {
        self.values
            .lock()
            .unwrap()
            .get(key)
            .filter(|v| !v.is_empty())
            .cloned()
            .ok_or_else(|| AppError::new("credentials", "Missing fixture secret"))
    }

    fn set(&self, key: &str, value: &str) -> Result<()> {
        self.values.lock().unwrap().insert(key.into(), value.into());
        Ok(())
    }
}

fn model_config(base: &str) -> ModelConfig {
    ModelConfig {
        id: String::new(),
        revision: String::new(),
        name: "Test Model".into(),
        enabled: true,
        protocol: ModelProtocol::OpenaiChat,
        base_url: base.into(),
        model: "gpt-test".into(),
        credential_required: true,
        max_output_tokens: 2048,
        stream: false,
    }
}

async fn wait_for_terminal(engine: &Engine, session_id: &str) -> AgentSession {
    for _ in 0..100 {
        let session = engine.agent_session(session_id).unwrap();
        if !matches!(session.state, AgentState::Running | AgentState::Ready) {
            return session;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    panic!("session {session_id} did not reach terminal state");
}

#[tokio::test]
async fn memory_crud_persistence_and_prompt_injection() {
    let root = tempdir().unwrap();
    let vault = Arc::new(MemoryVault::default());

    {
        let engine = Engine::with_vault(root.path(), vault.clone()).unwrap();

        let saved = engine
            .save_agent_memory(
                "preferred_quality",
                "Prefer 4K REMUX releases with Chinese subtitles.",
                Some("preference"),
            )
            .unwrap();
        assert_eq!(saved.key, "preferred_quality");
        assert_eq!(saved.category, "preference");

        // Upsert by key updates existing record rather than duplicating.
        let upserted = engine
            .save_agent_memory(
                "preferred_quality",
                "Prefer 2160p HDR releases.",
                Some("preference"),
            )
            .unwrap();
        assert_eq!(upserted.id, saved.id);
        assert_eq!(engine.agent_memories().unwrap().len(), 1);

        // Update by ID.
        let updated = engine
            .update_agent_memory(&saved.id, None, Some("Prefer 2160p Dolby Vision."), None)
            .unwrap();
        assert_eq!(updated.content, "Prefer 2160p Dolby Vision.");

        // Tool interface: memory_save, memory_search, memory_delete.
        let tool_saved = engine
            .call_service_tool(
                "memory_save",
                &json!({
                    "key": "nas_movies_dir",
                    "content": "/volume1/media/Movies",
                    "category": "fact"
                }),
            )
            .await
            .unwrap();
        assert_eq!(tool_saved["key"], "nas_movies_dir");

        let found = engine
            .call_service_tool("memory_search", &json!({ "query": "Dolby", "limit": 10 }))
            .await
            .unwrap();
        assert_eq!(found["total"], 1);
        assert_eq!(found["items"][0]["key"], "preferred_quality");

        let deleted = engine
            .call_service_tool("memory_delete", &json!({ "id_or_key": "nas_movies_dir" }))
            .await
            .unwrap();
        assert_eq!(deleted["deleted"], true);
        assert_eq!(engine.agent_memories().unwrap().len(), 1);
    }

    // Reopen engine on the same directory to verify Fjall persistence.
    let engine = Engine::with_vault(root.path(), vault.clone()).unwrap();
    let memories = engine.agent_memories().unwrap();
    assert_eq!(memories.len(), 1);
    assert_eq!(memories[0].content, "Prefer 2160p Dolby Vision.");

    // Verify bounded prompt injection limit and live system prompt delivery.
    for i in 0..25 {
        engine
            .save_agent_memory(&format!("note_{i:02}"), &format!("Fact number {i}"), None)
            .unwrap();
    }
    let instructions = engine.build_agent_instructions().unwrap();
    assert!(instructions.contains("## Saved Memory"));
    let injected_lines = instructions
        .lines()
        .filter(|line| line.starts_with("- ["))
        .count();
    assert!(injected_lines <= 20);

    let server = MockServer::start().await;
    let captured_system = Arc::new(Mutex::new(String::new()));
    let captured_clone = captured_system.clone();
    Mock::given(path("/chat/completions"))
        .and(header("authorization", "Bearer isolated-model-key"))
        .respond_with(move |req: &Request| {
            let body: Value = serde_json::from_slice(&req.body).unwrap();
            *captured_clone.lock().unwrap() = body["messages"][0]["content"]
                .as_str()
                .unwrap_or_default()
                .to_string();
            ResponseTemplate::new(200).set_body_json(json!({
                "choices": [{
                    "finish_reason": "stop",
                    "message": { "role": "assistant", "content": "Noted." }
                }]
            }))
        })
        .expect(1)
        .mount(&server)
        .await;

    let provider = engine
        .save_model_provider(
            model_config(&server.uri()),
            Some("isolated-model-key".into()),
        )
        .unwrap();
    let session = engine
        .create_agent_session(&provider.config.id, "Memory Prompt Test", vec![])
        .unwrap();
    engine
        .send_agent_message(&session.id, &session.revision, "What do you remember?")
        .unwrap();
    let finished = wait_for_terminal(&engine, &session.id).await;
    assert_eq!(finished.state, AgentState::Completed);

    let system_prompt = captured_system.lock().unwrap().clone();
    assert!(system_prompt.contains("## Saved Memory"));
    assert!(system_prompt.contains("note_24"));
}

#[tokio::test]
async fn persona_and_skills_persistence_and_prompt_injection() {
    let root = tempdir().unwrap();
    let vault = Arc::new(MemoryVault::default());

    let skill_id = {
        let engine = Engine::with_vault(root.path(), vault.clone()).unwrap();
        let default_persona = engine.agent_persona().unwrap();
        assert_eq!(default_persona.name, "MoviePilot Assistant");

        let saved_persona = engine
            .save_agent_persona(AgentPersona {
                name: "CineBot".into(),
                tone: "concise and technical".into(),
                instructions: "Always include codec and resolution when comparing releases.".into(),
                updated_at: String::new(),
            })
            .unwrap();
        assert_eq!(saved_persona.name, "CineBot");

        let enabled_skill = engine
            .save_agent_skill(AgentSkill {
                id: String::new(),
                name: "rename-check".into(),
                description: "When asked to organize files".into(),
                instructions: "Verify TMDB ID and year before proposing rename targets.".into(),
                enabled: true,
                created_at: String::new(),
                updated_at: String::new(),
            })
            .unwrap();
        let _disabled_skill = engine
            .save_agent_skill(AgentSkill {
                id: String::new(),
                name: "disabled-skill".into(),
                description: "Should not be injected".into(),
                instructions: "NEVER_APPEAR_IN_PROMPT".into(),
                enabled: false,
                created_at: String::new(),
                updated_at: String::new(),
            })
            .unwrap();
        enabled_skill.id
    };

    // Reopen engine to verify persistence.
    let engine = Engine::with_vault(root.path(), vault.clone()).unwrap();
    assert_eq!(engine.agent_persona().unwrap().name, "CineBot");
    assert_eq!(engine.agent_skills().unwrap().len(), 2);

    let server = MockServer::start().await;
    let captured_system = Arc::new(Mutex::new(String::new()));
    let captured_clone = captured_system.clone();
    Mock::given(path("/chat/completions"))
        .respond_with(move |req: &Request| {
            let body: Value = serde_json::from_slice(&req.body).unwrap();
            *captured_clone.lock().unwrap() = body["messages"][0]["content"]
                .as_str()
                .unwrap_or_default()
                .to_string();
            ResponseTemplate::new(200).set_body_json(json!({
                "choices": [{
                    "finish_reason": "stop",
                    "message": { "role": "assistant", "content": "Ready." }
                }]
            }))
        })
        .expect(1)
        .mount(&server)
        .await;

    let provider = engine
        .save_model_provider(
            model_config(&server.uri()),
            Some("isolated-model-key".into()),
        )
        .unwrap();
    let session = engine
        .create_agent_session(&provider.config.id, "Persona Test", vec![])
        .unwrap();
    engine
        .send_agent_message(&session.id, &session.revision, "Hello")
        .unwrap();
    let finished = wait_for_terminal(&engine, &session.id).await;
    assert_eq!(finished.state, AgentState::Completed);

    let system_prompt = captured_system.lock().unwrap().clone();
    assert!(system_prompt.contains("Name: CineBot"));
    assert!(system_prompt.contains("Tone: concise and technical"));
    assert!(system_prompt.contains("rename-check"));
    assert!(!system_prompt.contains("NEVER_APPEAR_IN_PROMPT"));

    assert!(engine.delete_agent_skill(&skill_id).unwrap());
    let reset = engine.reset_agent_persona().unwrap();
    assert_eq!(reset.name, "MoviePilot Assistant");
}

#[tokio::test]
async fn doctor_tool_checks_health_and_redacts_secrets() {
    let root = tempdir().unwrap();
    let vault = Arc::new(MemoryVault::default());
    let engine = Engine::with_vault(root.path(), vault.clone()).unwrap();

    // Configure downloader with password and embedded URL secret.
    engine
        .save_downloader_connection(
            DownloaderConfig {
                id: String::new(),
                revision: String::new(),
                name: "Primary qB".into(),
                kind: DownloaderKind::Qbittorrent,
                url: "http://localhost:8080".into(),
                username: "dluser".into(),
                enabled: true,
                download_directory: Some("/downloads".into()),
                path_mappings: vec![],
            },
            Some("DL_SECRET_PASS".into()),
        )
        .unwrap();

    // Configure site with cookie & passkey in URL/error.
    let site_cfg = SiteConfig {
        name: "TrackerOne".into(),
        url: "https://tracker.example.com".into(),
        enabled: true,
        ..Default::default()
    };
    engine
        .save_site(site_cfg, Some("uid=1; pass=COOKIE_SECRET_777"))
        .unwrap();

    // Configure storage connection.
    engine
        .save_storage_connection(
            StorageConnectionConfig {
                id: String::new(),
                revision: String::new(),
                name: "NAS WebDAV".into(),
                kind: "webdav".into(),
                url: "https://webdav.example.com/dav".into(),
                base_path: "media".into(),
                enabled: true,
            },
            Some(StorageConnectionCredentials {
                username: "nas".into(),
                password: "WEBDAV_PASSWORD_888".into(),
            }),
        )
        .unwrap();

    // Configure media server.
    engine
        .save_media_server_connection(
            MediaServerConfig {
                id: String::new(),
                revision: String::new(),
                name: "Home Jellyfin".into(),
                kind: "jellyfin".into(),
                url: "http://localhost:8096".into(),
                enabled: true,
                sync_enabled: false,
                sync_interval_minutes: 60,
                sync_libraries: vec![],
                scan_paths: None,
            },
            Some("JELLYFIN_API_KEY_555".into()),
        )
        .unwrap();

    // Persist a failed job whose detail contains sensitive patterns.
    let failed_job = Job {
        id: "job-fail-1".into(),
        kind: "site_sync".into(),
        title: "Site Sync".into(),
        state: "failed".into(),
        detail: "Request failed for https://u:JOB_URL_SECRET@example.com/api?apikey=JOB_API_KEY_444 with Bearer JOB_BEARER_333".into(),
        localized_detail: None,
        created_at: "2026-12-29T10:00:00Z".into(),
        subscription_search: None,
    };
    engine.db.put("jobs", &failed_job.id, &failed_job).unwrap();

    // Execute doctor directly via service tool.
    let report = engine
        .call_service_tool("doctor", &json!({}))
        .await
        .unwrap();
    assert_eq!(report["status"], "degraded");
    assert_eq!(report["summary"]["profile_ready"], true);
    assert_eq!(report["summary"]["downloaders"][0]["name"], "Primary qB");
    assert_eq!(
        report["summary"]["downloaders"][0]["origin"],
        "http://localhost:8080"
    );
    assert_eq!(report["summary"]["sites"][0]["name"], "TrackerOne");
    assert_eq!(
        report["summary"]["sites"][0]["origin"],
        "https://tracker.example.com"
    );
    assert_eq!(report["summary"]["storage"][0]["name"], "NAS WebDAV");
    assert_eq!(
        report["summary"]["media_servers"][0]["name"],
        "Home Jellyfin"
    );
    assert_eq!(report["summary"]["failed_jobs"][0]["id"], "job-fail-1");

    let serialized = serde_json::to_string(&report).unwrap();
    for secret in [
        "DL_SECRET_PASS",
        "DL_QUERY_TOKEN",
        "SITE_PASSKEY_999",
        "COOKIE_SECRET_777",
        "WEBDAV_PASSWORD_888",
        "JELLYFIN_API_KEY_555",
        "JOB_URL_SECRET",
        "JOB_API_KEY_444",
        "JOB_BEARER_333",
    ] {
        assert!(
            !serialized.contains(secret),
            "doctor output leaked secret: {secret}"
        );
    }

    // Also verify doctor runs as a read-only tool inside an AgentSession.
    let server = MockServer::start().await;
    let step = AtomicUsize::new(0);
    Mock::given(path("/chat/completions"))
        .respond_with(move |_: &Request| {
            let body = if step.fetch_add(1, Ordering::SeqCst) == 0 {
                json!({
                    "choices": [{
                        "finish_reason": "tool_calls",
                        "message": {
                            "role": "assistant",
                            "content": "",
                            "tool_calls": [{
                                "id": "call_doctor_1",
                                "type": "function",
                                "function": { "name": "doctor", "arguments": "{}" }
                            }]
                        }
                    }]
                })
            } else {
                json!({
                    "choices": [{
                        "finish_reason": "stop",
                        "message": { "role": "assistant", "content": "Health check complete." }
                    }]
                })
            };
            ResponseTemplate::new(200).set_body_json(body)
        })
        .expect(2)
        .mount(&server)
        .await;

    let provider = engine
        .save_model_provider(
            model_config(&server.uri()),
            Some("isolated-model-key".into()),
        )
        .unwrap();
    let session = engine
        .create_agent_session(&provider.config.id, "Doctor Session", vec!["doctor".into()])
        .unwrap();
    engine
        .send_agent_message(&session.id, &session.revision, "Run diagnostics")
        .unwrap();
    let finished = wait_for_terminal(&engine, &session.id).await;
    assert_eq!(finished.state, AgentState::Completed);
    let doctor_call = finished
        .messages
        .iter()
        .flat_map(|m| m.tools.iter())
        .find(|t| t.name == "doctor")
        .unwrap();
    assert_eq!(doctor_call.state, AgentToolState::Completed);
}
