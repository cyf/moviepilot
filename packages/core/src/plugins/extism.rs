use super::{PluginPolicy, ReverseCaller};
use crate::{
    models::{PluginFilesystemPermission, PluginManifest},
    AppError,
};
use extism::{host_fn, Manifest as ExtismManifest, PluginBuilder, UserData, Wasm, PTR};
use serde_json::{json, Value};
use std::{path::Path, time::Duration};

const MAX_INPUT_BYTES: usize = 65_536;
const MAX_ENVELOPE_BYTES: usize = 66_559;
const MAX_OUTPUT_BYTES: usize = 1_048_576;
const MAX_MEMORY_PAGES: u32 = 4096;

#[derive(Clone)]
struct HostBridge {
    caller: ReverseCaller,
    handle: tokio::runtime::Handle,
}

fn dispatch_host_call(
    user_data: UserData<HostBridge>,
    operation: String,
    arguments: Value,
) -> std::result::Result<String, extism::Error> {
    let bridge = {
        let data = user_data.get()?;
        let guard = data
            .lock()
            .map_err(|_| extism::Error::msg("Plugin host lock unavailable."))?;
        guard.clone()
    };
    let outcome = bridge
        .handle
        .block_on((bridge.caller)(operation, arguments));
    Ok(match outcome {
        Ok(result) => json!({ "ok": true, "result": result }).to_string(),
        Err(error) => {
            json!({ "ok": false, "error": { "code": error.code, "message": error.message } })
                .to_string()
        }
    })
}

host_fn!(mp_call(user_data: HostBridge; input: String) -> String {
    let parsed: Value = serde_json::from_str(&input).unwrap_or(Value::Null);
    let operation = parsed
        .get("operation")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let arguments = parsed.get("arguments").cloned().unwrap_or_else(|| json!({}));
    dispatch_host_call(user_data, operation, arguments)
});

host_fn!(mp_notify(user_data: HostBridge; input: String) -> String {
    let parsed: Value = serde_json::from_str(&input).unwrap_or_else(|_| json!({}));
    dispatch_host_call(user_data, "plugin_notify".into(), parsed)
});

host_fn!(mp_publish(user_data: HostBridge; input: String) -> String {
    let parsed: Value = serde_json::from_str(&input).unwrap_or_else(|_| json!({}));
    dispatch_host_call(user_data, "plugin_publish".into(), parsed)
});

fn noop_caller() -> ReverseCaller {
    std::sync::Arc::new(|_, _| {
        Box::pin(async {
            Err(AppError::new(
                "plugin_permission",
                "Plugin host callbacks are unavailable in this context.",
            ))
        })
    })
}

fn host_path(path: &Path) -> String {
    let text = path.to_string_lossy();
    #[cfg(windows)]
    if let Some(stripped) = text.strip_prefix(r"\\?\") {
        if !stripped.starts_with("UNC\\") {
            return stripped.to_owned();
        }
    }
    text.into_owned()
}

