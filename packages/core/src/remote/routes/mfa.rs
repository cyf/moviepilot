use super::{api_error, header_token, server_context, Transport};
use crate::{
    accounts::{Access, Accounts, Principal, Role},
    db::run_blocking,
    remote::auth::{bearer, forbidden, unauthorized},
    AppError, Engine, Result,
};
use axum::{
    body::to_bytes,
    extract::{Request, State},
    http::{header, header::CACHE_CONTROL, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::json;
use std::{sync::Arc, time::Duration};
use zeroize::{Zeroize, Zeroizing};

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct SetupRequest {
    issuer: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CodeRequest {
    code: String,
}

impl Drop for CodeRequest {
    fn drop(&mut self) {
        self.code.zeroize();
    }
}

pub(super) fn router() -> Router<Transport> {
    Router::new()
        .route("/api/v1/mfa/status", get(status))
        .route("/api/v1/mfa/setup", post(setup))
        .route("/api/v1/mfa/generate", post(setup))
        .route("/api/v1/mfa/enable", post(enable))
        .route("/api/v1/mfa/disable", post(disable))
        .route("/api/v1/mfa/challenge", post(challenge))
        .route("/api/v1/mfa/verify", post(challenge))
        .route(
            "/api/v1/mfa/recovery-codes/regenerate",
            post(regenerate_recovery_codes),
        )
        .route(
            "/api/v1/mfa/recovery-codes/verify",
            post(verify_recovery_code),
        )
}

async fn mfa_identity(
    state: &Transport,
    headers: &HeaderMap,
) -> std::result::Result<(Arc<Engine>, Principal), Box<Response>> {
    let (engine, _) = server_context(state, headers)?;
    let token = if headers.contains_key(header::AUTHORIZATION) {
        bearer(headers)
    } else {
        header_token(headers, "x-api-key")
    }
    .ok_or_else(|| Box::new(unauthorized()))?;
    let token = Zeroizing::new(token.to_owned());
    let worker = engine.clone();
    let principal = run_blocking(move || Accounts::new(&worker.db).authorize_token(&token))
        .await
        .map_err(|_| Box::new(unauthorized()))?;

    let allowed = match &principal.token.access {
        Access::Desktop => true,
        Access::Rest { operations } => {
            operations.contains("compatibility_api")
                && matches!(principal.account.role, Role::SuperAdmin | Role::Admin)
        }
        Access::Mcp { .. } => false,
    };
    if !allowed {
        return Err(Box::new(forbidden()));
    }
    Ok((engine, principal))
}

async fn read_json_body<T: DeserializeOwned>(
    request: Request,
    allow_empty: bool,
) -> std::result::Result<Option<T>, Box<Response>> {
    let bytes = tokio::time::timeout(
        Duration::from_secs(5),
        to_bytes(request.into_body(), 16 * 1024),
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
    let bytes = Zeroizing::new(
        bytes
            .try_into_mut()
            .map_or_else(|bytes| bytes.to_vec(), Vec::from),
    );
    if bytes.iter().all(|b| b.is_ascii_whitespace()) {
        if allow_empty {
            return Ok(None);
        }
        return Err(Box::new(api_error(
            StatusCode::BAD_REQUEST,
            "remote_arguments",
            "The request body does not match the expected fields.",
        )));
    }
    serde_json::from_slice::<T>(&bytes).map(Some).map_err(|_| {
        Box::new(api_error(
            StatusCode::BAD_REQUEST,
            "remote_arguments",
            "The request body does not match the expected fields.",
        ))
    })
}

fn mfa_response<T: Serialize>(result: Result<T>) -> Response {
    let result = result.and_then(|value| serde_json::to_value(value).map_err(AppError::from));
    let mut response = match result {
        Ok(value) => Json(json!({
            "success": true,
            "message": null,
            "data": if value.is_null() { serde_json::Value::Null } else { value },
        }))
        .into_response(),
        Err(error) => {
            let status = match error.code.as_str() {
                "account_unknown" => StatusCode::NOT_FOUND,
                "account_disabled" => StatusCode::FORBIDDEN,
                "mfa_already_enabled" => StatusCode::CONFLICT,
                "database" | "database_conflict" | "mfa_generation" => {
                    StatusCode::SERVICE_UNAVAILABLE
                }
                _ => StatusCode::BAD_REQUEST,
            };
            api_error(status, &error.code, &error.message)
        }
    };
    response
        .headers_mut()
        .insert(CACHE_CONTROL, "no-store".parse().expect("static header"));
    response
}

async fn status(State(state): State<Transport>, headers: HeaderMap) -> Response {
    let (engine, principal) = match mfa_identity(&state, &headers).await {
        Ok(context) => context,
        Err(response) => return *response,
    };
    mfa_response(
        run_blocking(move || Accounts::new(&engine.db).mfa_status(principal.account.id)).await,
    )
}

async fn setup(State(state): State<Transport>, request: Request) -> Response {
    let (engine, principal) = match mfa_identity(&state, request.headers()).await {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let payload: SetupRequest = match read_json_body(request, true).await {
        Ok(payload) => payload.unwrap_or_default(),
        Err(response) => return *response,
    };
    mfa_response(
        run_blocking(move || {
            Accounts::new(&engine.db).mfa_setup(principal.account.id, payload.issuer.as_deref())
        })
        .await,
    )
}

async fn read_code_request(request: Request) -> std::result::Result<CodeRequest, Box<Response>> {
    match read_json_body::<CodeRequest>(request, false).await? {
        Some(payload) => Ok(payload),
        None => Err(Box::new(api_error(
            StatusCode::BAD_REQUEST,
            "remote_arguments",
            "Missing verification code.",
        ))),
    }
}

async fn enable(State(state): State<Transport>, request: Request) -> Response {
    let (engine, principal) = match mfa_identity(&state, request.headers()).await {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let payload = match read_code_request(request).await {
        Ok(payload) => payload,
        Err(response) => return *response,
    };
    mfa_response(
        run_blocking(move || {
            Accounts::new(&engine.db).mfa_enable(principal.account.id, &payload.code)
        })
        .await,
    )
}

async fn disable(State(state): State<Transport>, request: Request) -> Response {
    let (engine, principal) = match mfa_identity(&state, request.headers()).await {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let payload = match read_code_request(request).await {
        Ok(payload) => payload,
        Err(response) => return *response,
    };
    mfa_response(
        run_blocking(move || {
            Accounts::new(&engine.db).mfa_disable(principal.account.id, &payload.code)
        })
        .await,
    )
}

async fn challenge(State(state): State<Transport>, request: Request) -> Response {
    let (engine, principal) = match mfa_identity(&state, request.headers()).await {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let payload = match read_code_request(request).await {
        Ok(payload) => payload,
        Err(response) => return *response,
    };
    mfa_response(
        run_blocking(move || {
            Accounts::new(&engine.db).mfa_verify(principal.account.id, &payload.code)
        })
        .await,
    )
}

async fn regenerate_recovery_codes(State(state): State<Transport>, request: Request) -> Response {
    let (engine, principal) = match mfa_identity(&state, request.headers()).await {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let payload = match read_code_request(request).await {
        Ok(payload) => payload,
        Err(response) => return *response,
    };
    mfa_response(
        run_blocking(move || {
            Accounts::new(&engine.db)
                .mfa_regenerate_recovery_codes(principal.account.id, &payload.code)
        })
        .await,
    )
}

async fn verify_recovery_code(State(state): State<Transport>, request: Request) -> Response {
    let (engine, principal) = match mfa_identity(&state, request.headers()).await {
        Ok(context) => context,
        Err(response) => return *response,
    };
    let payload = match read_code_request(request).await {
        Ok(payload) => payload,
        Err(response) => return *response,
    };
    mfa_response(
        run_blocking(move || {
            Accounts::new(&engine.db).mfa_verify_recovery_code(principal.account.id, &payload.code)
        })
        .await,
    )
}
