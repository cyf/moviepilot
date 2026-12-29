use super::{api_error, route_api_context, Transport};
use crate::{
    db::run_blocking,
    models::{PluginConfigKind, PluginConfigurationUpdate, PluginInfo, PluginRuntimeKind},
    plugins::{
        MarketplaceInstallOptions, PluginCloneOptions, PluginLogLevel, PluginUiUpdate, PluginUiView,
    },
    AppError, Result,
};
use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashSet};

#[derive(Deserialize)]
pub(super) struct HistoryQuery {
    page: Option<u32>,
}

#[derive(Deserialize)]
pub(super) struct CapabilitiesQuery {
    plugin_id: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct PluginDataQuery {
    key: Option<String>,
    max_chars: Option<usize>,
}

#[derive(Serialize, Deserialize)]
struct StoredPluginData {
    key: String,
    value: Value,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub(super) struct PluginFolderEntry {
    #[serde(default)]
    plugins: Vec<String>,
    #[serde(flatten)]
    extra: BTreeMap<String, Value>,
}

#[derive(Deserialize)]
pub(super) struct FolderUpdateRequest {
    new_name: Option<String>,
    #[serde(flatten)]
    changes: BTreeMap<String, Value>,
}

#[derive(Deserialize)]
#[serde(untagged)]
pub(super) enum FolderPluginsRequest {
    List(Vec<String>),
    Conditional {
        plugins: Vec<String>,
        expected_plugins: Option<Vec<String>>,
    },
}

const PLUGIN_FOLDERS_COLLECTION: &str = "plugin_folders";
const PLUGIN_FOLDERS_DOC_ID: &str = "folders";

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

#[derive(Deserialize)]
pub(super) struct PluginListQuery {
    state: Option<String>,
}

pub(super) async fn list(
    State(state): State<Transport>,
    Query(query): Query<PluginListQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    if query.state.as_deref() == Some("market") {
        return match engine.fetch_online_plugins(None, None).await {
            Ok(catalog) => Json(catalog.plugins).into_response(),
            Err(error) => failure(error),
        };
    }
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
    Query(query): Query<CapabilitiesQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let plugin_filter = query
        .plugin_id
        .as_deref()
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(str::to_owned);
    let result = run_blocking(move || {
        let plugins: Vec<Value> = engine
            .plugins()?
            .into_iter()
            .filter(|manifest| {
                plugin_filter
                    .as_deref()
                    .is_none_or(|wanted| manifest.id == wanted)
            })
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
        Ok(()) => {
            let _ = run_blocking(move || {
                engine.db.write_once(|tx| {
                    let mut folders = load_folders_tx(tx)?;
                    let mut changed = false;
                    for entry in folders.values_mut() {
                        let before = entry.plugins.len();
                        entry.plugins.retain(|id| id != &plugin_id);
                        if entry.plugins.len() != before {
                            changed = true;
                        }
                    }
                    if changed {
                        tx.put(PLUGIN_FOLDERS_COLLECTION, PLUGIN_FOLDERS_DOC_ID, &folders)?;
                    }
                    Ok(())
                })
            })
            .await;
            Json(json!({ "success": true })).into_response()
        }
        Err(error) => failure(error),
    }
}

pub(super) async fn agent_pets(State(state): State<Transport>, headers: HeaderMap) -> Response {
    if let Err(response) = route_api_context(&state, &headers) {
        return *response;
    }
    Json(Vec::<Value>::new()).into_response()
}

fn value_kind(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

pub(super) async fn runtime_data(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    Query(query): Query<PluginDataQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        find_plugin(&engine, &plugin_id)?;
        let collection = format!("plugin_data:{plugin_id}");
        let mut payload = if let Some(key) = query.key.as_deref().filter(|k| !k.is_empty()) {
            let value = engine
                .db
                .get::<StoredPluginData>(&collection, key)?
                .map(|stored| stored.value)
                .unwrap_or(Value::Null);
            json!({ "plugin_id": plugin_id, "key": key, "value": value })
        } else {
            let mut values = Map::new();
            for stored in engine.db.list::<StoredPluginData>(&collection)? {
                values.insert(stored.key, stored.value);
            }
            json!({ "plugin_id": plugin_id, "values": Value::Object(values) })
        };
        if let Some(max_chars) = query.max_chars {
            let serialized = payload.to_string();
            if serialized.chars().count() > max_chars {
                let preview: String = serialized.chars().take(max_chars).collect();
                payload = json!({
                    "plugin_id": plugin_id,
                    "truncated": true,
                    "preview": preview,
                });
            }
        }
        Ok(payload)
    })
    .await;
    match result {
        Ok(data) => Json(json!({ "success": true, "message": null, "data": data })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn runtime_data_summary(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        find_plugin(&engine, &plugin_id)?;
        let collection = format!("plugin_data:{plugin_id}");
        let mut entries = engine.db.list::<StoredPluginData>(&collection)?;
        entries.sort_by(|left, right| left.key.cmp(&right.key));
        let mut total_bytes = 0usize;
        let keys: Vec<Value> = entries
            .into_iter()
            .map(|stored| {
                let bytes = serde_json::to_vec(&stored.value)
                    .map(|raw| raw.len())
                    .unwrap_or_default();
                total_bytes = total_bytes.saturating_add(bytes);
                json!({
                    "key": stored.key,
                    "kind": value_kind(&stored.value),
                    "bytes": bytes,
                })
            })
            .collect();
        Ok(json!({
            "plugin_id": plugin_id,
            "key_count": keys.len(),
            "total_bytes": total_bytes,
            "keys": keys,
        }))
    })
    .await;
    match result {
        Ok(data) => Json(json!({ "success": true, "message": null, "data": data })).into_response(),
        Err(error) => failure(error),
    }
}

fn validate_folder_name(name: &str) -> Result<&str> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.len() > 128
        || trimmed.chars().any(char::is_control)
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err(AppError::new(
            "validation",
            "Folder name must be 1-128 characters without slashes or control characters.",
        ));
    }
    Ok(trimmed)
}

fn deduplicate_plugins(plugins: Vec<String>) -> Result<Vec<String>> {
    let mut seen = HashSet::new();
    let mut out = Vec::with_capacity(plugins.len());
    for plugin_id in plugins {
        let trimmed = plugin_id.trim();
        if trimmed.is_empty() || trimmed.len() > 128 || trimmed.chars().any(char::is_control) {
            return Err(AppError::new("validation", "Invalid plugin identifier."));
        }
        if seen.insert(trimmed.to_owned()) {
            out.push(trimmed.to_owned());
        }
    }
    Ok(out)
}

fn load_folders_tx(tx: &mut crate::db::WriteTxn) -> Result<BTreeMap<String, PluginFolderEntry>> {
    Ok(tx
        .get::<BTreeMap<String, PluginFolderEntry>>(
            PLUGIN_FOLDERS_COLLECTION,
            PLUGIN_FOLDERS_DOC_ID,
        )?
        .unwrap_or_default())
}

pub(super) async fn folders(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        Ok(engine
            .db
            .get::<BTreeMap<String, PluginFolderEntry>>(
                PLUGIN_FOLDERS_COLLECTION,
                PLUGIN_FOLDERS_DOC_ID,
            )?
            .unwrap_or_default())
    })
    .await;
    match result {
        Ok(folders) => Json(folders).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn save_folders(
    State(state): State<Transport>,
    headers: HeaderMap,
    Json(folders): Json<BTreeMap<String, PluginFolderEntry>>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let mut normalized = BTreeMap::new();
        for (name, mut entry) in folders {
            let valid_name = validate_folder_name(&name)?.to_owned();
            entry.plugins = deduplicate_plugins(entry.plugins)?;
            normalized.insert(valid_name, entry);
        }
        engine.db.put(
            PLUGIN_FOLDERS_COLLECTION,
            PLUGIN_FOLDERS_DOC_ID,
            &normalized,
        )
    })
    .await;
    match result {
        Ok(()) => Json(json!({ "success": true, "message": null, "data": null })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn create_folder(
    State(state): State<Transport>,
    Path(folder_name): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let name = validate_folder_name(&folder_name)?.to_owned();
        engine.db.write_once(|tx| {
            let mut folders = load_folders_tx(tx)?;
            if folders.contains_key(&name) {
                return Err(AppError::new("plugin_changed", "Folder already exists."));
            }
            folders.insert(name, PluginFolderEntry::default());
            tx.put(PLUGIN_FOLDERS_COLLECTION, PLUGIN_FOLDERS_DOC_ID, &folders)
        })
    })
    .await;
    match result {
        Ok(()) => Json(json!({ "success": true, "message": null, "data": null })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn delete_folder(
    State(state): State<Transport>,
    Path(folder_name): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let name = validate_folder_name(&folder_name)?.to_owned();
        engine.db.write_once(|tx| {
            let mut folders = load_folders_tx(tx)?;
            if folders.remove(&name).is_none() {
                return Err(AppError::new("not_found", "Folder was not found."));
            }
            tx.put(PLUGIN_FOLDERS_COLLECTION, PLUGIN_FOLDERS_DOC_ID, &folders)
        })
    })
    .await;
    match result {
        Ok(()) => Json(json!({ "success": true, "message": null, "data": null })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn update_folder(
    State(state): State<Transport>,
    Path(folder_name): Path<String>,
    headers: HeaderMap,
    Json(payload): Json<FolderUpdateRequest>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let current_name = validate_folder_name(&folder_name)?.to_owned();
        let target_name = match payload.new_name.as_deref() {
            Some(new_name) => validate_folder_name(new_name)?.to_owned(),
            None => current_name.clone(),
        };
        engine.db.write_once(|tx| {
            let mut folders = load_folders_tx(tx)?;
            let mut entry = folders
                .remove(&current_name)
                .ok_or_else(|| AppError::new("not_found", "Folder was not found."))?;
            if target_name != current_name && folders.contains_key(&target_name) {
                return Err(AppError::new(
                    "plugin_changed",
                    "Target folder name already exists.",
                ));
            }
            for (key, value) in payload.changes {
                if key == "plugins" {
                    let list: Vec<String> = serde_json::from_value(value).map_err(|_| {
                        AppError::new("validation", "Folder plugins must be an array of strings.")
                    })?;
                    entry.plugins = deduplicate_plugins(list)?;
                } else {
                    entry.extra.insert(key, value);
                }
            }
            folders.insert(target_name, entry);
            tx.put(PLUGIN_FOLDERS_COLLECTION, PLUGIN_FOLDERS_DOC_ID, &folders)
        })
    })
    .await;
    match result {
        Ok(()) => Json(json!({ "success": true, "message": null, "data": null })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn update_folder_plugins(
    State(state): State<Transport>,
    Path(folder_name): Path<String>,
    headers: HeaderMap,
    Json(payload): Json<FolderPluginsRequest>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let name = validate_folder_name(&folder_name)?.to_owned();
        let (plugins, expected) = match payload {
            FolderPluginsRequest::List(plugins) => (plugins, None),
            FolderPluginsRequest::Conditional {
                plugins,
                expected_plugins,
            } => (plugins, expected_plugins),
        };
        let plugins = deduplicate_plugins(plugins)?;
        let expected = expected.map(deduplicate_plugins).transpose()?;
        engine.db.write_once(|tx| {
            let mut folders = load_folders_tx(tx)?;
            let entry = folders
                .get_mut(&name)
                .ok_or_else(|| AppError::new("not_found", "Folder was not found."))?;
            if let Some(expected_list) = expected {
                if entry.plugins != expected_list {
                    return Err(AppError::new(
                        "plugin_changed",
                        "Folder plugins changed; reload and try again.",
                    ));
                }
            }
            entry.plugins = plugins;
            tx.put(PLUGIN_FOLDERS_COLLECTION, PLUGIN_FOLDERS_DOC_ID, &folders)
        })
    })
    .await;
    match result {
        Ok(()) => Json(json!({ "success": true, "message": null, "data": null })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn assign_folder_plugin(
    State(state): State<Transport>,
    Path((folder_name, plugin_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let name = validate_folder_name(&folder_name)?.to_owned();
        let plugin_id = plugin_id.trim().to_owned();
        if plugin_id.is_empty() || plugin_id.len() > 128 || plugin_id.chars().any(char::is_control)
        {
            return Err(AppError::new("validation", "Invalid plugin identifier."));
        }
        engine.db.write_once(|tx| {
            let mut folders = load_folders_tx(tx)?;
            if !folders.contains_key(&name) {
                return Err(AppError::new("not_found", "Folder was not found."));
            }
            for (current, entry) in &mut folders {
                if current != &name {
                    entry.plugins.retain(|id| id != &plugin_id);
                }
            }
            let target = folders
                .get_mut(&name)
                .ok_or_else(|| AppError::new("not_found", "Folder was not found."))?;
            if !target.plugins.contains(&plugin_id) {
                target.plugins.push(plugin_id);
            }
            tx.put(PLUGIN_FOLDERS_COLLECTION, PLUGIN_FOLDERS_DOC_ID, &folders)
        })
    })
    .await;
    match result {
        Ok(()) => Json(json!({ "success": true, "message": null, "data": null })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn remove_folder_plugin(
    State(state): State<Transport>,
    Path((folder_name, plugin_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let name = validate_folder_name(&folder_name)?.to_owned();
        let plugin_id = plugin_id.trim().to_owned();
        engine.db.write_once(|tx| {
            let mut folders = load_folders_tx(tx)?;
            let entry = folders
                .get_mut(&name)
                .ok_or_else(|| AppError::new("not_found", "Folder was not found."))?;
            entry.plugins.retain(|id| id != &plugin_id);
            tx.put(PLUGIN_FOLDERS_COLLECTION, PLUGIN_FOLDERS_DOC_ID, &folders)
        })
    })
    .await;
    match result {
        Ok(()) => Json(json!({ "success": true, "message": null, "data": null })).into_response(),
        Err(error) => failure(error),
    }
}

#[derive(Deserialize)]
pub(super) struct LogLevelQuery {
    level: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct LogLevelPayload {
    level: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct InstancesQuery {
    source_plugin_id: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct OnlinePluginsQuery {
    repo: Option<String>,
    search: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct StatisticQuery {
    plugin_id: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct RatingPayload {
    rating: u8,
}

#[derive(Deserialize)]
pub(super) struct MarketplaceSettingsPayload {
    #[serde(default)]
    repos: Vec<String>,
    statistic_url: Option<String>,
    #[serde(default)]
    github_proxy: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct InstallPluginQuery {
    #[serde(alias = "repo")]
    repo_url: Option<String>,
    force: Option<bool>,
    version: Option<String>,
}

pub(super) async fn get_log_level(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let level = engine.plugin_log_level(&plugin_id)?;
        Ok(json!({
            "plugin_id": plugin_id,
            "level": level.as_str(),
        }))
    })
    .await;
    match result {
        Ok(payload) => Json(payload).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn set_log_level(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    Query(query): Query<LogLevelQuery>,
    headers: HeaderMap,
    body: Option<Json<LogLevelPayload>>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let raw_level = body
        .and_then(|Json(payload)| payload.level)
        .or(query.level)
        .unwrap_or_default();
    let result = run_blocking(move || {
        let parsed = PluginLogLevel::parse(&raw_level)?;
        let saved = engine.set_plugin_log_level(&plugin_id, parsed)?;
        Ok(json!({
            "success": true,
            "plugin_id": plugin_id,
            "level": saved.as_str(),
        }))
    })
    .await;
    match result {
        Ok(payload) => Json(payload).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn reset_log_level(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        let level = engine.reset_plugin_log_level(&plugin_id)?;
        Ok(json!({
            "success": true,
            "plugin_id": plugin_id,
            "level": level.as_str(),
        }))
    })
    .await;
    match result {
        Ok(payload) => Json(payload).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn session_logs(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let level = match engine.plugin_log_level(&plugin_id) {
        Ok(level) => level,
        Err(error) => return failure(error),
    };
    match engine.plugin_session_logs(&plugin_id).await {
        Ok(logs) => Json(json!({
            "plugin_id": plugin_id,
            "level": level.as_str(),
            "logs": logs,
        }))
        .into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn clone_plugin(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
    body: Option<Json<PluginCloneOptions>>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let options = body.map(|Json(opts)| opts).unwrap_or_default();
    match engine.clone_plugin(&plugin_id, options).await {
        Ok(instance) => Json(json!({
            "success": true,
            "instance": instance,
        }))
        .into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn plugin_clones(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || engine.plugin_instances(Some(&plugin_id))).await;
    match result {
        Ok(instances) => Json(instances).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn list_instances(
    State(state): State<Transport>,
    Query(query): Query<InstancesQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result =
        run_blocking(move || engine.plugin_instances(query.source_plugin_id.as_deref())).await;
    match result {
        Ok(instances) => Json(instances).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn delete_instance(
    State(state): State<Transport>,
    Path(instance_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine.delete_plugin_instance(&instance_id).await {
        Ok(()) => Json(json!({ "success": true, "instance_id": instance_id })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn online_plugins(
    State(state): State<Transport>,
    Query(query): Query<OnlinePluginsQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine
        .fetch_online_plugins(query.repo.as_deref(), query.search.as_deref())
        .await
    {
        Ok(catalog) => Json(catalog).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn plugin_statistics(
    State(state): State<Transport>,
    Query(query): Query<StatisticQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine.plugin_statistics(query.plugin_id.as_deref()).await {
        Ok(report) => Json(report).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn rate_plugin(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    headers: HeaderMap,
    Json(payload): Json<RatingPayload>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || engine.rate_plugin(&plugin_id, payload.rating)).await;
    match result {
        Ok(entry) => Json(json!({ "success": true, "statistic": entry })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn get_marketplace(
    State(state): State<Transport>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || engine.plugin_marketplace_settings()).await;
    match result {
        Ok(settings) => Json(settings).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn save_marketplace(
    State(state): State<Transport>,
    headers: HeaderMap,
    Json(payload): Json<MarketplaceSettingsPayload>,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let result = run_blocking(move || {
        engine.save_plugin_marketplace_settings_with_proxy(
            payload.repos,
            payload.statistic_url,
            payload.github_proxy,
        )
    })
    .await;
    match result {
        Ok(settings) => Json(json!({ "success": true, "settings": settings })).into_response(),
        Err(error) => failure(error),
    }
}

pub(super) async fn install(
    State(state): State<Transport>,
    Path(plugin_id): Path<String>,
    Query(query): Query<InstallPluginQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    match engine
        .install_marketplace_plugin(
            &plugin_id,
            MarketplaceInstallOptions {
                repo_url: query.repo_url,
                force: query.force,
                version: query.version,
            },
        )
        .await
    {
        Ok(installed) => {
            let version = installed
                .plugin
                .manifest
                .as_ref()
                .map(|m| m.version.as_str())
                .unwrap_or("");
            Json(json!({
                "success": true,
                "message": null,
                "data": {
                    "id": installed.plugin.id,
                    "installed": true,
                    "version": version,
                    "revision": installed.plugin.revision,
                    "repo_url": installed.repo_url,
                    "synthesized_manifest": installed.synthesized_manifest,
                    "requirements": installed.requirements,
                    "upgraded": installed.upgraded,
                }
            }))
            .into_response()
        }
        Err(error) => failure(error),
    }
}
