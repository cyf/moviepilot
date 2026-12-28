use super::{api_error, route_api_context, Transport};
use crate::{
    db::run_blocking,
    models::{PluginConfigKind, PluginConfigurationUpdate, PluginInfo, PluginRuntimeKind},
    plugins::{PluginUiUpdate, PluginUiView},
    AppError, Result,
};
use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;

#[derive(Deserialize)]
pub(super) struct HistoryQuery {
    page: Option<u32>,
}

fn runtime_name(info: &PluginInfo) -> &'static str {
    if info
        .manifest
        .as_ref()
        .is_some_and(|manifest| manifest.is_python())
    {
        "python"
    } else {
        "extism"
    }
}

fn failure(error: AppError) -> Response {
    let status = match error.code.as_str() {
        "not_found" => StatusCode::NOT_FOUND,
        "plugin_disabled" | "plugin_capability" | "plugin_permission" => StatusCode::FORBIDDEN,
        "plugin_changed" | "plugin_configuration_changed" => StatusCode::CONFLICT,
        "plugin_timeout" => StatusCode::GATEWAY_TIMEOUT,
        "validation" | "plugin_input" | "plugin_configuration" | "plugin_manifest" => {
            StatusCode::BAD_REQUEST
        }
        _ => StatusCode::BAD_GATEWAY,
    };
    api_error(status, &error.code, &error.message)
}

fn find_plugin(engine: &crate::Engine, plugin_id: &str) -> Result<PluginInfo> {
    engine
        .plugin_catalog()?
        .into_iter()
        .find(|info| info.id == plugin_id)
        .ok_or_else(|| AppError::new("not_found", "Plugin was not found."))
}

