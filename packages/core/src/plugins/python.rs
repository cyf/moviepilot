use super::{ReverseCaller, SessionConfig, SESSION_PROTOCOL_VERSION};
use crate::{
    models::{PluginLimits, PluginManifest},
    AppError,
};
use pyo3::{
    prelude::*,
    types::{PyDict, PyList},
};
use serde_json::{json, Value};
use std::{
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
use tokio::sync::Mutex;

const FRAME_BYTES: usize = 8 * 1024 * 1024;

#[pyclass(frozen)]
struct PyHostBridge {
    caller: ReverseCaller,
    handle: tokio::runtime::Handle,
}

impl PyHostBridge {
    fn invoke(&self, py: Python<'_>, operation: &str, arguments: Value) -> PyResult<Py<PyAny>> {
        let caller = self.caller.clone();
        let handle = self.handle.clone();
        let op = operation.to_owned();
        let outcome = py.detach(move || handle.block_on(caller(op, arguments)));
        match outcome {
            Ok(value) => {
                let encoded = serde_json::to_string(&value)
                    .map_err(|err| pyo3::exceptions::PyRuntimeError::new_err(err.to_string()))?;
                let json_mod = py.import("json")?;
                let parsed = json_mod.getattr("loads")?.call1((encoded,))?;
                Ok(parsed.unbind())
            }
            Err(error) => {
                let code = if error.code == "plugin_permission" {
                    -32003
                } else {
                    -32000
                };
                let errors_mod = py.import("bridge.errors")?;
                let exc = errors_mod.getattr("PluginHostError")?.call1((
                    operation,
                    code,
                    error.message,
                ))?;
                Err(PyErr::from_value(exc))
            }
        }
    }

    fn py_to_json(py: Python<'_>, value: Option<Bound<'_, PyAny>>) -> PyResult<Value> {
        let Some(value) = value else {
            return Ok(json!({}));
        };
        if value.is_none() {
            return Ok(json!({}));
        }
        let json_mod = py.import("json")?;
        let raw: String = json_mod.getattr("dumps")?.call1((value,))?.extract()?;
        serde_json::from_str(&raw)
            .map_err(|err| pyo3::exceptions::PyValueError::new_err(err.to_string()))
    }
}

#[pymethods]
impl PyHostBridge {
    #[pyo3(signature = (operation, arguments=None))]
    fn call(
        &self,
        py: Python<'_>,
        operation: String,
        arguments: Option<Bound<'_, PyAny>>,
    ) -> PyResult<Py<PyAny>> {
        let args = Self::py_to_json(py, arguments)?;
        self.invoke(py, &operation, args)
    }

    #[pyo3(signature = (title, text, channel=None, extra=None))]
    fn notify(
        &self,
        py: Python<'_>,
        title: String,
        text: String,
        channel: Option<String>,
        extra: Option<Bound<'_, PyAny>>,
    ) -> PyResult<Py<PyAny>> {
        let mut payload = json!({ "title": title, "text": text });
        if let Some(channel) = channel {
            payload["channel"] = json!(channel);
        }
        if let Some(extra) = extra.filter(|v| !v.is_none()) {
            payload["data"] = Self::py_to_json(py, Some(extra))?;
        }
        self.invoke(py, "plugin_notify", payload)
    }

    #[pyo3(signature = (event, data=None))]
    fn publish(
        &self,
        py: Python<'_>,
        event: String,
        data: Option<Bound<'_, PyAny>>,
    ) -> PyResult<Py<PyAny>> {
        let data = Self::py_to_json(py, data)?;
        self.invoke(
            py,
            "plugin_publish",
            json!({ "event": event, "data": data }),
        )
    }
}

fn ensure_bridge_loaded(py: Python<'_>, shim: &Path) -> PyResult<()> {
    let sys = py.import("sys")?;
    sys.setattr("dont_write_bytecode", true)?;
    let path_obj = sys.getattr("path")?;
    let path_list = path_obj.cast::<PyList>()?;
    let shim_str = shim.to_string_lossy().into_owned();
    let present = path_list
        .iter()
        .any(|item| item.extract::<String>().is_ok_and(|s| s == shim_str));
    if !present {
        path_list.insert(0, shim_str)?;
    }
    Ok(())
}

fn validate_embedded_version(py: Python<'_>, requirement: Option<&str>) -> crate::Result<()> {
    let Some(requirement) = requirement else {
        return Ok(());
    };
    let sys = py
        .import("sys")
        .map_err(|_| AppError::new("plugin_runtime", "Embedded Python runtime unavailable."))?;
    let info = sys
        .getattr("version_info")
        .map_err(|_| AppError::new("plugin_runtime", "Embedded Python version unavailable."))?;
    let major: u32 = info
        .getattr("major")
        .and_then(|v| v.extract())
        .map_err(|_| AppError::new("plugin_runtime", "Embedded Python version unavailable."))?;
    let minor: u32 = info
        .getattr("minor")
        .and_then(|v| v.extract())
        .map_err(|_| AppError::new("plugin_runtime", "Embedded Python version unavailable."))?;
    super::validate_python_version_number((major, minor), requirement)
}

fn map_py_err(prefix: &str, err: PyErr) -> AppError {
    AppError::new(prefix, err.to_string())
}

pub struct PythonSession {
    plugin_id: String,
    limits: PluginLimits,
    descriptor: Value,
    inner: Arc<Mutex<Option<Py<PyAny>>>>,
}

impl PythonSession {
    pub async fn open(
        directory: &Path,
        data_dir: &Path,
        manifest: &PluginManifest,
        config: SessionConfig,
    ) -> crate::Result<Self> {
        std::fs::create_dir_all(data_dir)?;
        let shim = super::python_shim_directory()?;
        let runtime = manifest
            .runtime
            .as_ref()
            .ok_or_else(|| AppError::new("plugin_manifest", "Plugin runtime is missing."))?;
        let entry = runtime.entry.clone().unwrap_or_default();
        let class = runtime.class.clone().unwrap_or_default();
        if entry.is_empty() || class.is_empty() {
            return Err(AppError::new(
                "plugin_manifest",
                "Python plugins must declare an entry module and class.",
            ));
        }
        let requirement = runtime.python.clone();
        let directory = PathBuf::from(directory);
        let data_dir = PathBuf::from(data_dir);
        let SessionConfig {
            plugin_id,
            instance_id,
            language,
            configuration,
            limits,
            policy,
            caller,
        } = config;
        let params_json = serde_json::to_string(&json!({
            "session_protocol": SESSION_PROTOCOL_VERSION,
            "plugin_id": plugin_id,
            "instance_id": instance_id,
            "language": language,
            "configuration": configuration,
            "engine": { "version": env!("CARGO_PKG_VERSION") },
            "limits": {
                "frame_bytes": FRAME_BYTES,
                "call_seconds": limits.call_seconds,
                "concurrent_calls": limits.concurrent_calls,
            },
            "capabilities": {
                "operations": policy.allowed_operations(),
                "network": policy.network(),
                "filesystem": "data_dir",
            },
            "root": directory.to_string_lossy(),
            "entry": entry,
            "class": class,
            "data_dir": data_dir.to_string_lossy(),
        }))?;
        let handle = tokio::runtime::Handle::current();

        let (session_obj, descriptor) = tokio::task::spawn_blocking(move || {
            Python::attach(|py| {
                validate_embedded_version(py, requirement.as_deref())?;
                ensure_bridge_loaded(py, &shim).map_err(|e| map_py_err("plugin_runtime", e))?;
                let json_mod = py
                    .import("json")
                    .map_err(|e| map_py_err("plugin_runtime", e))?;
                let params_py = json_mod
                    .getattr("loads")
                    .and_then(|f| f.call1((params_json,)))
                    .map_err(|e| map_py_err("plugin_runtime", e))?;
                let params_dict = params_py.cast::<PyDict>().map_err(|_| {
                    AppError::new("plugin_runtime", "Invalid Python session parameters.")
                })?;
                let bridge = Py::new(py, PyHostBridge { caller, handle })
                    .map_err(|e| map_py_err("plugin_runtime", e))?;
                let host_mod = py
                    .import("bridge.host")
                    .map_err(|e| map_py_err("plugin_runtime", e))?;
                let session = host_mod
                    .getattr("EmbeddedSession")
                    .and_then(|cls| cls.call1((params_dict, bridge)))
                    .map_err(|e| map_py_err("plugin_failure", e))?;
                let descriptor_str: String = session
                    .call_method0("descriptor_json")
                    .and_then(|v| v.extract())
                    .map_err(|e| map_py_err("plugin_protocol", e))?;
                let descriptor: Value = serde_json::from_str(&descriptor_str).map_err(|_| {
                    AppError::new("plugin_protocol", "Plugin returned an invalid descriptor.")
                })?;
                if descriptor["session_protocol"].as_u64()
                    != Some(u64::from(SESSION_PROTOCOL_VERSION))
                {
                    let _ = session.call_method0("shutdown");
                    return Err(AppError::new(
                        "plugin_protocol",
                        "Plugin did not negotiate the session protocol.",
                    ));
                }
                Ok((session.unbind(), descriptor))
            })
        })
        .await
        .map_err(|_| AppError::new("plugin_failure", "Python plugin initialization panicked."))??;

        Ok(Self {
            plugin_id,
            limits,
            descriptor,
            inner: Arc::new(Mutex::new(Some(session_obj))),
        })
    }

    pub fn descriptor(&self) -> Value {
        self.descriptor.clone()
    }

    pub fn methods(&self) -> Vec<String> {
        self.descriptor
            .get("methods")
            .and_then(Value::as_array)
            .map(|methods| {
                methods
                    .iter()
                    .filter_map(|method| method.get("method").and_then(Value::as_str))
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default()
    }

    pub async fn call(
        &self,
        method: &str,
        params: Value,
        timeout: Duration,
    ) -> crate::Result<Value> {
        let params_json = serde_json::to_string(&params)?;
        if params_json.len() > FRAME_BYTES {
            return Err(AppError::new(
                "plugin_input",
                "Plugin frame exceeds the negotiated limit.",
            ));
        }
        let session = {
            let guard = self.inner.lock().await;
            let Some(obj) = guard.as_ref() else {
                return Err(AppError::new("plugin_session", "Plugin session is closed."));
            };
            Python::attach(|py| obj.clone_ref(py))
        };
        let method = method.to_owned();
        let raw_future = tokio::task::spawn_blocking(move || {
            Python::attach(|py| {
                session
                    .bind(py)
                    .call_method1("call_json", (method, params_json))
                    .and_then(|v| v.extract::<String>())
                    .map_err(|e| map_py_err("plugin_failure", e))
            })
        });
        let raw = tokio::time::timeout(timeout, raw_future)
            .await
            .map_err(|_| AppError::new("plugin_timeout", "Plugin exceeded its call deadline."))?
            .map_err(|_| AppError::new("plugin_failure", "Python plugin worker panicked."))??;
        if raw.len() > FRAME_BYTES {
            return Err(AppError::new(
                "plugin_output",
                "Plugin output exceeded the frame limit.",
            ));
        }
        let response: Value = serde_json::from_str(&raw)
            .map_err(|_| AppError::new("plugin_response", "Plugin returned invalid JSON."))?;
        if let Some(error) = response.get("error").filter(|v| !v.is_null()) {
            let code = error.get("code").and_then(Value::as_i64).unwrap_or(-32603);
            let message = error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("plugin error");
            return Err(AppError::new(
                "plugin_response",
                format!("Plugin call failed ({code}): {message}"),
            ));
        }
        Ok(response.get("result").cloned().unwrap_or(Value::Null))
    }

    pub async fn push_event(&self, event: &Value, data: &Value) -> crate::Result<()> {
        let event_json = serde_json::to_string(event)?;
        let data_json = serde_json::to_string(data)?;
        let session = {
            let guard = self.inner.lock().await;
            let Some(obj) = guard.as_ref() else {
                return Err(AppError::new("plugin_session", "Plugin session is closed."));
            };
            Python::attach(|py| obj.clone_ref(py))
        };
        tokio::task::spawn_blocking(move || {
            Python::attach(|py| {
                session
                    .bind(py)
                    .call_method1("push_event_json", (event_json, data_json))
                    .map(|_| ())
                    .map_err(|e| map_py_err("plugin_failure", e))
            })
        })
        .await
        .map_err(|_| AppError::new("plugin_failure", "Python plugin event worker panicked."))?
    }

    pub async fn shutdown(&self) {
        let Some(session) = self.inner.lock().await.take() else {
            return;
        };
        let _ = tokio::task::spawn_blocking(move || {
            Python::attach(|py| {
                let _ = session.bind(py).call_method0("shutdown");
            });
        })
        .await;
    }

    pub fn plugin_id(&self) -> &str {
        &self.plugin_id
    }

    pub fn limits(&self) -> PluginLimits {
        self.limits
    }

    pub fn diagnostics(&self) -> Vec<String> {
        Vec::new()
    }

    pub fn diagnostics_for_level(&self, min_level: super::PluginLogLevel) -> Vec<String> {
        let lines = self.diagnostics();
        super::filter_plugin_log_lines(&lines, min_level)
    }
}
