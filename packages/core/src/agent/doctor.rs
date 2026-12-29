use crate::{
    downloads::connections::downloader_type_name, models::Job, tools::ServiceToolCallState,
    AppError, Engine, Result,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum DoctorSeverity {
    Ok,
    Warn,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
pub enum DoctorHealth {
    Healthy,
    Degraded,
    Unhealthy,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct DoctorFinding {
    pub component: String,
    pub severity: DoctorSeverity,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct DoctorReport {
    pub status: DoctorHealth,
    pub checked_at: String,
    pub findings: Vec<DoctorFinding>,
    #[ts(type = "unknown")]
    pub summary: Value,
}

fn sanitize_origin(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    match url::Url::parse(trimmed) {
        Ok(parsed) => {
            let origin = parsed.origin().ascii_serialization();
            if origin == "null" {
                parsed
                    .host_str()
                    .map(|host| format!("{}://{host}", parsed.scheme()))
                    .unwrap_or_else(|| "[redacted-url]".to_string())
            } else {
                origin
            }
        }
        Err(_) => "[redacted-url]".to_string(),
    }
}

pub(crate) fn redact_secrets(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let mut rest = input;

    // Strip embedded credentials in URLs (scheme://user:pass@host)
    while let Some(scheme_pos) = rest.find("://") {
        let after_scheme = &rest[scheme_pos + 3..];
        let segment_end = after_scheme
            .find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | ',' | ')'))
            .unwrap_or(after_scheme.len());
        let segment = &after_scheme[..segment_end];
        if let Some(at_pos) = segment.find('@') {
            output.push_str(&rest[..scheme_pos + 3]);
            output.push_str("[redacted]@");
            output.push_str(&segment[at_pos + 1..]);
            rest = &after_scheme[segment_end..];
            continue;
        }
        output.push_str(&rest[..scheme_pos + 3]);
        rest = after_scheme;
    }
    output.push_str(rest);

    // Redact common key=value or Bearer secret patterns
    let mut redacted = output;
    for marker in [
        "password=",
        "passwd=",
        "secret=",
        "token=",
        "apikey=",
        "api_key=",
        "cookie=",
        "passkey=",
        "authorization=",
        "bearer ",
    ] {
        redacted = redact_marker(&redacted, marker);
    }
    redacted
}

fn redact_marker(input: &str, marker: &str) -> String {
    let lower = input.to_lowercase();
    let mut result = String::with_capacity(input.len());
    let mut cursor = 0usize;
    while let Some(rel) = lower[cursor..].find(marker) {
        let start = cursor + rel;
        let value_start = start + marker.len();
        result.push_str(&input[cursor..value_start]);
        let tail = &input[value_start..];
        let value_end = tail
            .find(|c: char| c.is_whitespace() || matches!(c, '&' | ';' | '"' | '\'' | ',' | ')'))
            .unwrap_or(tail.len());
        result.push_str("[REDACTED]");
        cursor = value_start + value_end;
    }
    result.push_str(&input[cursor..]);
    result
}

impl Engine {
    /// Inspect engine health across profile, integrations, and recent failures without exposing secrets.
    pub fn agent_doctor(&self) -> Result<DoctorReport> {
        let mut findings = Vec::new();

        // 1. Profile & database readiness
        let root_exists = self.root.exists();
        let settings = self.settings();
        let db_ready = settings.is_ok();
        if root_exists && db_ready {
            findings.push(DoctorFinding {
                component: "profile".into(),
                severity: DoctorSeverity::Ok,
                message: "Profile directory and database are accessible.".into(),
            });
        } else {
            findings.push(DoctorFinding {
                component: "profile".into(),
                severity: DoctorSeverity::Error,
                message: "Profile directory or database is not ready.".into(),
            });
        }

        // 2. Model providers
        let providers = self.model_providers().unwrap_or_default();
        let ready_models = providers
            .iter()
            .filter(|p| p.config.enabled && (!p.config.credential_required || p.credential_saved))
            .count();
        if ready_models > 0 {
            findings.push(DoctorFinding {
                component: "models".into(),
                severity: DoctorSeverity::Ok,
                message: format!("{ready_models} enabled model provider(s) ready."),
            });
        } else {
            findings.push(DoctorFinding {
                component: "models".into(),
                severity: DoctorSeverity::Warn,
                message: "No enabled model provider with saved credentials is configured.".into(),
            });
        }

        // 3. Downloaders
        let mut downloader_entries = Vec::new();
        if let Ok(conns) = self.downloader_connections() {
            for entry in conns.instances {
                downloader_entries.push(json!({
                    "id": entry.config.id,
                    "name": entry.config.name,
                    "kind": downloader_type_name(entry.config.kind),
                    "enabled": entry.config.enabled,
                    "origin": sanitize_origin(&entry.config.url),
                    "credential_saved": entry.credential_saved,
                }));
            }
        }
        if let Ok(ref s) = settings {
            if !s.downloader_url().trim().is_empty() {
                downloader_entries.push(json!({
                    "id": "legacy",
                    "name": "Legacy Downloader",
                    "kind": downloader_type_name(s.downloader_kind),
                    "enabled": true,
                    "origin": sanitize_origin(s.downloader_url()),
                    "credential_saved": Value::Null,
                }));
            }
        }
        let enabled_downloaders = downloader_entries
            .iter()
            .filter(|d| d["enabled"] == true)
            .count();
        findings.push(DoctorFinding {
            component: "downloaders".into(),
            severity: if enabled_downloaders > 0 {
                DoctorSeverity::Ok
            } else {
                DoctorSeverity::Warn
            },
            message: format!(
                "{} downloader(s) configured, {enabled_downloaders} enabled.",
                downloader_entries.len()
            ),
        });

        // 4. Sites
        let sites = self.sites().unwrap_or_default();
        let enabled_sites = sites.iter().filter(|s| s.config.enabled).count();
        let site_summaries: Vec<Value> = sites
            .iter()
            .map(|s| {
                json!({
                    "id": s.config.id,
                    "name": s.config.name,
                    "enabled": s.config.enabled,
                    "origin": sanitize_origin(&s.config.url),
                    "credential_saved": s.credential_saved,
                    "last_error": s.last_error.as_deref().map(redact_secrets),
                })
            })
            .collect();
        let site_errors = sites
            .iter()
            .filter(|s| s.config.enabled && s.last_error.is_some())
            .count();
        findings.push(DoctorFinding {
            component: "sites".into(),
            severity: if site_errors > 0 {
                DoctorSeverity::Warn
            } else {
                DoctorSeverity::Ok
            },
            message: format!(
                "{} site(s) configured ({enabled_sites} enabled, {site_errors} with recent errors).",
                sites.len()
            ),
        });

        // 5. Storage connections
        let storages = self.storage_connections().unwrap_or_default();
        let enabled_storages = storages.iter().filter(|s| s.config.enabled).count();
        let storage_summaries: Vec<Value> = storages
            .iter()
            .map(|s| {
                json!({
                    "id": s.config.id,
                    "name": s.config.name,
                    "kind": s.config.kind,
                    "enabled": s.config.enabled,
                    "origin": sanitize_origin(&s.config.url),
                    "credential_saved": s.credential_saved,
                })
            })
            .collect();
        findings.push(DoctorFinding {
            component: "storage".into(),
            severity: DoctorSeverity::Ok,
            message: format!(
                "{} storage connection(s) configured ({enabled_storages} enabled).",
                storages.len()
            ),
        });

        // 6. Media servers
        let mut server_summaries = Vec::new();
        if let Ok(servers) = self.media_server_connections() {
            for s in servers {
                server_summaries.push(json!({
                    "id": s.config.id,
                    "name": s.config.name,
                    "kind": s.config.kind,
                    "enabled": s.config.enabled,
                    "origin": sanitize_origin(&s.config.url),
                    "credential_saved": s.credential_saved,
                }));
            }
        }
        if let Ok(ref s) = settings {
            if !s.media_server_url.trim().is_empty() {
                server_summaries.push(json!({
                    "id": "legacy",
                    "name": "Legacy Media Server",
                    "kind": s.media_server_kind,
                    "enabled": true,
                    "origin": sanitize_origin(&s.media_server_url),
                    "credential_saved": Value::Null,
                }));
            }
        }
        let enabled_servers = server_summaries
            .iter()
            .filter(|s| s["enabled"] == true)
            .count();
        findings.push(DoctorFinding {
            component: "media_servers".into(),
            severity: DoctorSeverity::Ok,
            message: format!(
                "{} media server(s) configured ({enabled_servers} enabled).",
                server_summaries.len()
            ),
        });

        // 7. Recent failed jobs & diagnostics
        let mut jobs = self.db.list::<Job>("jobs").unwrap_or_default();
        jobs.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        let failed_jobs: Vec<Value> = jobs
            .iter()
            .filter(|j| j.state == "failed")
            .take(10)
            .map(|j| {
                json!({
                    "id": j.id,
                    "kind": j.kind,
                    "state": j.state,
                    "detail": redact_secrets(&j.detail),
                    "created_at": j.created_at,
                })
            })
            .collect();

        let failed_schedulers: Vec<Value> = self
            .diagnostics_service_status()
            .map(|status| {
                status
                    .scheduler_jobs
                    .into_iter()
                    .filter(|job| job.status == "failed")
                    .map(|job| {
                        json!({
                            "id": job.id,
                            "name": job.name,
                            "detail": job.detail.as_deref().map(redact_secrets),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        let failed_tool_calls: Vec<Value> = self
            .service_tool_history()
            .unwrap_or_default()
            .into_iter()
            .filter(|call| call.state == ServiceToolCallState::Failed)
            .take(5)
            .map(|call| {
                json!({
                    "id": call.id,
                    "tool": call.tool,
                    "error_code": call.error_code,
                    "started_at": call.started_at,
                })
            })
            .collect();

        if !failed_jobs.is_empty() || !failed_schedulers.is_empty() {
            findings.push(DoctorFinding {
                component: "diagnostics".into(),
                severity: DoctorSeverity::Warn,
                message: format!(
                    "{} recent failed job(s), {} failed scheduled task(s).",
                    failed_jobs.len(),
                    failed_schedulers.len()
                ),
            });
        } else {
            findings.push(DoctorFinding {
                component: "diagnostics".into(),
                severity: DoctorSeverity::Ok,
                message: "No recent failed jobs or scheduled tasks.".into(),
            });
        }

        let status = if findings.iter().any(|f| f.severity == DoctorSeverity::Error) {
            DoctorHealth::Unhealthy
        } else if findings.iter().any(|f| f.severity == DoctorSeverity::Warn) {
            DoctorHealth::Degraded
        } else {
            DoctorHealth::Healthy
        };

        Ok(DoctorReport {
            status,
            checked_at: chrono::Utc::now().to_rfc3339(),
            findings,
            summary: json!({
                "profile_ready": root_exists && db_ready,
                "ready_models": ready_models,
                "downloaders": downloader_entries,
                "sites": site_summaries,
                "storage": storage_summaries,
                "media_servers": server_summaries,
                "failed_jobs": failed_jobs,
                "failed_schedulers": failed_schedulers,
                "failed_tool_calls": failed_tool_calls,
            }),
        })
    }

    pub(crate) fn tool_doctor(&self, args: &Value) -> Result<Value> {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct Empty {}
        let _: Empty = serde_json::from_value(args.clone())
            .map_err(|_| AppError::new("tool_arguments", "doctor takes no arguments."))?;
        Ok(serde_json::to_value(self.agent_doctor()?)?)
    }
}
