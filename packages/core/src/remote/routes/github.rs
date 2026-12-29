use super::{api_error, route_api_context, Transport};
use crate::{
    db::run_blocking, metadata::bounded_bytes, providers::parse_rss_proxy, AppError, Engine, Result,
};
use axum::{
    body::to_bytes,
    extract::{Path, Query, Request, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    net::{IpAddr, Ipv4Addr, Ipv6Addr},
    time::Duration,
};
use zeroize::Zeroizing;

const CONFIG_COLLECTION: &str = "github_config";
const CONFIG_KEY: &str = "default";
const TOKEN_VAULT_KEY: &str = "github_token";
const DEFAULT_API_BASE_URL: &str = "https://api.github.com";
const DEFAULT_RAW_BASE_URL: &str = "https://raw.githubusercontent.com";
const MAX_BODY_BYTES: usize = 64 * 1024;
const MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_SECS: u64 = 15;

const ALLOWED_GITHUB_HOSTS: &[&str] = &[
    "api.github.com",
    "github.com",
    "raw.githubusercontent.com",
    "gist.github.com",
    "gist.githubusercontent.com",
    "codeload.github.com",
    "objects.githubusercontent.com",
];

#[derive(Clone, Serialize, Deserialize)]
struct StoredGithubConfig {
    api_base_url: String,
    raw_base_url: String,
    use_proxy: bool,
}

impl Default for StoredGithubConfig {
    fn default() -> Self {
        Self {
            api_base_url: DEFAULT_API_BASE_URL.to_owned(),
            raw_base_url: DEFAULT_RAW_BASE_URL.to_owned(),
            use_proxy: false,
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UpdateGithubConfigRequest {
    api_base_url: Option<String>,
    raw_base_url: Option<String>,
    use_proxy: Option<bool>,
    token: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct ReleasesQuery {
    page: Option<u32>,
    per_page: Option<u32>,
}

#[derive(Deserialize)]
pub(super) struct ContentsQuery {
    #[serde(rename = "ref")]
    git_ref: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct TreeQuery {
    recursive: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct RawQuery {
    url: String,
}

pub(super) fn router() -> Router<Transport> {
    Router::new()
        .route(
            "/api/v1/github/config",
            get(get_config).put(save_config).post(save_config),
        )
        .route("/api/v1/github/rate-limit", get(rate_limit))
        .route("/api/v1/github/rate_limit", get(rate_limit))
        .route("/api/v1/github/repos/{owner}/{repo}", get(repo))
        .route(
            "/api/v1/github/repos/{owner}/{repo}/releases",
            get(releases),
        )
        .route(
            "/api/v1/github/repos/{owner}/{repo}/releases/latest",
            get(latest_release),
        )
        .route(
            "/api/v1/github/repos/{owner}/{repo}/contents",
            get(root_contents),
        )
        .route(
            "/api/v1/github/repos/{owner}/{repo}/contents/{*path}",
            get(contents),
        )
        .route(
            "/api/v1/github/repos/{owner}/{repo}/git/trees/{tree_sha}",
            get(tree),
        )
        .route("/api/v1/github/raw", get(raw))
}

async fn get_config(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    match run_blocking(move || {
        let config = load_config(&engine)?;
        let token_saved = load_token(&engine)?.is_some();
        Ok(json!({
            "api_base_url": config.api_base_url,
            "raw_base_url": config.raw_base_url,
            "use_proxy": config.use_proxy,
            "token_saved": token_saved,
        }))
    })
    .await
    {
        Ok(data) => Json(json!({"success": true, "data": data})).into_response(),
        Err(error) => app_error_response(error),
    }
}

async fn save_config(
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
    let bytes = match tokio::time::timeout(
        Duration::from_secs(5),
        to_bytes(request.into_body(), MAX_BODY_BYTES),
    )
    .await
    {
        Ok(Ok(bytes)) => bytes,
        Ok(Err(_)) => {
            return api_error(
                StatusCode::PAYLOAD_TOO_LARGE,
                "remote_input_limit",
                "The request body exceeds the size limit.",
            )
        }
        Err(_) => {
            return api_error(
                StatusCode::REQUEST_TIMEOUT,
                "remote_timeout",
                "The request body did not arrive in time.",
            )
        }
    };
    let payload: UpdateGithubConfigRequest = match serde_json::from_slice(&bytes) {
        Ok(value) => value,
        Err(_) => {
            return api_error(
                StatusCode::BAD_REQUEST,
                "validation",
                "Enter a valid JSON GitHub configuration payload.",
            )
        }
    };
    match run_blocking(move || {
        let mut config = load_config(&engine)?;
        if let Some(api_base_url) = payload.api_base_url {
            let parsed = validate_github_base_url(&api_base_url)?;
            config.api_base_url = parsed.as_str().trim_end_matches('/').to_owned();
        }
        if let Some(raw_base_url) = payload.raw_base_url {
            let parsed = validate_github_base_url(&raw_base_url)?;
            config.raw_base_url = parsed.as_str().trim_end_matches('/').to_owned();
        }
        if let Some(use_proxy) = payload.use_proxy {
            config.use_proxy = use_proxy;
        }
        if let Some(token) = payload.token {
            let trimmed = token.trim();
            if trimmed.len() > 1024 || trimmed.chars().any(char::is_control) {
                return Err(AppError::new(
                    "validation",
                    "GitHub token must be at most 1024 characters without control characters.",
                ));
            }
            engine.vault.set(TOKEN_VAULT_KEY, trimmed)?;
        }
        engine.db.put(CONFIG_COLLECTION, CONFIG_KEY, &config)?;
        let token_saved = load_token(&engine)?.is_some();
        Ok(json!({
            "api_base_url": config.api_base_url,
            "raw_base_url": config.raw_base_url,
            "use_proxy": config.use_proxy,
            "token_saved": token_saved,
        }))
    })
    .await
    {
        Ok(data) => Json(json!({"success": true, "data": data})).into_response(),
        Err(error) => app_error_response(error),
    }
}

async fn rate_limit(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    fetch_github_api(engine, "rate_limit".to_owned(), Vec::new()).await
}

async fn repo(
    State(state): State<Transport>,
    Path((owner, repo)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    if let Err(error) =
        validate_segment(&owner, "owner").and_then(|_| validate_segment(&repo, "repo"))
    {
        return app_error_response(error);
    }
    fetch_github_api(engine, format!("repos/{owner}/{repo}"), Vec::new()).await
}

async fn releases(
    State(state): State<Transport>,
    Path((owner, repo)): Path<(String, String)>,
    Query(query): Query<ReleasesQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    if let Err(error) =
        validate_segment(&owner, "owner").and_then(|_| validate_segment(&repo, "repo"))
    {
        return app_error_response(error);
    }
    let page = query.page.unwrap_or(1).clamp(1, 1000);
    let per_page = query.per_page.unwrap_or(30).clamp(1, 100);
    fetch_github_api(
        engine,
        format!("repos/{owner}/{repo}/releases"),
        vec![
            ("page".into(), page.to_string()),
            ("per_page".into(), per_page.to_string()),
        ],
    )
    .await
}

async fn latest_release(
    State(state): State<Transport>,
    Path((owner, repo)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    if let Err(error) =
        validate_segment(&owner, "owner").and_then(|_| validate_segment(&repo, "repo"))
    {
        return app_error_response(error);
    }
    fetch_github_api(
        engine,
        format!("repos/{owner}/{repo}/releases/latest"),
        Vec::new(),
    )
    .await
}

async fn root_contents(
    State(state): State<Transport>,
    Path((owner, repo)): Path<(String, String)>,
    Query(query): Query<ContentsQuery>,
    headers: HeaderMap,
) -> Response {
    contents_inner(state, owner, repo, String::new(), query, headers).await
}

async fn contents(
    State(state): State<Transport>,
    Path((owner, repo, path)): Path<(String, String, String)>,
    Query(query): Query<ContentsQuery>,
    headers: HeaderMap,
) -> Response {
    contents_inner(state, owner, repo, path, query, headers).await
}

async fn contents_inner(
    state: Transport,
    owner: String,
    repo: String,
    path: String,
    query: ContentsQuery,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    if let Err(error) = validate_segment(&owner, "owner")
        .and_then(|_| validate_segment(&repo, "repo"))
        .and_then(|_| validate_repo_path(&path))
    {
        return app_error_response(error);
    }
    let mut params = Vec::new();
    if let Some(git_ref) = query.git_ref.filter(|value| !value.is_empty()) {
        if let Err(error) = validate_segment(&git_ref, "ref") {
            return app_error_response(error);
        }
        params.push(("ref".into(), git_ref));
    }
    let endpoint_path = if path.is_empty() {
        format!("repos/{owner}/{repo}/contents")
    } else {
        format!("repos/{owner}/{repo}/contents/{path}")
    };
    fetch_github_api(engine, endpoint_path, params).await
}

async fn tree(
    State(state): State<Transport>,
    Path((owner, repo, tree_sha)): Path<(String, String, String)>,
    Query(query): Query<TreeQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    if let Err(error) = validate_segment(&owner, "owner")
        .and_then(|_| validate_segment(&repo, "repo"))
        .and_then(|_| validate_segment(&tree_sha, "tree_sha"))
    {
        return app_error_response(error);
    }
    let mut params = Vec::new();
    if let Some(recursive) = query.recursive.as_deref() {
        match recursive {
            "1" | "true" => params.push(("recursive".into(), "1".into())),
            "0" | "false" | "" => {}
            _ => {
                return api_error(
                    StatusCode::BAD_REQUEST,
                    "validation",
                    "Invalid recursive query parameter.",
                )
            }
        }
    }
    fetch_github_api(
        engine,
        format!("repos/{owner}/{repo}/git/trees/{tree_sha}"),
        params,
    )
    .await
}

async fn raw(
    State(state): State<Transport>,
    Query(query): Query<RawQuery>,
    headers: HeaderMap,
) -> Response {
    let (engine, _) = match route_api_context(&state, &headers) {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let Ok(_permit) = state.api_requests.try_acquire() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    let target = match validate_github_raw_url(&query.url) {
        Ok(url) => url,
        Err(error) => return app_error_response(error),
    };
    let worker = engine.clone();
    let (config, token) = match run_blocking(move || {
        let config = load_config(&worker)?;
        let token = load_token(&worker)?;
        Ok((config, token))
    })
    .await
    {
        Ok(parts) => parts,
        Err(error) => return app_error_response(error),
    };
    let client = match build_github_client(&engine, &config) {
        Ok(client) => client,
        Err(error) => return app_error_response(error),
    };
    let mut request = client.get(target.clone()).header(
        header::ACCEPT,
        "application/vnd.github.raw+json, text/plain, */*",
    );
    if let Some(token) = token.as_deref() {
        if should_attach_token(&target, &config) {
            request = request.bearer_auth(token);
        }
    }
    match tokio::time::timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS), async move {
        let response = request
            .send()
            .await
            .map_err(|_| AppError::new("service_unavailable", "GitHub request failed."))?;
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
                    "github_upstream",
                    &format!("GitHub returned HTTP {}.", status.as_u16()),
                );
            }
            let text = String::from_utf8_lossy(&bytes).into_owned();
            Json(json!({"success": true, "data": {"content": text, "url": target.as_str()}}))
                .into_response()
        }
        Ok(Err(error)) => app_error_response(error),
        Err(_) => api_error(
            StatusCode::GATEWAY_TIMEOUT,
            "github_timeout",
            "GitHub request timed out.",
        ),
    }
}

async fn fetch_github_api(
    engine: std::sync::Arc<Engine>,
    path: String,
    query: Vec<(String, String)>,
) -> Response {
    let worker = engine.clone();
    let (config, token) = match run_blocking(move || {
        let config = load_config(&worker)?;
        let token = load_token(&worker)?;
        Ok((config, token))
    })
    .await
    {
        Ok(parts) => parts,
        Err(error) => return app_error_response(error),
    };
    let url = match crate::providers::endpoint(&config.api_base_url, &path) {
        Ok(url) => url,
        Err(error) => return app_error_response(error),
    };
    let client = match build_github_client(&engine, &config) {
        Ok(client) => client,
        Err(error) => return app_error_response(error),
    };
    let mut request = client
        .get(&url)
        .query(&query)
        .header(header::ACCEPT, "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28");
    if let Some(token) = token.as_deref() {
        request = request.bearer_auth(token);
    }
    match tokio::time::timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS), async move {
        let response = request
            .send()
            .await
            .map_err(|_| AppError::new("service_unavailable", "GitHub request failed."))?;
        let status = response.status();
        let bytes = bounded_bytes(response, MAX_RESPONSE_BYTES).await?;
        Ok::<_, AppError>((status, bytes))
    })
    .await
    {
        Ok(Ok((status, bytes))) => {
            if !status.is_success() {
                let upstream_status = if status.as_u16() == 404 {
                    StatusCode::NOT_FOUND
                } else {
                    StatusCode::BAD_GATEWAY
                };
                return api_error(
                    upstream_status,
                    "github_upstream",
                    &format!("GitHub returned HTTP {}.", status.as_u16()),
                );
            }
            let body: Value = match serde_json::from_slice(&bytes) {
                Ok(value) => value,
                Err(_) => {
                    return api_error(
                        StatusCode::BAD_GATEWAY,
                        "github_response",
                        "GitHub returned an invalid JSON payload.",
                    )
                }
            };
            Json(json!({"success": true, "data": body})).into_response()
        }
        Ok(Err(error)) => app_error_response(error),
        Err(_) => api_error(
            StatusCode::GATEWAY_TIMEOUT,
            "github_timeout",
            "GitHub request timed out.",
        ),
    }
}

fn load_config(engine: &Engine) -> Result<StoredGithubConfig> {
    Ok(engine
        .db
        .get::<StoredGithubConfig>(CONFIG_COLLECTION, CONFIG_KEY)?
        .unwrap_or_default())
}

fn load_token(engine: &Engine) -> Result<Option<Zeroizing<String>>> {
    match engine.vault.get(TOKEN_VAULT_KEY) {
        Ok(value) if !value.trim().is_empty() => Ok(Some(Zeroizing::new(value))),
        Ok(_) => Ok(None),
        Err(error) if error.code == "credentials" => Ok(None),
        Err(error) => Err(error),
    }
}

fn build_github_client(engine: &Engine, config: &StoredGithubConfig) -> Result<reqwest::Client> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("MoviePilot-Desktop/0.1");
    if config.use_proxy {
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
    } else {
        builder = builder.no_proxy();
    }
    builder.build().map_err(Into::into)
}

fn should_attach_token(target: &url::Url, config: &StoredGithubConfig) -> bool {
    let Some(host) = target.host_str() else {
        return false;
    };
    let host_lower = host.trim_end_matches('.').to_ascii_lowercase();
    if matches!(
        host_lower.as_str(),
        "api.github.com" | "raw.githubusercontent.com"
    ) {
        return true;
    }
    [&config.api_base_url, &config.raw_base_url]
        .into_iter()
        .filter_map(|base| url::Url::parse(base).ok())
        .any(|base| {
            base.host_str()
                .is_some_and(|h| h.eq_ignore_ascii_case(&host_lower))
        })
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

fn validate_github_base_url(raw: &str) -> Result<url::Url> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return Err(AppError::new(
            "validation",
            "GitHub base URL must be between 1 and 2048 characters.",
        ));
    }
    let url = url::Url::parse(trimmed)
        .map_err(|_| AppError::new("validation", "Enter a valid HTTP(S) GitHub base URL."))?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(AppError::new(
            "validation",
            "GitHub base URL must use HTTP(S) without embedded credentials, queries, or fragments.",
        ));
    }
    let host = url
        .host_str()
        .ok_or_else(|| AppError::new("validation", "GitHub base URL must include a host."))?;
    let host_lower = host.trim_end_matches('.').to_ascii_lowercase();
    if host_lower.is_empty()
        || host_lower.ends_with(".local")
        || host_lower.ends_with(".internal")
        || host_lower == "localhost"
        || host_lower.ends_with(".localhost")
    {
        return Err(AppError::new(
            "validation",
            "GitHub base URL host is not allowed.",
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
                "GitHub base URL cannot target private, link-local, or restricted network addresses.",
            ));
        }
        return Ok(url);
    }
    if url.scheme() != "https" {
        return Err(AppError::new(
            "validation",
            "Non-loopback GitHub base URLs must use HTTPS.",
        ));
    }
    if !is_allowed_github_host(&host_lower) {
        return Err(AppError::new(
            "validation",
            "GitHub base URL must target an allowed GitHub domain.",
        ));
    }
    Ok(url)
}