pub(super) async fn list(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let items: Vec<Value> = engine
            .plugin_catalog()?
            .into_iter()
            .map(|info| {
                let runtime = runtime_name(&info);
                let manifest = info.manifest.as_ref();
                json!({
                    "id": info.id,
                    "plugin_name": manifest.map(|m| m.name.as_str()).unwrap_or(&info.id),
                    "plugin_version": manifest.map(|m| m.version.as_str()).unwrap_or(""),
                    "plugin_desc": manifest.and_then(|m| m.metadata.as_ref()).map(|d| d.description.as_str()).unwrap_or(""),
                    "plugin_author": manifest.and_then(|m| m.metadata.as_ref()).map(|d| d.author.as_str()).unwrap_or(""),
                    "plugin_icon": manifest.and_then(|m| m.metadata.as_ref()).map(|d| d.icon.as_str()).unwrap_or(""),
                    "plugin_label": manifest.and_then(|m| m.metadata.as_ref()).map(|d| d.labels.clone()).unwrap_or_default(),
                    "plugin_order": manifest.and_then(|m| m.order).unwrap_or(0),
                    "installed": true,
                    "state": info.enabled,
                    "runtime": runtime,
                    "capabilities": manifest.map(|m| m.capabilities.clone()).unwrap_or_default(),
                    "contributions": manifest.map(|m| m.contributions),
                    "revision": info.revision,
                    "error_code": info.error_code,
                })
            })
            .collect();
        Ok(items)
    })
    .await;
    match result {
        Ok(items) => Json(items).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn installed(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let ids: Vec<String> = engine
            .plugin_catalog()?
            .into_iter()
            .filter(|info| info.error_code.is_none())
            .map(|info| info.id)
            .collect();
        Ok(ids)
    })
    .await;
    match result {
        Ok(ids) => Json(ids).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn runtime(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let plugins: Vec<Value> = engine
            .plugin_catalog()?
            .into_iter()
            .map(|info| {
                json!({
                    "id": info.id,
                    "runtime": runtime_name(&info),
                    "enabled": info.enabled,
                    "error_code": info.error_code,
                })
            })
            .collect();
        Ok(json!({
            "runtimes": [PluginRuntimeKind::Extism, PluginRuntimeKind::Python],
            "plugins": plugins,
        }))
    })
    .await;
    match result {
        Ok(payload) => Json(payload).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn runtime_capabilities(
    State(state): State<Transport>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let plugins: Vec<Value> = engine
            .plugins()?
            .into_iter()
            .map(|manifest| {
                let runtime = if manifest.is_python() {
                    "python"
                } else {
                    "extism"
                };
                json!({
                    "id": manifest.id,
                    "name": manifest.name,
                    "runtime": runtime,
                    "capabilities": manifest.capabilities,
                    "permissions": manifest.permissions,
                    "contributions": manifest.contributions,
                })
            })
            .collect();
        Ok(plugins)
    })
    .await;
    match result {
        Ok(payload) => Json(payload).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn sidebar_nav(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine.plugin_sidebar_entries().await {
        Ok(entries) => Json(entries).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn dashboard_meta(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let plugins = match run_blocking(move || engine.plugins()).await {
        Ok(plugins) => plugins,
        Err(error) => return failure(error),
    };
    let mut items = Vec::new();
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    for manifest in plugins {
        if !manifest.contributions.dashboard_meta && !manifest.contributions.dashboard {
            continue;
        }
        if let Ok(meta) = engine.plugin_dashboard_meta(&manifest.id).await {
            for entry in meta {
                items.push(json!({
                    "id": manifest.id,
                    "name": manifest.name,
                    "key": entry.key,
                    "title": entry.name,
                }));
            }
        }
    }
    Json(items).into_response()
}

pub(super) async fn dashboard(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine.plugin_ui(&plugin_id, PluginUiView::Dashboard).await {
        Ok(snapshot) => Json(snapshot).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn dashboard_keyed(
    State(state): State<Transport>,
    Path((plugin_id, key)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine
        .plugin_ui_keyed(&plugin_id, PluginUiView::Dashboard, &key)
        .await
    {
        Ok(snapshot) => Json(snapshot).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn form(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let info = match find_plugin(&engine, &plugin_id) {
        Ok(info) => info,
        Err(error) => return failure(error),
    };
    if info
        .manifest
        .as_ref()
        .is_some_and(|manifest| manifest.uses_session())
    {
        return match engine.plugin_ui(&plugin_id, PluginUiView::Form).await {
            Ok(snapshot) => Json(snapshot).into_response(),
            Err(error) => failure(error),
        };
    }
    match engine.plugin_configuration(&plugin_id).await {
        Ok(config) => Json(config).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn page(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine.plugin_ui(&plugin_id, PluginUiView::Page).await {
        Ok(snapshot) => Json(snapshot).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn history(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    Query(query): Query<HistoryQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let page = query.page.unwrap_or(1).max(1);
    let result = run_blocking(move || engine.plugin_event_history(Some(plugin_id), page)).await;
    match result {
        Ok(page) => Json(page).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn reload(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    if let Err(error) = find_plugin(&engine, &plugin_id) {
        return failure(error);
    }
    engine.close_plugin_session(&plugin_id).await;
    Json(json!({ "success": true })).into_response()
}

pub(super) async fn reset(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let config = match engine.plugin_configuration(&plugin_id).await {
        Ok(config) => config,
        Err(error) => return failure(error),
    };
    match engine
        .reset_plugin_configuration(&plugin_id, &config.installation_revision, &config.revision)
        .await
    {
        Ok(_) => Json(json!({ "success": true })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn invoke(
    State(state): State<Transport>,
    Path((plugin_id, method)): Path<(String, String)>,
    headers: HeaderMap,
    Json(params): Json<Value>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine.invoke_plugin(&plugin_id, &method, params).await {
        Ok(result) => Json(result).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn get_config(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let info = match find_plugin(&engine, &plugin_id) {
        Ok(info) => info,
        Err(error) => return failure(error),
    };
    if info
        .manifest
        .as_ref()
        .is_some_and(|manifest| manifest.uses_session())
    {
        return match engine.plugin_ui(&plugin_id, PluginUiView::Form).await {
            Ok(snapshot) => Json(json!({
                "plugin_id": snapshot.plugin_id,
                "values": snapshot.model,
                "secrets": snapshot.secrets,
            }))
            .into_response(),
            Err(error) => failure(error),
        };
    }
    match engine.plugin_configuration(&plugin_id).await {
        Ok(config) => Json(json!({
            "plugin_id": config.plugin_id,
            "values": config.values,
            "secrets": config.secrets,
            "invalid_fields": config.invalid_fields,
        }))
        .into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn save_config(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Some(object) = body.as_object() else {
        return failure(AppError::new(
            "validation",
            "Plugin configuration payload must be a JSON object.",
        ));
    };
    let info = match find_plugin(&engine, &plugin_id) {
        Ok(info) => info,
        Err(error) => return failure(error),
    };
    if info
        .manifest
        .as_ref()
        .is_some_and(|manifest| manifest.uses_session())
    {
        let snapshot = match engine.plugin_ui(&plugin_id, PluginUiView::Form).await {
            Ok(snapshot) => snapshot,
            Err(error) => return failure(error),
        };
        let mut model = snapshot.model.as_object().cloned().unwrap_or_default();
        let mut secrets = BTreeMap::new();
        for (key, value) in object {
            if snapshot.secrets.contains_key(key) {
                let secret = if value.is_null() {
                    None
                } else {
                    value.as_str().map(str::to_owned)
                };
                secrets.insert(key.clone(), secret);
            } else {
                model.insert(key.clone(), value.clone());
            }
        }
        return match engine
            .save_plugin_ui(PluginUiUpdate {
                plugin_id,
                installation_revision: snapshot.installation_revision,
                revision: snapshot.revision,
                schema_revision: snapshot.schema_revision,
                model: Value::Object(model),
                secrets,
            })
            .await
        {
            Ok(_) => Json(json!({ "success": true })).into_response(),
            Err(error) => failure(error),
        };
    }

    let current = match engine.plugin_configuration(&plugin_id).await {
        Ok(config) => config,
        Err(error) => return failure(error),
    };
    let raw_values: Map<String, Value> = object
        .get("values")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_else(|| object.clone());
    let raw_secrets = object.get("secrets").and_then(Value::as_object);

    let mut values = current.values;
    let mut secrets = BTreeMap::new();
    for field in &current.fields {
        if field.kind == PluginConfigKind::Secret {
            if let Some(secret_val) = raw_secrets
                .and_then(|map| map.get(&field.key))
                .or_else(|| raw_values.get(&field.key))
            {
                let secret = if secret_val.is_null() {
                    None
                } else {
                    secret_val.as_str().map(str::to_owned)
                };
                secrets.insert(field.key.clone(), secret);
            }
        } else if let Some(val) = raw_values.get(&field.key) {
            values.insert(field.key.clone(), val.clone());
        }
    }

    match engine
        .save_plugin_configuration(PluginConfigurationUpdate {
            plugin_id,
            installation_revision: current.installation_revision,
            revision: current.revision,
            values,
            secrets,
        })
        .await
    {
        Ok(_) => Json(json!({ "success": true })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn uninstall(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let info = match find_plugin(&engine, &plugin_id) {
        Ok(info) => info,
        Err(error) => return failure(error),
    };
    match engine.uninstall_plugin(&plugin_id, &info.revision).await {
        Ok(()) => Json(json!({ "success": true })).into_response(),
        Err(error) => failure(error),
    }
}
