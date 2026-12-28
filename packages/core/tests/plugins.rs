#[path = "common/extism_fixture.rs"]
mod extism_fixture;

use moviepilot_core::{models::*, vault::Vault, Engine, Result};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
use tempfile::{tempdir, TempDir};
struct EmptyVault;
impl Vault for EmptyVault {
    fn get(&self, _: &str) -> Result<String> {
        Ok(String::new())
    }
    fn set(&self, _: &str, _: &str) -> Result<()> {
        panic!("Plugin lifecycle must not write application credentials")
    }
}
fn fixture() -> (TempDir, PathBuf, Arc<Engine>) {
    let root = tempdir().unwrap();
    let package = root.path().join("source");
    fs::create_dir(&package).unwrap();
    extism_fixture::compile_wasm(
        root.path(),
        "fixture",
        r##"
#[no_mangle]
pub extern "C" fn moviepilot_invoke() -> i32 {
    let input = read_input();
    std::fs::write("/data/request", &input).unwrap();
    if input.contains("\"method\":\"sleep\"") {
        std::fs::write("/data/started", "started").unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
    }
    if input.contains("\"method\":\"fail\"") {
        panic!("forced failure");
    }
    if input.contains("\"method\":\"invalid\"") {
        write_output("invalid");
        return 0;
    }
    if input.contains("\"method\":\"oversize\"") {
        write_output(&"x".repeat(1_048_577));
        return 0;
    }
    write_output(r#"{"result":{"ok":true}}"#);
    0
}
"##,
        &package.join("plugin.wasm"),
    );
    let manifest = PluginManifest {
        events: vec![],
        configuration: vec![],
        id: "fixture".into(),
        name: "Fixture plugin".into(),
        version: "1.0.0".into(),
        sdk_version: 1,
        capabilities: vec![
            "echo".into(),
            "sleep".into(),
            "fail".into(),
            "invalid".into(),
            "oversize".into(),
        ],
        wasm: "plugin.wasm".into(),
        permissions: Some(PluginPermissions {
            filesystem: PluginFilesystemPermission::DataDir,
            ..Default::default()
        }),
        ..Default::default()
    };
    fs::write(
        package.join("manifest.json"),
        serde_json::to_vec(&manifest).unwrap(),
    )
    .unwrap();
    let engine = Engine::with_vault(&root.path().join("app"), Arc::new(EmptyVault)).unwrap();
    (root, package, engine)
}
async fn install(engine: &Arc<Engine>, package: &Path) -> PluginInfo {
    let preview = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    engine.install_plugin(&preview.token).await.unwrap()
}
async fn enable(engine: &Arc<Engine>, plugin: PluginInfo) -> PluginInfo {
    engine
        .set_plugin_enabled(&plugin.id, &plugin.revision, true)
        .await
        .unwrap()
}
fn version(package: &Path, value: &str) {
    let path = package.join("manifest.json");
    let mut manifest: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    manifest["version"] = json!(value);
    fs::write(path, serde_json::to_vec(&manifest).unwrap()).unwrap();
}

#[tokio::test]
async fn review_install_enable_invoke_restart_disable_and_uninstall_keep_private_data() {
    let (root, package, engine) = fixture();
    let preview = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    assert!(preview.files >= 2);
    assert!(preview.bytes > 0.0);
    assert_eq!(preview.sha256.len(), 64);
    assert!(engine.plugins().unwrap().is_empty());
    let installed = engine.install_plugin(&preview.token).await.unwrap();
    assert!(!installed.enabled);
    assert_eq!(
        engine
            .invoke_plugin("fixture", "echo", json!({}))
            .await
            .unwrap_err()
            .code,
        "plugin_disabled"
    );
    let enabled = enable(&engine, installed).await;
    assert_eq!(engine.plugins().unwrap().len(), 1);
    assert_eq!(
        engine
            .invoke_plugin("fixture", "echo", json!({"message":"中文"}))
            .await
            .unwrap(),
        json!({"ok":true})
    );
    let request: Value =
        serde_json::from_slice(&fs::read(engine.root.join("plugin-data/fixture/request")).unwrap())
            .unwrap();
    assert_eq!(request["params"]["message"], "中文");
    assert_eq!(
        engine
            .set_plugin_enabled("fixture", "old", false)
            .await
            .unwrap_err()
            .code,
        "plugin_changed"
    );
    drop(engine);
    let engine = Engine::with_vault(&root.path().join("app"), Arc::new(EmptyVault)).unwrap();
    let restored = engine.plugin_catalog().unwrap().remove(0);
    assert_eq!(restored.revision, enabled.revision);
    assert!(restored.enabled);
    let disabled = engine
        .set_plugin_enabled("fixture", &restored.revision, false)
        .await
        .unwrap();
    assert!(engine.plugins().unwrap().is_empty());
    engine
        .uninstall_plugin("fixture", &disabled.revision)
        .await
        .unwrap();
    assert!(engine.plugin_catalog().unwrap().is_empty());
    assert!(package.join("manifest.json").exists());
    assert!(engine.root.join("plugin-data/fixture/request").exists());
    assert_eq!(
        engine
            .invoke_plugin("fixture", "echo", Value::Null)
            .await
            .unwrap_err()
            .code,
        "not_found"
    );
}
#[tokio::test]
async fn approved_snapshot_updates_atomically_preserve_enablement_and_reject_stale_or_modified_packages(
) {
    let (_root, package, engine) = fixture();
    let initial = enable(&engine, install(&engine, &package).await).await;
    version(&package, "2.0.0");
    let preview = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    assert_eq!(preview.installed_version.as_deref(), Some("1.0.0"));
    version(&package, "3.0.0");
    let updated = engine.install_plugin(&preview.token).await.unwrap();
    assert!(updated.enabled);
    assert_eq!(updated.manifest.unwrap().version, "2.0.0");
    assert_eq!(
        engine
            .uninstall_plugin("fixture", &initial.revision)
            .await
            .unwrap_err()
            .code,
        "plugin_changed"
    );
    let stale = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    let current = engine.plugin_catalog().unwrap().remove(0);
    let changed = engine
        .set_plugin_enabled("fixture", &current.revision, false)
        .await
        .unwrap();
    assert_eq!(
        engine.install_plugin(&stale.token).await.unwrap_err().code,
        "plugin_changed"
    );
    engine.discard_plugin_preview(&stale.token).await.unwrap();
    let tampered = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    fs::write(
        engine
            .root
            .join("plugin-packages")
            .join(&tampered.token)
            .join("fixture/manifest.json"),
        b"{}",
    )
    .unwrap();
    assert_eq!(
        engine
            .install_plugin(&tampered.token)
            .await
            .unwrap_err()
            .code,
        "plugin_changed"
    );
    assert_eq!(
        engine.plugin_catalog().unwrap()[0].revision,
        changed.revision
    );
}
#[tokio::test]
async fn failed_registration_keeps_previous_version_and_restart_cleans_only_unreferenced_packages()
{
    let (root, package, engine) = fixture();
    enable(&engine, install(&engine, &package).await).await;
    version(&package, "2.0.0");
    let preview = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    engine
        .db
        .inject_failure(Some(moviepilot_core::db::WriteFailure {
            reject_put: Some(("plugin_registrations".into(), None)),
            ..Default::default()
        }));
    assert_eq!(
        engine
            .install_plugin(&preview.token)
            .await
            .unwrap_err()
            .code,
        "database"
    );
    assert_eq!(engine.plugins().unwrap()[0].version, "1.0.0");
    assert!(engine
        .invoke_plugin("fixture", "echo", Value::Null)
        .await
        .is_ok());
    engine.db.inject_failure(None);
    let updated = engine.install_plugin(&preview.token).await.unwrap();
    assert_eq!(updated.manifest.unwrap().version, "2.0.0");
    let orphan = engine
        .root
        .join("plugin-packages")
        .join(uuid::Uuid::new_v4().to_string());
    fs::create_dir(&orphan).unwrap();
    let data = engine.root.join("plugin-data/fixture/keep");
    fs::write(&data, "private state").unwrap();
    drop(engine);
    let engine = Engine::with_vault(&root.path().join("app"), Arc::new(EmptyVault)).unwrap();
    assert!(!orphan.exists());
    assert_eq!(fs::read_to_string(data).unwrap(), "private state");
    assert_eq!(engine.plugins().unwrap()[0].version, "2.0.0");
    assert_eq!(
        fs::read_dir(engine.root.join("plugin-packages"))
            .unwrap()
            .count(),
        1
    );
}
#[tokio::test]
async fn legacy_invalid_manifests_are_isolated_and_disable_state_is_persistent() {
    let (root, package, engine) = fixture();
    fs::rename(&package, engine.root.join("plugins/fixture")).unwrap();
    fs::create_dir(engine.root.join("plugins/broken")).unwrap();
    fs::write(engine.root.join("plugins/broken/manifest.json"), "{").unwrap();
    let catalog = engine.plugin_catalog().unwrap();
    assert_eq!(catalog.len(), 2);
    assert_eq!(catalog[0].error_code.as_deref(), Some("plugin_manifest"));
    assert_eq!(engine.plugins().unwrap().len(), 1);
    let info = catalog.into_iter().find(|p| p.id == "fixture").unwrap();
    engine
        .set_plugin_enabled("fixture", &info.revision, false)
        .await
        .unwrap();
    drop(engine);
    let engine = Engine::with_vault(&root.path().join("app"), Arc::new(EmptyVault)).unwrap();
    assert!(engine.plugins().unwrap().is_empty());
    let broken = engine
        .plugin_catalog()
        .unwrap()
        .into_iter()
        .find(|p| p.id == "broken")
        .unwrap();
    engine
        .uninstall_plugin("broken", &broken.revision)
        .await
        .unwrap();
    assert!(!engine.root.join("plugins/broken").exists());
}
#[tokio::test]
async fn active_processes_complete_before_disable_and_protocol_errors_never_replay() {
    let (_root, package, engine) = fixture();
    let enabled = enable(&engine, install(&engine, &package).await).await;
    let child = engine.clone();
    let invocation =
        tokio::spawn(async move { child.invoke_plugin("fixture", "sleep", json!({})).await });
    tokio::time::timeout(Duration::from_secs(5), async {
        while !engine.root.join("plugin-data/fixture/started").exists() {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    })
    .await
    .unwrap();
    let child = engine.clone();
    let mut disable = tokio::spawn(async move {
        child
            .set_plugin_enabled("fixture", &enabled.revision, false)
            .await
    });
    assert!(
        tokio::time::timeout(Duration::from_millis(30), &mut disable)
            .await
            .is_err()
    );
    assert!(invocation.await.unwrap().is_ok());
    let disabled = disable.await.unwrap().unwrap();
    assert!(!disabled.enabled);
    enable(&engine, disabled).await;
    for (method, code) in [
        ("missing", "plugin_capability"),
        ("fail", "plugin_failure"),
        ("invalid", "plugin_response"),
        ("oversize", "plugin_output"),
    ] {
        assert_eq!(
            engine
                .invoke_plugin("fixture", method, json!({}))
                .await
                .unwrap_err()
                .code,
            code
        );
    }
    assert_eq!(
        engine
            .invoke_plugin("fixture", "echo", json!("x".repeat(65_537)))
            .await
            .unwrap_err()
            .code,
        "plugin_input"
    );
}
#[tokio::test]
async fn package_limits_paths_expiry_and_managed_tampering_are_enforced() {
    let (_root, package, engine) = fixture();
    assert_eq!(
        engine
            .preview_plugin("relative".into())
            .await
            .unwrap_err()
            .code,
        "plugin_package"
    );
    let huge = fs::File::create(package.join("huge")).unwrap();
    huge.set_len(128 * 1024 * 1024 + 1).unwrap();
    drop(huge);
    assert_eq!(
        engine
            .preview_plugin(package.to_string_lossy().into())
            .await
            .unwrap_err()
            .code,
        "plugin_package"
    );
    fs::remove_file(package.join("huge")).unwrap();
    let prepared = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    let mut record: Value = engine
        .db
        .get("plugin_previews", &prepared.token)
        .unwrap()
        .unwrap();
    record["created_at"] = json!("2020-01-01T00:00:00Z");
    engine
        .db
        .put("plugin_previews", &prepared.token, &record)
        .unwrap();
    assert_eq!(
        engine
            .install_plugin(&prepared.token)
            .await
            .unwrap_err()
            .code,
        "plugin_preview"
    );
    let installed = enable(&engine, install(&engine, &package).await).await;
    let state: Value = engine
        .db
        .get("plugin_registrations", "fixture")
        .unwrap()
        .unwrap();
    let token = state["package"].as_str().unwrap();
    fs::write(
        engine
            .root
            .join("plugin-packages")
            .join(token)
            .join("fixture/extra"),
        "changed",
    )
    .unwrap();
    assert_eq!(
        engine
            .invoke_plugin("fixture", "echo", Value::Null)
            .await
            .unwrap_err()
            .code,
        "plugin_changed"
    );
    assert_eq!(
        engine.plugin_catalog().unwrap()[0].error_code.as_deref(),
        Some("plugin_changed")
    );
    assert_eq!(
        engine
            .set_plugin_enabled("fixture", &installed.revision, true)
            .await
            .unwrap_err()
            .code,
        "plugin_changed"
    );
}

#[tokio::test]
async fn package_links_unsafe_names_and_preview_quotas_do_not_escape_or_displace_installations() {
    let (root, package, engine) = fixture();
    let outside = root.path().join("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("keep"), "external").unwrap();
    let link = package.join("linked");
    #[cfg(windows)]
    assert!(std::process::Command::new("cmd.exe")
        .args(["/C", "mklink", "/J"])
        .arg(&link)
        .arg(&outside)
        .output()
        .unwrap()
        .status
        .success());
    #[cfg(unix)]
    std::os::unix::fs::symlink(&outside, &link).unwrap();
    assert_eq!(
        engine
            .preview_plugin(package.to_string_lossy().into())
            .await
            .unwrap_err()
            .code,
        "plugin_package"
    );
    assert_eq!(
        fs::read_to_string(outside.join("keep")).unwrap(),
        "external"
    );
    #[cfg(windows)]
    fs::remove_dir(&link).unwrap();
    #[cfg(unix)]
    fs::remove_file(&link).unwrap();
    #[cfg(unix)]
    {
        fs::write(package.join("CON.txt"), "unsafe").unwrap();
        assert_eq!(
            engine
                .preview_plugin(package.to_string_lossy().into())
                .await
                .unwrap_err()
                .code,
            "plugin_package"
        );
        fs::remove_file(package.join("CON.txt")).unwrap();
    }
    let manifest_path = package.join("manifest.json");
    let original = fs::read(&manifest_path).unwrap();
    let mut invalid: Value = serde_json::from_slice(&original).unwrap();
    invalid["wasm"] = json!("../outside/keep.wasm");
    fs::write(&manifest_path, serde_json::to_vec(&invalid).unwrap()).unwrap();
    assert_eq!(
        engine
            .preview_plugin(package.to_string_lossy().into())
            .await
            .unwrap_err()
            .code,
        "plugin_manifest"
    );
    fs::write(&manifest_path, original).unwrap();
    let mut previews = Vec::new();
    for _ in 0..4 {
        previews.push(
            engine
                .preview_plugin(package.to_string_lossy().into())
                .await
                .unwrap(),
        );
    }
    assert_eq!(
        engine
            .preview_plugin(package.to_string_lossy().into())
            .await
            .unwrap_err()
            .code,
        "plugin_previews"
    );
    let first = previews.remove(0);
    engine.discard_plugin_preview(&first.token).await.unwrap();
    assert!(!engine
        .root
        .join("plugin-packages")
        .join(&first.token)
        .exists());
    let another = engine
        .preview_plugin(package.to_string_lossy().into())
        .await
        .unwrap();
    assert!(engine.install_plugin(&another.token).await.is_ok());
    assert_eq!(
        engine
            .discard_plugin_preview(&another.token)
            .await
            .unwrap_err()
            .code,
        "plugin_changed"
    );
    for preview in previews {
        engine.discard_plugin_preview(&preview.token).await.unwrap();
    }
    assert_eq!(engine.plugin_catalog().unwrap().len(), 1);
    let state: Value = engine
        .db
        .get("plugin_registrations", "fixture")
        .unwrap()
        .unwrap();
    let token = state["package"].as_str().unwrap();
    let active = engine.root.join("plugin-packages").join(token);
    let saved = active.with_file_name(format!("{token}-backup"));
    fs::rename(&active, &saved).unwrap();
    #[cfg(windows)]
    assert!(std::process::Command::new("cmd.exe")
        .args(["/C", "mklink", "/J"])
        .arg(&active)
        .arg(&outside)
        .output()
        .unwrap()
        .status
        .success());
    #[cfg(unix)]
    std::os::unix::fs::symlink(&outside, &active).unwrap();
    assert_eq!(
        engine.plugin_catalog().unwrap()[0].error_code.as_deref(),
        Some("plugin_package")
    );
    assert!(engine.plugins().unwrap().is_empty());
    #[cfg(windows)]
    fs::remove_dir(&active).unwrap();
    #[cfg(unix)]
    fs::remove_file(&active).unwrap();
    fs::rename(&saved, &active).unwrap();
    assert_eq!(
        fs::read_to_string(outside.join("keep")).unwrap(),
        "external"
    );
}

#[tokio::test]
async fn extism_plugins_support_reverse_host_calls_and_permission_checks() {
    let root = tempdir().unwrap();
    let package = root.path().join("source");
    fs::create_dir(&package).unwrap();
    extism_fixture::compile_wasm(
        root.path(),
        "host_calls",
        r##"
#[no_mangle]
pub extern "C" fn moviepilot_invoke() -> i32 {
    let _ = read_input();
    let allowed = read_mem(unsafe { mp_call(alloc_str(r#"{"operation":"dashboard","arguments":{}}"#)) });
    let denied = read_mem(unsafe { mp_call(alloc_str(r#"{"operation":"get_settings","arguments":{}}"#)) });
    let notified = read_mem(unsafe { mp_notify(alloc_str(r#"{"title":"Extism","text":"Hello from Wasm"}"#)) });
    let published = read_mem(unsafe { mp_publish(alloc_str(r#"{"event":"extism.ping","data":{"ok":true}}"#)) });
    write_output(&format!(
        r#"{{"result":{{"allowed":{allowed},"denied":{denied},"notified":{notified},"published":{published}}}}}"#
    ));
    0
}
"##,
        &package.join("host_calls.wasm"),
    );
    let manifest = PluginManifest {
        id: "host_calls".into(),
        name: "Host calls fixture".into(),
        version: "1.0.0".into(),
        sdk_version: 1,
        capabilities: vec!["probe".into()],
        wasm: "host_calls.wasm".into(),
        permissions: Some(PluginPermissions {
            operations: vec!["read_only_public".into()],
            network: false,
            filesystem: PluginFilesystemPermission::DataDir,
        }),
        ..Default::default()
    };
    fs::write(
        package.join("manifest.json"),
        serde_json::to_vec(&manifest).unwrap(),
    )
    .unwrap();
    let engine = Engine::with_vault(&root.path().join("app"), Arc::new(EmptyVault)).unwrap();
    let plugin = install(&engine, &package).await;
    enable(&engine, plugin).await;
    let out = engine
        .invoke_plugin("host_calls", "probe", json!({}))
        .await
        .unwrap();
    assert_eq!(out["allowed"]["ok"], true);
    assert_eq!(out["denied"]["ok"], false);
    assert_eq!(out["denied"]["error"]["code"], "plugin_permission");
    assert_eq!(out["notified"]["ok"], true);
    assert_eq!(out["published"]["ok"], true);
}

#[tokio::test]
async fn extism_plugins_enforce_call_timeout() {
    let root = tempdir().unwrap();
    let package = root.path().join("source");
    fs::create_dir(&package).unwrap();
    extism_fixture::compile_wasm(
        root.path(),
        "timeout_plugin",
        r#"
#[no_mangle]
pub extern "C" fn moviepilot_invoke() -> i32 {
    let _ = read_input();
    loop {
        std::hint::spin_loop();
    }
}
"#,
        &package.join("timeout.wasm"),
    );
    let manifest = PluginManifest {
        id: "timeout".into(),
        name: "Timeout fixture".into(),
        version: "1.0.0".into(),
        sdk_version: 1,
        capabilities: vec!["spin".into()],
        wasm: "timeout.wasm".into(),
        limits: Some(PluginLimits {
            call_seconds: 1,
            concurrent_calls: 1,
        }),
        ..Default::default()
    };
    fs::write(
        package.join("manifest.json"),
        serde_json::to_vec(&manifest).unwrap(),
    )
    .unwrap();
    let engine = Engine::with_vault(&root.path().join("app"), Arc::new(EmptyVault)).unwrap();
    let plugin = install(&engine, &package).await;
    enable(&engine, plugin).await;
    assert_eq!(
        engine
            .invoke_plugin("timeout", "spin", json!({}))
            .await
            .unwrap_err()
            .code,
        "plugin_timeout"
    );
}

#[tokio::test]
async fn built_hello_world_wasm_package_runs_when_packaged() {
    let packaged = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/plugins/hello-world");
    if !packaged.join("hello-world.wasm").is_file() {
        return;
    }
    let root = tempdir().unwrap();
    let engine = Engine::with_vault(&root.path().join("app"), Arc::new(EmptyVault)).unwrap();
    let plugin = install(&engine, &packaged).await;
    enable(&engine, plugin).await;
    let echoed = engine
        .invoke_plugin("hello-world", "hello.echo", json!({"msg": "extism"}))
        .await
        .unwrap();
    assert_eq!(echoed, json!({"msg": "extism"}));
    let config = engine
        .invoke_plugin("hello-world", "hello.configuration", Value::Null)
        .await
        .unwrap();
    assert_eq!(config["greeting"], "Hello");
    assert_eq!(config["language"], "en");
}