pub(crate) async fn invoke(
    root: &Path,
    manifest: &PluginManifest,
    method: &str,
    params: Value,
    data: Option<&Path>,
    context: Value,
    bridge: Option<(PluginPolicy, ReverseCaller)>,
) -> crate::Result<Value> {
    super::validate(manifest)?;
    if manifest.is_python() {
        return Err(AppError::new(
            "plugin_runtime",
            "Python plugins must run through the compatibility session host.",
        ));
    }
    if serde_json::to_vec(&params)?.len() > MAX_INPUT_BYTES {
        return Err(AppError::new(
            "plugin_input",
            "Plugin parameters exceed 64 KiB.",
        ));
    }
    if !manifest.capabilities.iter().any(|c| c == method) {
        return Err(AppError::new(
            "plugin_capability",
            "Plugin does not declare this capability.",
        ));
    }
    let root = std::fs::canonicalize(root)?;
    let directory = std::fs::canonicalize(root.join(&manifest.id))?;
    if !directory.starts_with(&root) {
        return Err(AppError::new(
            "plugin_manifest",
            "Plugin directory escapes the installation root.",
        ));
    }
    let module = std::fs::canonicalize(directory.join(manifest.wasm_module()))?;
    if !module.starts_with(&directory) {
        return Err(AppError::new(
            "plugin_manifest",
            "WebAssembly module escapes plugin directory.",
        ));
    }
    let request = serde_json::to_vec(&json!({
        "method": method,
        "params": params,
        "context": {
            "configuration": context.get("configuration").cloned().unwrap_or_else(|| json!({})),
            "language": context.get("language").and_then(Value::as_str).unwrap_or("en"),
            "plugin_id": manifest.id,
        }
    }))?;
    if request.len() > MAX_ENVELOPE_BYTES {
        return Err(AppError::new(
            "plugin_input",
            "Plugin parameters and configuration exceed the request envelope limit.",
        ));
    }

    let wasm_bytes = std::fs::read(&module)?;
    let limits = manifest.limits();
    let timeout = Duration::from_secs(limits.call_seconds.max(1) as u64);
    let (policy, caller) =
        bridge.unwrap_or_else(|| (PluginPolicy::from_manifest(manifest), noop_caller()));
    let filesystem = manifest
        .permissions
        .as_ref()
        .map(|p| p.filesystem)
        .unwrap_or(PluginFilesystemPermission::DataDir);
    let allowed_data = data
        .filter(|_| filesystem != PluginFilesystemPermission::None)
        .map(|path| {
            std::fs::create_dir_all(path)?;
            Ok::<_, std::io::Error>(host_path(&std::fs::canonicalize(path)?))
        })
        .transpose()?;
    let language = context
        .get("language")
        .and_then(Value::as_str)
        .unwrap_or("en")
        .to_owned();
    let plugin_id = manifest.id.clone();
    let handle = tokio::runtime::Handle::current();

    tokio::task::spawn_blocking(move || {
        let mut extism_manifest = ExtismManifest::new([Wasm::data(wasm_bytes)])
            .with_timeout(timeout)
            .with_memory_max(MAX_MEMORY_PAGES)
            .with_config_key("plugin_id", &plugin_id)
            .with_config_key("language", &language);
        if let Some(data_path) = allowed_data {
            extism_manifest = extism_manifest
                .with_config_key("data_dir", "/data")
                .with_allowed_path(data_path, "/data");
        }
        if policy.network() {
            extism_manifest = extism_manifest.with_allowed_host("*");
        }

        let host_data = UserData::new(HostBridge { caller, handle });
        let mut plugin = PluginBuilder::new(extism_manifest)
            .with_wasi(true)
            .with_function("mp_call", [PTR], [PTR], host_data.clone(), mp_call)
            .with_function("mp_notify", [PTR], [PTR], host_data.clone(), mp_notify)
            .with_function("mp_publish", [PTR], [PTR], host_data, mp_publish)
            .build()
            .map_err(|error| {
                AppError::new(
                    "plugin_failure",
                    format!("Plugin module could not be loaded: {error}"),
                )
            })?;

        let output = plugin
            .call::<&[u8], &[u8]>("moviepilot_invoke", &request)
            .map_err(|error| {
                let message = error.to_string();
                let lower = message.to_ascii_lowercase();
                if lower.contains("timeout") || lower.contains("timed out") {
                    AppError::new("plugin_timeout", "Plugin exceeded its call deadline.")
                } else {
                    AppError::new(
                        "plugin_failure",
                        format!("Plugin execution failed: {message}"),
                    )
                }
            })?;

        if output.len() > MAX_OUTPUT_BYTES {
            return Err(AppError::new(
                "plugin_output",
                "Plugin output exceeded 1 MiB.",
            ));
        }

        let response: Value = serde_json::from_slice(output)
            .map_err(|_| AppError::new("plugin_response", "Plugin returned invalid JSON."))?;
        if let Some(error) = response.get("error").filter(|value| !value.is_null()) {
            let message = error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("Plugin returned an error.");
            return Err(AppError::new("plugin_response", message));
        }
        response
            .get("result")
            .cloned()
            .ok_or_else(|| AppError::new("plugin_response", "Plugin returned an invalid response."))
    })
    .await
    .map_err(|_| AppError::new("plugin_failure", "Plugin worker panicked."))?
}
