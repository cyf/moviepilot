use super::{api_error, route_api_context, Transport};
use crate::{
    agent::{ModelConfig, ModelProtocol, ModelProvider},
    db::run_blocking,
    metadata::bounded_bytes,
    providers::{endpoint, parse_rss_proxy},
    AppError, Engine, Result,
};
use axum::{
    body::to_bytes,
    extract::{Path, Query, Request, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    net::{IpAddr, Ipv4Addr, Ipv6Addr},
    time::Duration,
};
use zeroize::Zeroizing;

const MAX_BODY_BYTES: usize = 512 * 1024;
const MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_SECS: u64 = 60;

#[derive(Clone, Serialize, Deserialize)]
struct SavedProvider {
    config: ModelConfig,
    credential_revision: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct ModelsQuery {
    provider_id: Option<String>,
}

#[derive(Default, Deserialize)]
struct TestProviderRequest {
    provider_id: Option<String>,
}

pub(super) fn router() -> Router<Transport> {
    Router::new()
        .route("/api/v1/llm/status", get(status))
        .route("/api/v1/llm/providers", get(providers))
        .route("/api/v1/llm/models", get(models))
        .route("/api/v1/llm/test", post(test_provider))
        .route("/api/v1/llm/providers/{id}/test", post(test_provider_by_id))
        .route("/api/v1/llm/openai/models", get(openai_models))
        .route(
            "/api/v1/llm/openai/chat/completions",
            post(openai_chat_completions),
        )
        .route("/api/v1/llm/anthropic/models", get(anthropic_models))
        .route("/api/v1/llm/anthropic/messages", post(anthropic_messages))
}

async fn status(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    match run_blocking(move || {
        let providers = engine.model_providers()?;
        let ready: Vec<&ModelProvider> = providers.iter().filter(|p| is_ready(p)).collect();
        let active = ready.first().map(|p| public_provider_summary(p));
        Ok(json!({
            "enabled": !ready.is_empty(),
            "provider_count": providers.len(),
            "ready_count": ready.len(),
            "active_provider": active,
            "providers": providers.iter().map(public_provider_summary).collect::<Vec<_>>(),
        }))
    })
    .await
    {
        Ok(data) => Json(json!({"success": true, "data": data})).into_response(),
        Err(error) => app_error_response(error),
    }
}

async fn providers(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    match run_blocking(move || {
        let list = engine.model_providers()?;
        Ok(list
            .into_iter()
            .map(|p| {
                let ready = is_ready(&p);
                json!({
                    "config": p.config,
                    "credential_saved": p.credential_saved,
                    "ready": ready,
                })
            })
            .collect::<Vec<_>>())
    })
    .await
    {
        Ok(data) => Json(json!({"success": true, "data": data})).into_response(),
        Err(error) => app_error_response(error),
    }
}

async fn models(
    State(state): State<Transport>,
    Query(query): Query<ModelsQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    let worker = engine.clone();
    let provider_id =
        match run_blocking(move || resolve_provider_id(&worker, query.provider_id, None)).await {
            Ok(id) => id,
            Err(error) => return app_error_response(error),
        };
    match engine.model_catalog(&provider_id).await {
        Ok(models) => Json(json!({
            "success": true,
            "data": {
                "provider_id": provider_id,
                "models": models,
            }
        }))
        .into_response(),
        Err(error) => app_error_response(error),
    }
}

async fn test_provider(
    State(state): State<Transport>,
    headers: HeaderMap,
    request: Request,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    let bytes = match read_body(request, 16 * 1024).await {
        Ok(bytes) => bytes,
        Err(response) => return *response,
    };
    let payload: TestProviderRequest = if bytes.iter().all(|b| b.is_ascii_whitespace()) {
        TestProviderRequest::default()
    } else {
        match serde_json::from_slice(&bytes) {
            Ok(value) => value,
            Err(_) => {
                return api_error(
                    StatusCode::BAD_REQUEST,
                    "validation",
                    "Enter a valid JSON test request.",
                )
            }
        }
    };
    let worker = engine.clone();
    let provider_id =
        match run_blocking(move || resolve_provider_id(&worker, payload.provider_id, None)).await {
            Ok(id) => id,
            Err(error) => return app_error_response(error),
        };
    run_provider_test(engine, provider_id).await
}

async fn test_provider_by_id(
    State(state): State<Transport>,
    Path(provider_id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    run_provider_test(engine, provider_id).await
}

async fn run_provider_test(engine: std::sync::Arc<Engine>, provider_id: String) -> Response {
    match engine.test_model_provider(&provider_id).await {
        Ok(result) => Json(json!({
            "success": true,
            "data": {
                "provider_id": provider_id,
                "model": result.model,
                "reply": result.reply,
            }
        }))
        .into_response(),
        Err(error) => app_error_response(error),
    }
}

async fn openai_models(
    State(state): State<Transport>,
    Query(query): Query<ModelsQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    let worker = engine.clone();
    let provider_id = match run_blocking(move || {
        resolve_provider_id(
            &worker,
            query.provider_id,
            Some(&[ModelProtocol::OpenaiChat, ModelProtocol::OpenaiResponses]),
        )
    })
    .await
    {
        Ok(id) => id,
        Err(error) => return app_error_response(error),
    };
    match engine.model_catalog(&provider_id).await {
        Ok(models) => {
            let data = models
                .into_iter()
                .map(|id| {
                    json!({
                        "id": id,
                        "object": "model",
                        "owned_by": "provider",
                    })
                })
                .collect::<Vec<_>>();
            Json(json!({"object": "list", "data": data})).into_response()
        }
        Err(error) => app_error_response(error),
    }
}

async fn openai_chat_completions(
    State(state): State<Transport>,
    headers: HeaderMap,
    request: Request,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    let bytes = match read_body(request, MAX_BODY_BYTES).await {
        Ok(bytes) => bytes,
        Err(response) => return *response,
    };
    let mut body: Value = match serde_json::from_slice(&bytes) {
        Ok(value) => value,
        Err(_) => {
            return api_error(
                StatusCode::BAD_REQUEST,
                "validation",
                "Enter a valid JSON chat completion request.",
            )
        }
    };
    let Some(obj) = body.as_object_mut() else {
        return api_error(
            StatusCode::BAD_REQUEST,
            "validation",
            "Request body must be a JSON object.",
        );
    };
    if obj.get("stream").and_then(Value::as_bool) == Some(true) {
        return api_error(
            StatusCode::BAD_REQUEST,
            "validation",
            "Streaming responses are not supported on this compatibility route.",
        );
    }
    if !obj
        .get("messages")
        .and_then(Value::as_array)
        .is_some_and(|messages| !messages.is_empty())
    {
        return api_error(
            StatusCode::BAD_REQUEST,
            "validation",
            "Provide a non-empty messages array.",
        );
    }
    let requested_provider = obj
        .remove("provider_id")
        .and_then(|v| v.as_str().map(ToOwned::to_owned));

    let worker = engine.clone();
    let (config, secret) = match run_blocking(move || {
        let id = resolve_provider_id(
            &worker,
            requested_provider,
            Some(&[ModelProtocol::OpenaiChat, ModelProtocol::OpenaiResponses]),
        )?;
        load_runtime(&worker, &id)
    })
    .await
    {
        Ok(parts) => parts,
        Err(error) => return app_error_response(error),
    };
    if !obj.contains_key("model") {
        obj.insert("model".into(), json!(config.model));
    }
    obj.insert("stream".into(), json!(false));

    forward_provider_json(
        &engine,
        &config,
        secret.as_deref().map(String::as_str),
        "chat/completions",
        body,
    )
    .await
}

async fn anthropic_models(
    State(state): State<Transport>,
    Query(query): Query<ModelsQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    let worker = engine.clone();
    let provider_id = match run_blocking(move || {
        resolve_provider_id(
            &worker,
            query.provider_id,
            Some(&[ModelProtocol::Anthropic]),
        )
    })
    .await
    {
        Ok(id) => id,
        Err(error) => return app_error_response(error),
    };
    match engine.model_catalog(&provider_id).await {
        Ok(models) => {
            let data = models
                .into_iter()
                .map(|id| {
                    json!({
                        "id": id,
                        "type": "model",
                        "display_name": id,
                    })
                })
                .collect::<Vec<_>>();
            Json(json!({"data": data, "has_more": false})).into_response()
        }
        Err(error) => app_error_response(error),
    }
}

async fn anthropic_messages(
    State(state): State<Transport>,
    headers: HeaderMap,
    request: Request,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    let bytes = match read_body(request, MAX_BODY_BYTES).await {
        Ok(bytes) => bytes,
        Err(response) => return *response,
    };
    let mut body: Value = match serde_json::from_slice(&bytes) {
        Ok(value) => value,
        Err(_) => {
            return api_error(
                StatusCode::BAD_REQUEST,
                "validation",
                "Enter a valid JSON Anthropic messages request.",
            )
        }
    };
    let Some(obj) = body.as_object_mut() else {
        return api_error(
            StatusCode::BAD_REQUEST,
            "validation",
            "Request body must be a JSON object.",
        );
    };
    if obj.get("stream").and_then(Value::as_bool) == Some(true) {
        return api_error(
            StatusCode::BAD_REQUEST,
            "validation",
            "Streaming responses are not supported on this compatibility route.",
        );
    }
    if !obj
        .get("messages")
        .and_then(Value::as_array)
        .is_some_and(|messages| !messages.is_empty())
    {
        return api_error(
            StatusCode::BAD_REQUEST,
            "validation",
            "Provide a non-empty messages array.",
        );
    }
    let requested_provider = obj
        .remove("provider_id")
        .and_then(|v| v.as_str().map(ToOwned::to_owned));

    let worker = engine.clone();
    let (config, secret) = match run_blocking(move || {
        let id = resolve_provider_id(
            &worker,
            requested_provider,
            Some(&[ModelProtocol::Anthropic]),
        )?;
        load_runtime(&worker, &id)
    })
    .await
    {
        Ok(parts) => parts,
        Err(error) => return app_error_response(error),
    };
    if !obj.contains_key("model") {
        obj.insert("model".into(), json!(config.model));
    }
    if !obj.contains_key("max_tokens") {
        obj.insert("max_tokens".into(), json!(config.max_output_tokens));
    }
    obj.insert("stream".into(), json!(false));

    forward_provider_json(
        &engine,
        &config,
        secret.as_deref().map(String::as_str),
        "messages",
        body,
    )
    .await
}

async fn forward_provider_json(
    engine: &Engine,
    config: &ModelConfig,
    secret: Option<&str>,
    path: &str,
    body: Value,
) -> Response {
    if let Err(error) = validate_provider_base_url(&config.base_url) {
        return app_error_response(error);
    }
    let url = match endpoint(&config.base_url, path) {
        Ok(url) => url,
        Err(error) => return app_error_response(error),
    };
    let client = match build_llm_client(engine) {
        Ok(client) => client,
        Err(error) => return app_error_response(error),
    };
    let mut request = client.post(url).json(&body);
    if config.protocol == ModelProtocol::Anthropic {
        request = request.header("anthropic-version", "2023-06-01");
    }
    request = match (config.protocol, secret) {
        (ModelProtocol::Anthropic, Some(secret)) => request.header("x-api-key", secret),
        (ModelProtocol::Gemini, Some(secret)) => request.header("x-goog-api-key", secret),
        (_, Some(secret)) => request.bearer_auth(secret),
        (_, None) => request,
    };

    match tokio::time::timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS), async move {
        let response = request
            .send()
            .await
            .map_err(|_| AppError::new("service_unavailable", "LLM provider request failed."))?;
        let status = response.status();
        let bytes = bounded_bytes(response, MAX_RESPONSE_BYTES).await?;
        Ok::<_, AppError>((status, bytes))
    })
    .await
    {
        Ok(Ok((status, bytes))) => {
            if !status.is_success() {
                return api_error(
                    StatusCode::BAD_GATEWAY,
                    "llm_upstream",
                    &format!("LLM provider returned HTTP {}.", status.as_u16()),
                );
            }
            let payload: Value = match serde_json::from_slice(&bytes) {
                Ok(value) => value,
                Err(_) => {
                    return api_error(
                        StatusCode::BAD_GATEWAY,
                        "llm_response",
                        "LLM provider returned an invalid JSON payload.",
                    )
                }
            };
            Json(payload).into_response()
        }
        Ok(Err(error)) => app_error_response(error),
        Err(_) => api_error(
            StatusCode::GATEWAY_TIMEOUT,
            "llm_timeout",
            "LLM provider request timed out.",
        ),
    }
}

fn is_ready(provider: &ModelProvider) -> bool {
    provider.config.enabled && (!provider.config.credential_required || provider.credential_saved)
}

fn public_provider_summary(provider: &ModelProvider) -> Value {
    json!({
        "id": provider.config.id,
        "name": provider.config.name,
        "enabled": provider.config.enabled,
        "protocol": provider.config.protocol,
        "base_url": provider.config.base_url,
        "model": provider.config.model,
        "credential_required": provider.config.credential_required,
        "credential_saved": provider.credential_saved,
        "ready": is_ready(provider),
    })
}

fn resolve_provider_id(
    engine: &Engine,
    requested: Option<String>,
    protocols: Option<&[ModelProtocol]>,
) -> Result<String> {
    let providers = engine.model_providers()?;
    if let Some(id) = requested.filter(|id| !id.trim().is_empty()) {
        let provider = providers
            .into_iter()
            .find(|p| p.config.id == id)
            .ok_or_else(|| {
                AppError::new("not_found", "The requested LLM provider was not found.")
            })?;
        if let Some(allowed) = protocols {
            if !allowed.contains(&provider.config.protocol) {
                return Err(AppError::new(
                    "validation",
                    "The selected LLM provider does not match the requested protocol.",
                ));
            }
        }
        if !is_ready(&provider) {
            return Err(AppError::new(
                "configuration",
                "The selected LLM provider is disabled or missing credentials.",
            ));
        }
        return Ok(provider.config.id);
    }

    let matching: Vec<ModelProvider> = providers
        .into_iter()
        .filter(|p| {
            is_ready(p) && protocols.is_none_or(|allowed| allowed.contains(&p.config.protocol))
        })
        .collect();
    if matching.is_empty() {
        return Err(AppError::new(
            "configuration",
            "No enabled LLM provider is configured for this protocol.",
        ));
    }
    if matching.len() > 1 {
        return Err(AppError::new(
            "validation",
            "Multiple LLM providers are configured; specify provider_id.",
        ));
    }
    Ok(matching.into_iter().next().unwrap().config.id)
}

fn load_runtime(engine: &Engine, id: &str) -> Result<(ModelConfig, Option<Zeroizing<String>>)> {
    let saved = engine
        .db
        .get::<SavedProvider>("model_providers", id)?
        .ok_or_else(|| AppError::new("not_found", "The requested LLM provider was not found."))?;
    if !saved.config.enabled {
        return Err(AppError::new(
            "configuration",
            "The selected LLM provider is disabled.",
        ));
    }
    let secret = if saved.config.credential_required {
        let revision = saved.credential_revision.as_deref().ok_or_else(|| {
            AppError::new(
                "configuration",
                "Configure credentials for this LLM provider.",
            )
        })?;
        let key = format!("model_credential:{id}:{revision}");
        let value = engine.vault.get(&key)?;
        if value.is_empty() {
            return Err(AppError::new(
                "configuration",
                "Configure credentials for this LLM provider.",
            ));
        }
        Some(Zeroizing::new(value))
    } else {
        None
    };
    Ok((saved.config, secret))
}

fn build_llm_client(engine: &Engine) -> Result<reqwest::Client> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("MoviePilot-Desktop/0.1");
    let settings = engine.settings()?;
    if let Some(proxy_url) = settings.http_proxy_url.as_deref() {
        let mut proxy = parse_rss_proxy(proxy_url)?;
        if let Some(username) = settings.http_proxy_username.as_deref() {
            let password = Zeroizing::new(engine.http_proxy_password(proxy_url, username)?);
            proxy = proxy.basic_auth(username, &password);
        }
        builder = builder.proxy(proxy);
    } else {
        builder = builder.no_proxy();
    }
    builder.build().map_err(Into::into)
}

