//! MoviePilot Extism WebAssembly plugin SDK.
use serde::de::DeserializeOwned;
use serde_json::{json, Value};
use std::{
    io::{self, Read, Write},
    path::PathBuf,
};

#[cfg(target_arch = "wasm32")]
pub use extism_pdk;

pub const SDK_VERSION: u32 = 1;
pub const DATA_DIR_ENV: &str = "MOVIEPILOT_PLUGIN_DATA_DIR";

/// Typed parameters for declarative manifest event hooks. A delivery keeps its
/// ID across explicit retries; use it to deduplicate external effects.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PluginEventRequest {
    pub delivery_id: String,
    pub event: PluginEvent,
    pub data: Value,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PluginEvent {
    pub sequence: u32,
    pub kind: PluginEventKind,
    pub subject_id: String,
    pub title: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PluginEventKind {
    DownloadCompleted,
    FilesOrganized,
    SubscriptionCompleted,
    SiteRefreshed,
    MediaServerWebhook,
}

impl PluginEventRequest {
    pub fn from_params(params: Value) -> Result<Self, RpcError> {
        let value: Self = serde_json::from_value(params)
            .map_err(|_| RpcError::new(-32602, "Invalid plugin event parameters."))?;
        if value.delivery_id.is_empty() || value.event.sequence == 0 || value.data.is_null() {
            return Err(RpcError::new(
                -32602,
                "Missing plugin event identity or snapshot.",
            ));
        }
        Ok(value)
    }
}

#[derive(Clone)]
pub struct PluginContext {
    /// Saved settings, including declared secrets. Do not return or log credentials.
    pub configuration: serde_json::Map<String, Value>,
    pub language: String,
}

impl PluginContext {
    /// Reads one declared configuration value without exposing the whole
    /// configuration map in plugin code.
    ///
    /// A missing key is `Ok(None)`. A value with the wrong type is reported as
    /// invalid plugin input and never silently coerced.
    pub fn configuration_value<T: DeserializeOwned>(
        &self,
        key: &str,
    ) -> Result<Option<T>, RpcError> {
        self.configuration
            .get(key)
            .cloned()
            .map(serde_json::from_value)
            .transpose()
            .map_err(|_| RpcError::invalid_params())
    }
}

impl std::fmt::Debug for PluginContext {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("PluginContext")
            .field("language", &self.language)
            .field(
                "configuration_keys",
                &self.configuration.keys().collect::<Vec<_>>(),
            )
            .finish()
    }
}

impl Default for PluginContext {
    fn default() -> Self {
        Self {
            configuration: Default::default(),
            language: "en".into(),
        }
    }
}

fn context(request: &Value) -> Result<PluginContext, RpcError> {
    let Some(context) = request.get("context") else {
        return Ok(PluginContext::default());
    };
    let configuration = context
        .get("configuration")
        .and_then(Value::as_object)
        .cloned()
        .ok_or_else(|| RpcError::new(-32600, "Invalid plugin configuration context."))?;
    let language = context
        .get("language")
        .and_then(Value::as_str)
        .filter(|value| ["en", "zh-Hans"].contains(value))
        .ok_or_else(|| RpcError::new(-32600, "Invalid plugin language context."))?;
    Ok(PluginContext {
        configuration,
        language: language.into(),
    })
}

pub fn data_directory() -> io::Result<PathBuf> {
    #[cfg(target_arch = "wasm32")]
    {
        Ok(PathBuf::from("/data"))
    }
    #[cfg(not(target_arch = "wasm32"))]
    {
        std::env::var_os(DATA_DIR_ENV)
            .map(PathBuf::from)
            .map(Ok)
            .unwrap_or_else(std::env::current_dir)
    }
}

#[derive(Debug)]
pub struct RpcError {
    pub code: i32,
    pub message: String,
}