fn validate_github_raw_url(raw: &str) -> Result<url::Url> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return Err(AppError::new(
            "validation",
            "GitHub URL must be between 1 and 2048 characters.",
        ));
    }
    let url = url::Url::parse(trimmed)
        .map_err(|_| AppError::new("validation", "Enter a valid HTTPS GitHub URL."))?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
    {
        return Err(AppError::new(
            "validation",
            "GitHub URLs must use HTTPS without embedded credentials or fragments.",
        ));
    }
    let host = url
        .host_str()
        .ok_or_else(|| AppError::new("validation", "GitHub URL must include a host."))?;
    let host_lower = host.trim_end_matches('.').to_ascii_lowercase();
    if host_lower.is_empty()
        || host_lower.ends_with(".local")
        || host_lower.ends_with(".internal")
        || host_lower == "localhost"
        || host_lower.ends_with(".localhost")
    {
        return Err(AppError::new(
            "validation",
            "GitHub URL host is not allowed.",
        ));
    }
    let ip_candidate = host_lower.trim_start_matches('[').trim_end_matches(']');
    if ip_candidate.parse::<IpAddr>().is_ok() {
        return Err(AppError::new(
            "validation",
            "GitHub URLs cannot target IP literals.",
        ));
    }
    if !is_allowed_github_host(&host_lower) {
        return Err(AppError::new(
            "validation",
            "GitHub URL must target an allowed GitHub domain.",
        ));
    }
    Ok(url)
}