fn validate_provider_base_url(raw: &str) -> Result<url::Url> {
    let url = url::Url::parse(raw.trim())
        .map_err(|_| AppError::new("configuration", "Enter a valid LLM base URL."))?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(AppError::new(
            "configuration",
            "LLM base URL must use HTTP(S) without embedded credentials, queries, or fragments.",
        ));
    }
    let host = url
        .host_str()
        .ok_or_else(|| AppError::new("configuration", "LLM base URL must include a host."))?;
    let host_lower = host.trim_end_matches('.').to_ascii_lowercase();
    if host_lower.is_empty() || host_lower.ends_with(".local") || host_lower.ends_with(".internal")
    {
        return Err(AppError::new(
            "validation",
            "LLM base URL host is not allowed.",
        ));
    }
    let ip_candidate = host_lower.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = ip_candidate.parse::<IpAddr>() {
        let disallowed = match ip {
            IpAddr::V4(v4) => is_disallowed_ipv4(v4, true),
            IpAddr::V6(v6) => is_disallowed_ipv6(v6, true),
        };
        if disallowed {
            return Err(AppError::new(
                "validation",
                "LLM base URL cannot target private, link-local, or restricted network addresses.",
            ));
        }
    }
    Ok(url)
}

fn is_disallowed_ipv4(ip: Ipv4Addr, allow_loopback: bool) -> bool {
    let octets = ip.octets();
    let is_cgnat = octets[0] == 100 && (octets[1] & 0b1100_0000) == 64;
    let is_benchmark = octets[0] == 198 && (octets[1] == 18 || octets[1] == 19);
    let is_doc = (octets[0] == 192 && octets[1] == 0 && octets[2] == 2)
        || (octets[0] == 198 && octets[1] == 51 && octets[2] == 100)
        || (octets[0] == 203 && octets[1] == 0 && octets[2] == 113);
    if ip.is_loopback() {
        return !allow_loopback;
    }
    ip.is_private()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_multicast()
        || ip.is_broadcast()
        || is_cgnat
        || is_benchmark
        || is_doc
}

