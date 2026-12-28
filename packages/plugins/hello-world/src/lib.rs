use moviepilot_sdk::{PluginContext, PluginEventRequest, RpcError};
use serde_json::{json, Value};

#[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
const CAPABILITIES: &[&str] = &["hello.echo", "hello.configuration", "hello.event"];

pub fn handle(method: &str, params: Value, context: PluginContext) -> Result<Value, RpcError> {
    if method == "hello.event" {
        let event = PluginEventRequest::from_params(params)?;
        Ok(json!({
            "delivery_id": event.delivery_id,
            "event": event.event.kind,
            "title": event.event.title,
        }))
    } else if method == "hello.configuration" {
        Ok(json!({
            "greeting": context.configuration.get("greeting"),
            "repetitions": context.configuration.get("repetitions"),
            "enabled": context.configuration.get("enabled"),
            "mode": context.configuration.get("mode"),
            "language": context.language,
        }))
    } else {
        Ok(params)
    }
}

#[cfg(target_arch = "wasm32")]
#[moviepilot_sdk::extism_pdk::plugin_fn]
pub fn moviepilot_invoke(input: String) -> moviepilot_sdk::extism_pdk::FnResult<String> {
    Ok(moviepilot_sdk::dispatch_json(&input, CAPABILITIES, handle))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handles_echo_configuration_and_event() {
        assert_eq!(
            handle("hello.echo", json!({"ok": true}), PluginContext::default()).unwrap(),
            json!({"ok": true})
        );
        let mut ctx = PluginContext::default();
        ctx.configuration.insert("greeting".into(), json!("Hi"));
        ctx.language = "zh-Hans".into();
        let cfg = handle("hello.configuration", Value::Null, ctx).unwrap();
        assert_eq!(cfg["greeting"], "Hi");
        assert_eq!(cfg["language"], "zh-Hans");
        let ev = handle(
            "hello.event",
            json!({
                "delivery_id": "d-1",
                "event": {
                    "sequence": 1,
                    "kind": "download_completed",
                    "subject_id": "s-1",
                    "title": "Test",
                    "created_at": "2026-01-01T00:00:00Z"
                },
                "data": {"ok": true}
            }),
            PluginContext::default(),
        )
        .unwrap();
        assert_eq!(ev["delivery_id"], "d-1");
        assert_eq!(ev["event"], "download_completed");
    }
}