impl RpcError {
    pub fn new(code: i32, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    pub fn invalid_params() -> Self {
        Self::new(-32602, "Invalid plugin parameters.")
    }
}

#[cfg(target_arch = "wasm32")]
#[extism_pdk::host_fn]
extern "ExtismHost" {
    fn mp_call(input: String) -> String;
    fn mp_notify(input: String) -> String;
    fn mp_publish(input: String) -> String;
}

#[cfg(target_arch = "wasm32")]
fn parse_host_response(raw: String) -> Result<Value, RpcError> {
    let parsed: Value =
        serde_json::from_str(&raw).map_err(|_| RpcError::new(-32603, "Invalid host response."))?;
    if parsed.get("ok").and_then(Value::as_bool) == Some(true) {
        return Ok(parsed.get("result").cloned().unwrap_or(Value::Null));
    }
    let message = parsed
        .get("error")
        .and_then(|e| e.get("message"))
        .and_then(Value::as_str)
        .unwrap_or("Host call failed.");
    Err(RpcError::new(-32000, message))
}

#[cfg(target_arch = "wasm32")]
pub fn host_call(operation: &str, arguments: Value) -> Result<Value, RpcError> {
    let payload = json!({ "operation": operation, "arguments": arguments }).to_string();
    let raw = unsafe { mp_call(payload) }.map_err(|e| RpcError::new(-32000, e.to_string()))?;
    parse_host_response(raw)
}

#[cfg(target_arch = "wasm32")]
pub fn notify(title: &str, text: &str, channel: Option<&str>) -> Result<Value, RpcError> {
    let payload = json!({
        "title": title,
        "text": text,
        "channel": channel.unwrap_or("auto"),
    })
    .to_string();
    let raw = unsafe { mp_notify(payload) }.map_err(|e| RpcError::new(-32000, e.to_string()))?;
    parse_host_response(raw)
}

#[cfg(target_arch = "wasm32")]
pub fn publish(event: &str, data: Value) -> Result<Value, RpcError> {
    let payload = json!({ "event": event, "data": data }).to_string();
    let raw = unsafe { mp_publish(payload) }.map_err(|e| RpcError::new(-32000, e.to_string()))?;
    parse_host_response(raw)
}

fn envelope_response(result: Result<Value, RpcError>) -> Value {
    match result {
        Ok(value) => json!({ "result": value }),
        Err(error) => json!({ "error": { "code": error.code, "message": error.message } }),
    }
}

/// Dispatch one Extism plugin invocation envelope (`{"method","params","context"}`).
pub fn dispatch_json(
    input: &str,
    capabilities: &[&str],
    handler: impl FnOnce(&str, Value, PluginContext) -> Result<Value, RpcError>,
) -> String {
    let result = if input.len() > 66_560 {
        envelope_response(Err(RpcError::new(
            -32600,
            "Request envelope exceeds 65 KiB.",
        )))
    } else {
        match serde_json::from_str::<Value>(input) {
            Err(_) => envelope_response(Err(RpcError::new(-32700, "Invalid JSON."))),
            Ok(request) => {
                let method = request.get("method").and_then(Value::as_str);
                let outcome = match method {
                    None => Err(RpcError::new(-32600, "Invalid plugin request.")),
                    Some(method) if !capabilities.contains(&method) => {
                        Err(RpcError::new(-32601, "Capability not declared."))
                    }
                    Some(method) => context(&request).and_then(|ctx| {
                        handler(
                            method,
                            request.get("params").cloned().unwrap_or(Value::Null),
                            ctx,
                        )
                    }),
                };
                envelope_response(outcome)
            }
        }
    };
    let serialized = result.to_string();
    if serialized.len() > 1_048_575 {
        envelope_response(Err(RpcError::new(-32000, "Result exceeds 1 MiB."))).to_string()
    } else {
        serialized
    }
}

fn response(id: Value, result: Result<Value, RpcError>) -> Value {
    match result {
        Ok(value) => json!({"jsonrpc":"2.0","id":id,"result":value}),
        Err(error) => {
            json!({"jsonrpc":"2.0","id":id,"error":{"code":error.code,"message":error.message}})
        }
    }
}

pub fn serve(
    capabilities: &[&str],
    handler: impl FnOnce(&str, Value) -> Result<Value, RpcError>,
) -> io::Result<()> {
    serve_io(
        io::stdin().lock(),
        io::stdout().lock(),
        capabilities,
        handler,
    )
}

pub fn serve_io(
    input: impl Read,
    output: impl Write,
    capabilities: &[&str],
    handler: impl FnOnce(&str, Value) -> Result<Value, RpcError>,
) -> io::Result<()> {
    serve_io_with_context(input, output, capabilities, |method, params, _| {
        handler(method, params)
    })
}

pub fn serve_with_context(
    capabilities: &[&str],
    handler: impl FnOnce(&str, Value, PluginContext) -> Result<Value, RpcError>,
) -> io::Result<()> {
    serve_io_with_context(
        io::stdin().lock(),
        io::stdout().lock(),
        capabilities,
        handler,
    )
}

pub fn serve_io_with_context(
    mut input: impl Read,
    mut output: impl Write,
    capabilities: &[&str],
    handler: impl FnOnce(&str, Value, PluginContext) -> Result<Value, RpcError>,
) -> io::Result<()> {
    let mut bytes = Vec::new();
    input.by_ref().take(66_561).read_to_end(&mut bytes)?;
    let request = if bytes.len() > 66_560 {
        Err(RpcError::new(-32600, "Request envelope exceeds 65 KiB."))
    } else {
        serde_json::from_slice::<Value>(&bytes).map_err(|_| RpcError::new(-32700, "Invalid JSON."))
    };
    let result = match request {
        Err(error) => response(Value::Null, Err(error)),
        Ok(request) => {
            let id = request
                .get("id")
                .filter(|id| id.is_number() || id.is_string())
                .cloned()
                .unwrap_or(Value::Null);
            let method = request.get("method").and_then(Value::as_str);
            let result = if request["jsonrpc"] != "2.0" || id.is_null() || method.is_none() {
                Err(RpcError::new(-32600, "Invalid JSON-RPC request."))
            } else if !capabilities.contains(&method.unwrap_or_default()) {
                Err(RpcError::new(-32601, "Capability not declared."))
            } else {
                context(&request).and_then(|context| {
                    handler(
                        method.unwrap_or_default(),
                        request.get("params").cloned().unwrap_or(Value::Null),
                        context,
                    )
                })
            };
            response(id, result)
        }
    };
    let mut bytes = serde_json::to_vec(&result)?;
    if bytes.len() > 1_048_575 {
        bytes = serde_json::to_vec(&response(
            result["id"].clone(),
            Err(RpcError::new(-32000, "Result exceeds 1 MiB.")),
        ))?;
    }
    output.write_all(&bytes)?;
    output.write_all(b"\n")?;
    output.flush()
}

#[cfg(test)]
#[path = "../tests/unit/lib.rs"]
mod tests;