fn is_disallowed_ipv6(ip: Ipv6Addr, allow_loopback: bool) -> bool {
    if let Some(mapped) = ip.to_ipv4_mapped() {
        return is_disallowed_ipv4(mapped, allow_loopback);
    }
    if ip.is_loopback() {
        return !allow_loopback;
    }
    let seg0 = ip.segments()[0];
    let is_ula = (seg0 & 0xfe00) == 0xfc00;
    let is_link_local = (seg0 & 0xffc0) == 0xfe80;
    ip.is_unspecified() || ip.is_multicast() || is_ula || is_link_local
}

async fn read_body(
    request: Request,
    max_bytes: usize,
) -> std::result::Result<Zeroizing<Vec<u8>>, Box<Response>> {
    let bytes = tokio::time::timeout(
        Duration::from_secs(5),
        to_bytes(request.into_body(), max_bytes),
    )
    .await
    .map_err(|_| {
        Box::new(api_error(
            StatusCode::REQUEST_TIMEOUT,
            "remote_timeout",
            "The request body did not arrive in time.",
        ))
    })?
    .map_err(|_| {
        Box::new(api_error(
            StatusCode::PAYLOAD_TOO_LARGE,
            "remote_input_limit",
            "The request body exceeds the size limit.",
        ))
    })?;
    Ok(Zeroizing::new(
        bytes
            .try_into_mut()
            .map_or_else(|bytes| bytes.to_vec(), Vec::from),
    ))
}

fn app_error_response(error: AppError) -> Response {
    let status = match error.code.as_str() {
        "validation" | "configuration" | "agent_validation" => StatusCode::BAD_REQUEST,
        "not_found" | "model_missing" => StatusCode::NOT_FOUND,
        "agent_busy" => StatusCode::TOO_MANY_REQUESTS,
        "model_catalog_timeout" => StatusCode::GATEWAY_TIMEOUT,
        "service_unavailable" => StatusCode::BAD_GATEWAY,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    api_error(status, &error.code, &error.message)
}