fn is_allowed_github_host(host: &str) -> bool {
    ALLOWED_GITHUB_HOSTS.contains(&host)
        || host.ends_with(".github.com")
        || host.ends_with(".githubusercontent.com")
}

fn validate_segment(value: &str, label: &str) -> Result<()> {
    if value.is_empty()
        || value.len() > 128
        || value == "."
        || value == ".."
        || value.contains('/')
        || value.contains('\\')
        || value.contains('?')
        || value.contains('#')
        || value.contains('%')
        || value.contains("..")
        || value.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err(AppError::new(
            "validation",
            format!("Invalid GitHub {label} parameter."),
        ));
    }
    Ok(())
}

fn validate_repo_path(value: &str) -> Result<()> {
    if value.len() > 1024
        || value.contains('\\')
        || value.contains('?')
        || value.contains('#')
        || value.contains('%')
        || value.chars().any(char::is_control)
        || value.split('/').any(|seg| seg == ".." || seg == ".")
    {
        return Err(AppError::new(
            "validation",
            "Invalid GitHub repository path.",
        ));
    }
    Ok(())
}

fn app_error_response(error: AppError) -> Response {
    let status = match error.code.as_str() {
        "validation" | "configuration" => StatusCode::BAD_REQUEST,
        "not_found" => StatusCode::NOT_FOUND,
        "service_unavailable" => StatusCode::BAD_GATEWAY,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    api_error(status, &error.code, &error.message)
}
