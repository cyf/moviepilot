//! Plugin ecosystem capabilities: per-plugin log levels, multi-instance cloning,
//! and online marketplace/statistics integration.

use super::management::{
    delete_package, inspect, manifest, ordinary, package_root, valid_id, Registration, MAX_BYTES,
    MAX_FILES,
};
use crate::{
    service::{id, now},
    AppError, Engine, Result,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::{Read, Write},
    net::{IpAddr, Ipv4Addr, Ipv6Addr},
    path::Path,
    time::Duration,
};
use ts_rs::TS;

const LOG_LEVELS_COLLECTION: &str = "plugin_log_levels";
const INSTANCES_COLLECTION: &str = "plugin_instances";
pub(super) const MARKETPLACE_COLLECTION: &str = "plugin_marketplace";
pub(super) const MARKETPLACE_DOC_ID: &str = "config";
const RATINGS_COLLECTION: &str = "plugin_ratings";

const MAX_MARKETPLACE_REPOS: usize = 16;
pub(super) const MAX_MARKETPLACE_BYTES: usize = 4 * 1024 * 1024;
const MARKETPLACE_TIMEOUT_SECS: u64 = 10;
const MARKETPLACE_CONNECT_TIMEOUT_SECS: u64 = 5;

/// Per-plugin log level persisted in Fjall and enforced when filtering session logs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum PluginLogLevel {
    Debug,
    #[default]
    Info,
    Warning,
    Error,
}

impl PluginLogLevel {
    /// Parse a log level name (`debug`, `info`, `warning`/`warn`, `error`).
    pub fn parse(raw: &str) -> Result<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "debug" => Ok(Self::Debug),
            "info" => Ok(Self::Info),
            "warning" | "warn" => Ok(Self::Warning),
            "error" => Ok(Self::Error),
            _ => Err(AppError::new(
                "validation",
                "Log level must be debug, info, warning, or error.",
            )),
        }
    }

    /// Canonical lowercase representation.
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Debug => "debug",
            Self::Info => "info",
            Self::Warning => "warning",
            Self::Error => "error",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredLogLevel {
    plugin_id: String,
    level: PluginLogLevel,
    updated_at: String,
}

fn detect_log_line_level(line: &str) -> Option<PluginLogLevel> {
    for token in line.split(|c: char| !c.is_ascii_alphanumeric()) {
        match token.to_ascii_uppercase().as_str() {
            "DEBUG" => return Some(PluginLogLevel::Debug),
            "INFO" => return Some(PluginLogLevel::Info),
            "WARNING" | "WARN" => return Some(PluginLogLevel::Warning),
            "ERROR" | "CRITICAL" | "FATAL" => return Some(PluginLogLevel::Error),
            _ => {}
        }
    }
    None
}

/// Filter session diagnostic/log lines according to the configured minimum log level.
/// Continuation lines without an explicit level token inherit the previous entry's visibility.
pub fn filter_plugin_log_lines(lines: &[String], min_level: PluginLogLevel) -> Vec<String> {
    let mut out = Vec::new();
    let mut include_continuation = min_level <= PluginLogLevel::Info;
    for line in lines {
        if let Some(level) = detect_log_line_level(line) {
            include_continuation = level >= min_level;
        }
        if include_continuation {
            out.push(line.clone());
        }
    }
    out
}

/// Options for cloning an installed plugin into a separate instance.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct PluginCloneOptions {
    pub suffix: Option<String>,
    pub instance_id: Option<String>,
    pub name: Option<String>,
    pub copy_config: Option<bool>,
    pub enabled: Option<bool>,
}

/// Metadata describing a cloned plugin instance.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginInstanceInfo {
    pub instance_id: String,
    pub source_plugin_id: String,
    pub suffix: String,
    pub name: String,
    pub enabled: bool,
    pub revision: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredPluginInstance {
    instance_id: String,
    source_plugin_id: String,
    suffix: String,
    name: String,
    created_at: String,
}

fn validate_suffix(raw: &str) -> Result<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 32
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::new(
            "validation",
            "Instance suffix must be 1-32 ASCII alphanumeric, '-' or '_' characters.",
        ));
    }
    Ok(trimmed.to_owned())
}

fn copy_directory_bounded(source: &Path, destination: &Path) -> Result<()> {
    fn walk(
        source_root: &Path,
        current: &Path,
        dest_root: &Path,
        files: &mut usize,
        bytes: &mut u64,
    ) -> Result<()> {
        for item in fs::read_dir(current)? {
            let path = item?.path();
            let relative = path
                .strip_prefix(source_root)
                .map_err(|_| AppError::new("plugin_package", "Invalid plugin file path."))?;
            let target = dest_root.join(relative);
            if ordinary(&path)?.is_dir() {
                fs::create_dir_all(&target)?;
                walk(source_root, &path, dest_root, files, bytes)?;
            } else {
                *files += 1;
                if *files > MAX_FILES {
                    return Err(AppError::new(
                        "plugin_package",
                        "Plugin exceeds file count limit.",
                    ));
                }
                let mut input = fs::File::open(&path)?.take(MAX_BYTES - *bytes + 1);
                let mut output = fs::OpenOptions::new()
                    .create_new(true)
                    .write(true)
                    .open(&target)?;
                let copied = std::io::copy(&mut input, &mut output)?;
                if copied > MAX_BYTES - *bytes {
                    return Err(AppError::new(
                        "plugin_package",
                        "Plugin exceeds size limit.",
                    ));
                }
                *bytes += copied;
                output.flush()?;
                output.sync_all()?;
            }
        }
        Ok(())
    }

    fs::create_dir_all(destination)?;
    walk(source, source, destination, &mut 0, &mut 0)
}

/// Configured marketplace repositories and statistics endpoint.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PluginMarketplaceConfig {
    #[serde(default)]
    pub repos: Vec<String>,
    #[serde(default)]
    pub statistic_url: Option<String>,
    #[serde(default)]
    pub github_proxy: Option<String>,
    #[serde(default)]
    pub(super) allow_loopback: bool,
}

/// Public view of marketplace configuration (excludes internal flags).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PluginMarketplaceSettings {
    pub repos: Vec<String>,
    pub statistic_url: Option<String>,
    #[serde(default)]
    pub github_proxy: Option<String>,
}

/// Online plugin catalog entry enriched with local install/update status.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct OnlinePluginEntry {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub author: String,
    pub icon: String,
    pub labels: Vec<String>,
    pub repo: String,
    #[serde(default)]
    pub repo_url: String,
    #[ts(type = "number")]
    pub download_count: u64,
    pub rating: Option<f64>,
    #[ts(type = "number")]
    pub rating_count: u64,
    pub installed: bool,
    #[serde(default)]
    pub installed_version: Option<String>,
    pub has_update: bool,
    #[serde(default)]
    #[ts(type = "number | null")]
    pub level: Option<i64>,
    #[serde(default)]
    pub v2: bool,
    #[serde(default)]
    pub release: bool,
    #[serde(default)]
    pub history: BTreeMap<String, String>,
    #[serde(default)]
    pub author_url: Option<String>,
    #[serde(default)]
    pub package_url: Option<String>,
}

/// Aggregated install statistics and user ratings for a plugin.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginStatisticEntry {
    pub plugin_id: String,
    pub installs: u64,
    pub rating: Option<f64>,
    pub rating_count: u64,
    pub user_rating: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredPluginRating {
    plugin_id: String,
    rating: u8,
    updated_at: String,
}

/// Result of fetching online plugins across configured repositories.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct OnlinePluginCatalog {
    pub plugins: Vec<OnlinePluginEntry>,
    pub errors: Vec<String>,
}

/// Result of querying plugin statistics and ratings.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginStatisticsReport {
    pub plugins: Vec<PluginStatisticEntry>,
    pub total_installed: usize,
    pub source: String,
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

/// Validate a plugin marketplace or statistics URL against SSRF and unsafe schemes.
pub fn validate_marketplace_url(raw: &str, allow_loopback: bool) -> Result<url::Url> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return Err(AppError::new(
            "validation",
            "Marketplace URL must be between 1 and 2048 characters.",
        ));
    }
    let url = url::Url::parse(trimmed)
        .map_err(|_| AppError::new("validation", "Enter a valid HTTP(S) marketplace URL."))?;
    if !["http", "https"].contains(&url.scheme())
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
    {
        return Err(AppError::new(
            "validation",
            "Marketplace URLs must use HTTP(S) without embedded credentials or fragments.",
        ));
    }
    let host = url
        .host_str()
        .ok_or_else(|| AppError::new("validation", "Marketplace URL must include a host."))?;
    let host_lower = host.trim_end_matches('.').to_ascii_lowercase();
    if host_lower.is_empty()
        || host_lower.ends_with(".local")
        || host_lower.ends_with(".internal")
        || ((host_lower == "localhost" || host_lower.ends_with(".localhost")) && !allow_loopback)
    {
        return Err(AppError::new(
            "validation",
            "Marketplace URL host is not allowed.",
        ));
    }
    let ip_candidate = host_lower.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = ip_candidate.parse::<IpAddr>() {
        let disallowed = match ip {
            IpAddr::V4(v4) => is_disallowed_ipv4(v4, allow_loopback),
            IpAddr::V6(v6) => is_disallowed_ipv6(v6, allow_loopback),
        };
        if disallowed {
            return Err(AppError::new(
                "validation",
                "Marketplace URL cannot target private, link-local, or restricted network addresses.",
            ));
        }
    }
    Ok(url)
}

pub(super) fn marketplace_client(engine: &Engine) -> Result<reqwest::Client> {
    let mut builder = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(MARKETPLACE_CONNECT_TIMEOUT_SECS))
        .timeout(Duration::from_secs(MARKETPLACE_TIMEOUT_SECS));
    let settings = engine.settings()?;
    if let Some(proxy_url) = settings.http_proxy_url.as_deref() {
        let mut proxy = crate::providers::parse_rss_proxy(proxy_url)?;
        if let Some(username) = settings.http_proxy_username.as_deref() {
            let password =
                zeroize::Zeroizing::new(engine.http_proxy_password(proxy_url, username)?);
            proxy = proxy.basic_auth(username, &password);
        }
        builder = builder.proxy(proxy);
    }
    builder
        .build()
        .map_err(|error| AppError::new("plugin_marketplace", format!("HTTP client error: {error}")))
}

async fn fetch_json_bounded(client: &reqwest::Client, url: &url::Url) -> Result<Value> {
    let mut response = client.get(url.clone()).send().await.map_err(|error| {
        if error.is_timeout() {
            AppError::new("plugin_timeout", "Marketplace request timed out.")
        } else {
            AppError::new(
                "plugin_marketplace",
                format!("Marketplace request failed: {error}"),
            )
        }
    })?;
    if !response.status().is_success() {
        return Err(AppError::new(
            "plugin_marketplace",
            format!("Marketplace returned HTTP {}.", response.status().as_u16()),
        ));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_MARKETPLACE_BYTES as u64)
    {
        return Err(AppError::new(
            "plugin_marketplace",
            "Marketplace response exceeded maximum allowed size.",
        ));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| {
        if error.is_timeout() {
            AppError::new("plugin_timeout", "Marketplace response timed out.")
        } else {
            AppError::new(
                "plugin_marketplace",
                format!("Failed reading marketplace response: {error}"),
            )
        }
    })? {
        if bytes.len() + chunk.len() > MAX_MARKETPLACE_BYTES {
            return Err(AppError::new(
                "plugin_marketplace",
                "Marketplace response exceeded maximum allowed size.",
            ));
        }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| {
        AppError::new(
            "plugin_marketplace",
            "Marketplace returned invalid JSON payload.",
        )
    })
}

fn parse_labels(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .collect(),
        Some(Value::String(s)) => s
            .split(',')
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .map(str::to_owned)
            .collect(),
        _ => Vec::new(),
    }
}

fn parse_history(value: Option<&Value>) -> BTreeMap<String, String> {
    let mut history = BTreeMap::new();
    if let Some(map) = value.and_then(Value::as_object) {
        for (ver, desc) in map {
            if let Some(text) = desc.as_str() {
                history.insert(ver.clone(), text.to_owned());
            }
        }
    }
    history
}

pub(super) fn parse_online_entry(
    id: String,
    obj: &serde_json::Map<String, Value>,
    repo_url: &str,
    installed_versions: &BTreeMap<String, String>,
    default_v2: bool,
) -> Option<OnlinePluginEntry> {
    if id.trim().is_empty() {
        return None;
    }
    let name = obj
        .get("plugin_name")
        .or_else(|| obj.get("name"))
        .and_then(Value::as_str)
        .unwrap_or(&id)
        .to_owned();
    let version = obj
        .get("plugin_version")
        .or_else(|| obj.get("version"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let description = obj
        .get("plugin_desc")
        .or_else(|| obj.get("description"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let author = obj
        .get("plugin_author")
        .or_else(|| obj.get("author"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let icon = obj
        .get("plugin_icon")
        .or_else(|| obj.get("icon"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let labels = parse_labels(obj.get("plugin_label").or_else(|| obj.get("labels")));
    let download_count = obj
        .get("download_count")
        .or_else(|| obj.get("installs"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let rating = obj.get("rating").and_then(Value::as_f64);
    let rating_count = obj.get("rating_count").and_then(Value::as_u64).unwrap_or(0);
    let installed_version = installed_versions
        .get(&id)
        .or_else(|| {
            installed_versions
                .iter()
                .find(|(k, _)| k.eq_ignore_ascii_case(&id))
                .map(|(_, v)| v)
        })
        .cloned();
    let installed = installed_version.is_some();
    let has_update = installed_version
        .as_deref()
        .is_some_and(|v| super::marketplace::is_newer_version(v, &version));
    let level = obj.get("level").and_then(Value::as_i64);
    let v2 = obj.get("v2").and_then(Value::as_bool).unwrap_or(default_v2);
    let release = obj.get("release").and_then(Value::as_bool).unwrap_or(false);
    let history = parse_history(obj.get("history"));
    let author_url = obj
        .get("author_url")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    let package_url = obj
        .get("package_url")
        .or_else(|| obj.get("zip_url"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    Some(OnlinePluginEntry {
        id,
        name,
        version,
        description,
        author,
        icon,
        labels,
        repo: repo_url.to_owned(),
        repo_url: repo_url.to_owned(),
        download_count,
        rating,
        rating_count,
        installed,
        installed_version,
        has_update,
        level,
        v2,
        release,
        history,
        author_url,
        package_url,
    })
}

impl Engine {
    pub(super) fn cleanup_plugin_ecosystem_state(&self, plugin_id: &str) -> Result<()> {
        let _ = self.db.delete(LOG_LEVELS_COLLECTION, plugin_id);
        let _ = self.db.delete(INSTANCES_COLLECTION, plugin_id);
        let _ = self.db.delete("plugin_configurations", plugin_id);
        let data_collection = format!("plugin_data:{plugin_id}");
        if let Ok(entries) = self.db.list::<Value>(&data_collection) {
            for entry in entries {
                if let Some(key) = entry.get("key").and_then(Value::as_str) {
                    let _ = self.db.delete(&data_collection, key);
                }
            }
        }
        Ok(())
    }

    // --- Per-plugin log levels ---

    /// Get the persisted log level for an installed plugin (defaults to `info`).
    pub fn plugin_log_level(&self, plugin_id: &str) -> Result<PluginLogLevel> {
        self.plugin_info(plugin_id)?;
        Ok(self
            .db
            .get::<StoredLogLevel>(LOG_LEVELS_COLLECTION, plugin_id)?
            .map(|stored| stored.level)
            .unwrap_or_default())
    }

    /// Persist a per-plugin log level in Fjall.
    pub fn set_plugin_log_level(
        &self,
        plugin_id: &str,
        level: PluginLogLevel,
    ) -> Result<PluginLogLevel> {
        self.plugin_info(plugin_id)?;
        let stored = StoredLogLevel {
            plugin_id: plugin_id.to_owned(),
            level,
            updated_at: now(),
        };
        self.db.put(LOG_LEVELS_COLLECTION, plugin_id, &stored)?;
        Ok(level)
    }

    /// Reset a plugin's log level back to the default (`info`).
    pub fn reset_plugin_log_level(&self, plugin_id: &str) -> Result<PluginLogLevel> {
        self.plugin_info(plugin_id)?;
        self.db.delete(LOG_LEVELS_COLLECTION, plugin_id)?;
        Ok(PluginLogLevel::Info)
    }

    /// Read and filter an active plugin session's diagnostic logs by its configured log level.
    pub async fn plugin_session_logs(&self, plugin_id: &str) -> Result<Vec<String>> {
        let level = self.plugin_log_level(plugin_id)?;
        let session = self.plugin_sessions.lock().await.get(plugin_id).cloned();
        let Some(session) = session else {
            return Ok(Vec::new());
        };
        Ok(session.diagnostics_for_level(level))
    }

    // --- Plugin clone / multi-instance support ---

    /// Clone an installed plugin into a new isolated instance.
    pub async fn clone_plugin(
        &self,
        source_plugin_id: &str,
        options: PluginCloneOptions,
    ) -> Result<PluginInstanceInfo> {
        let _guard = self.plugin_gate.write().await;
        let source_info = self.plugin_info(source_plugin_id)?;
        if let Some(code) = source_info.error_code {
            return Err(AppError::new(
                &code,
                "Source plugin is unavailable and cannot be cloned.",
            ));
        }
        let source_manifest = source_info.manifest.ok_or_else(|| {
            AppError::new("plugin_manifest", "Source plugin manifest is missing.")
        })?;

        let existing_ids: HashSet<String> = self
            .plugin_catalog()?
            .into_iter()
            .map(|info| info.id)
            .collect();

        let (instance_id, suffix) = if let Some(explicit_id) = options.instance_id.as_deref() {
            let trimmed = explicit_id.trim();
            valid_id(trimmed)?;
            let suffix = match options.suffix.as_deref() {
                Some(s) => validate_suffix(s)?,
                None => trimmed
                    .strip_prefix(source_plugin_id)
                    .map(|rest| rest.trim_start_matches(['_', '-']))
                    .filter(|rest| !rest.is_empty())
                    .unwrap_or(trimmed)
                    .to_owned(),
            };
            (trimmed.to_owned(), suffix)
        } else if let Some(raw_suffix) = options.suffix.as_deref() {
            let suffix = validate_suffix(raw_suffix)?;
            let candidate = format!("{source_plugin_id}_{suffix}");
            valid_id(&candidate)?;
            (candidate, suffix)
        } else {
            let mut idx = 2usize;
            loop {
                let suffix = idx.to_string();
                let candidate = format!("{source_plugin_id}_{suffix}");
                if candidate.len() > 64 {
                    return Err(AppError::new(
                        "validation",
                        "Generated instance ID exceeds 64 characters; provide a shorter suffix.",
                    ));
                }
                if !existing_ids.contains(&candidate) {
                    break (candidate, suffix);
                }
                idx += 1;
            }
        };

        if existing_ids.contains(&instance_id) {
            return Err(AppError::new(
                "plugin_changed",
                "Target plugin instance ID already exists.",
            ));
        }

        let source_dir = if let Some(token) = self
            .db
            .get::<Registration>("plugin_registrations", source_plugin_id)?
            .and_then(|reg| reg.package)
        {
            package_root(self, &token)?.join(source_plugin_id)
        } else {
            self.root.join("plugins").join(source_plugin_id)
        };

        let display_name = options
            .name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .unwrap_or_else(|| format!("{} ({})", source_manifest.name, suffix));
        if display_name.len() > 200 {
            return Err(AppError::new(
                "validation",
                "Instance display name must be at most 200 characters.",
            ));
        }

        let new_token = id();
        let container = package_root(self, &new_token)?;
        let dest_dir = container.join(&instance_id);
        let outcome = (|| -> Result<PluginInstanceInfo> {
            fs::create_dir(&container)?;
            copy_directory_bounded(&source_dir, &dest_dir)?;

            let manifest_path = dest_dir.join("manifest.json");
            let mut raw_manifest: Value = serde_json::from_slice(&fs::read(&manifest_path)?)?;
            let obj = raw_manifest
                .as_object_mut()
                .ok_or_else(|| AppError::new("plugin_manifest", "Invalid plugin manifest."))?;
            obj.insert("id".into(), Value::String(instance_id.clone()));
            obj.insert("name".into(), Value::String(display_name.clone()));
            fs::write(&manifest_path, serde_json::to_vec_pretty(&raw_manifest)?)?;

            let cloned_manifest = manifest(&dest_dir)?;
            let package = inspect(&dest_dir)?;
            let enabled = options.enabled.unwrap_or(source_info.enabled);
            let revision = id();
            let registration = Registration {
                id: instance_id.clone(),
                revision: revision.clone(),
                package: Some(new_token.clone()),
                sha256: package.digest,
                enabled,
                removed: false,
            };
            self.db.commit_plugin_registration(
                &instance_id,
                &registration,
                &revision,
                if enabled {
                    Some(&cloned_manifest)
                } else {
                    None
                },
            )?;

            let created_at = now();
            let record = StoredPluginInstance {
                instance_id: instance_id.clone(),
                source_plugin_id: source_plugin_id.to_owned(),
                suffix: suffix.clone(),
                name: display_name.clone(),
                created_at: created_at.clone(),
            };
            self.db.put(INSTANCES_COLLECTION, &instance_id, &record)?;

            if options.copy_config.unwrap_or(false) {
                let mut saved = self.saved_plugin_configuration(source_plugin_id)?;
                if !saved.values.is_empty() {
                    saved.revision = id();
                    saved.credential = None;
                    saved.secret_keys.clear();
                    self.db.put("plugin_configurations", &instance_id, &saved)?;
                }
            }

            self.emit("plugins", "Plugin instance cloned");
            Ok(PluginInstanceInfo {
                instance_id: instance_id.clone(),
                source_plugin_id: source_plugin_id.to_owned(),
                suffix,
                name: display_name,
                enabled,
                revision,
                created_at,
            })
        })();

        if outcome.is_err() {
            let _ = delete_package(self, &new_token);
        }
        outcome
    }

    /// List cloned plugin instances, optionally filtered by `source_plugin_id`.
    pub fn plugin_instances(
        &self,
        source_plugin_id: Option<&str>,
    ) -> Result<Vec<PluginInstanceInfo>> {
        let mut records = self.db.list::<StoredPluginInstance>(INSTANCES_COLLECTION)?;
        records.sort_by(|a, b| a.instance_id.cmp(&b.instance_id));
        let mut out = Vec::new();
        for record in records {
            if let Some(filter) = source_plugin_id {
                if record.source_plugin_id != filter {
                    continue;
                }
            }
            if let Ok(info) = self.plugin_info(&record.instance_id) {
                out.push(PluginInstanceInfo {
                    instance_id: record.instance_id,
                    source_plugin_id: record.source_plugin_id,
                    suffix: record.suffix,
                    name: record.name,
                    enabled: info.enabled,
                    revision: info.revision,
                    created_at: record.created_at,
                });
            }
        }
        Ok(out)
    }

    /// Delete a cloned plugin instance and its isolated config/data storage.
    pub async fn delete_plugin_instance(&self, instance_id: &str) -> Result<()> {
        let record = self
            .db
            .get::<StoredPluginInstance>(INSTANCES_COLLECTION, instance_id)?
            .ok_or_else(|| AppError::new("not_found", "Cloned plugin instance was not found."))?;
        let info = self.plugin_info(&record.instance_id)?;
        self.uninstall_plugin(&record.instance_id, &info.revision)
            .await?;
        self.cleanup_plugin_ecosystem_state(&record.instance_id)?;
        let data_dir = self.root.join("plugin-data").join(&record.instance_id);
        if data_dir.exists() {
            let _ = fs::remove_dir_all(data_dir);
        }
        Ok(())
    }

    // --- Marketplace / Statistics / Ratings ---

    /// Read the current marketplace settings.
    pub fn plugin_marketplace_settings(&self) -> Result<PluginMarketplaceSettings> {
        let config = self
            .db
            .get::<PluginMarketplaceConfig>(MARKETPLACE_COLLECTION, MARKETPLACE_DOC_ID)?
            .unwrap_or_default();
        Ok(PluginMarketplaceSettings {
            repos: config.repos,
            statistic_url: config.statistic_url,
            github_proxy: config.github_proxy,
        })
    }

    /// Save marketplace repository and statistics URLs after strict SSRF validation.
    pub fn save_plugin_marketplace_settings(
        &self,
        repos: Vec<String>,
        statistic_url: Option<String>,
    ) -> Result<PluginMarketplaceSettings> {
        self.save_marketplace_config_inner(repos, statistic_url, None, false)
    }

    /// Save marketplace settings including an optional GitHub proxy prefix.
    pub fn save_plugin_marketplace_settings_with_proxy(
        &self,
        repos: Vec<String>,
        statistic_url: Option<String>,
        github_proxy: Option<String>,
    ) -> Result<PluginMarketplaceSettings> {
        self.save_marketplace_config_inner(repos, statistic_url, github_proxy, false)
    }

    /// Configure marketplace repositories and statistics URL, optionally allowing loopback
    /// addresses for local test servers. Not exposed over HTTP.
    pub fn configure_plugin_marketplace_urls(
        &self,
        repos: Vec<String>,
        statistic_url: Option<String>,
        allow_loopback: bool,
    ) -> Result<PluginMarketplaceSettings> {
        self.save_marketplace_config_inner(repos, statistic_url, None, allow_loopback)
    }

    fn save_marketplace_config_inner(
        &self,
        repos: Vec<String>,
        statistic_url: Option<String>,
        github_proxy: Option<String>,
        allow_loopback: bool,
    ) -> Result<PluginMarketplaceSettings> {
        if repos.len() > MAX_MARKETPLACE_REPOS {
            return Err(AppError::new(
                "validation",
                "At most 16 marketplace repositories can be configured.",
            ));
        }
        let mut normalized_repos = Vec::new();
        let mut seen = HashSet::new();
        for raw in repos {
            let url = validate_marketplace_url(&raw, allow_loopback)?;
            let normalized = url.to_string();
            if seen.insert(normalized.clone()) {
                normalized_repos.push(normalized);
            }
        }
        let normalized_stat = match statistic_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            Some(raw) => Some(validate_marketplace_url(raw, allow_loopback)?.to_string()),
            None => None,
        };
        let normalized_proxy = match github_proxy
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            Some(raw) => Some(validate_marketplace_url(raw, allow_loopback)?.to_string()),
            None => None,
        };
        let stored = PluginMarketplaceConfig {
            repos: normalized_repos.clone(),
            statistic_url: normalized_stat.clone(),
            github_proxy: normalized_proxy.clone(),
            allow_loopback,
        };
        self.db
            .put(MARKETPLACE_COLLECTION, MARKETPLACE_DOC_ID, &stored)?;
        Ok(PluginMarketplaceSettings {
            repos: normalized_repos,
            statistic_url: normalized_stat,
            github_proxy: normalized_proxy,
        })
    }

    /// Fetch online plugins from configured marketplace repositories (or an explicit `repo_override`).
    pub async fn fetch_online_plugins(
        &self,
        repo_override: Option<&str>,
        search: Option<&str>,
    ) -> Result<OnlinePluginCatalog> {
        let config = self
            .db
            .get::<PluginMarketplaceConfig>(MARKETPLACE_COLLECTION, MARKETPLACE_DOC_ID)?
            .unwrap_or_default();
        let (github_token, github_proxy) = self.github_credentials(&config);
        let targets: Vec<super::marketplace::RepoSource> =
            if let Some(raw) = repo_override.map(str::trim).filter(|s| !s.is_empty()) {
                let parsed = validate_marketplace_url(raw, false)?;
                vec![super::marketplace::classify_repo_url(&parsed)]
            } else {
                let mut list = Vec::new();
                for raw in &config.repos {
                    let parsed = validate_marketplace_url(raw, config.allow_loopback)?;
                    list.push(super::marketplace::classify_repo_url(&parsed));
                }
                list
            };

        let installed_versions: BTreeMap<String, String> = self
            .plugin_catalog()?
            .into_iter()
            .filter_map(|info| info.manifest.map(|manifest| (info.id, manifest.version)))
            .collect();
        let local_ratings: BTreeMap<String, u8> = self
            .db
            .list::<StoredPluginRating>(RATINGS_COLLECTION)?
            .into_iter()
            .map(|r| (r.plugin_id, r.rating))
            .collect();

        let client = marketplace_client(self)?;
        let mut plugins = Vec::new();
        let mut errors = Vec::new();
        let mut seen_ids = HashSet::new();

        for source in targets {
            let label = source.label();
            match super::marketplace::fetch_repo_catalog(
                &client,
                &source,
                &installed_versions,
                github_token.as_deref(),
                github_proxy.as_deref(),
            )
            .await
            {
                Ok(entries) => {
                    for mut entry in entries {
                        if entry.rating.is_none() {
                            if let Some(user_rating) = local_ratings.get(&entry.id) {
                                entry.rating = Some(f64::from(*user_rating));
                                entry.rating_count = entry.rating_count.max(1);
                            }
                        }
                        if seen_ids.insert(entry.id.clone()) {
                            plugins.push(entry);
                        }
                    }
                }
                Err(error) => {
                    errors.push(format!("{label}: {}", error.message));
                }
            }
        }

        if let Some(query) = search.map(str::trim).filter(|s| !s.is_empty()) {
            let needle = query.to_ascii_lowercase();
            plugins.retain(|entry| {
                entry.id.to_ascii_lowercase().contains(&needle)
                    || entry.name.to_ascii_lowercase().contains(&needle)
                    || entry.description.to_ascii_lowercase().contains(&needle)
                    || entry.author.to_ascii_lowercase().contains(&needle)
            });
        }

        Ok(OnlinePluginCatalog { plugins, errors })
    }

    /// Submit or update a local user rating (1..=5) for a plugin.
    pub fn rate_plugin(&self, plugin_id: &str, rating: u8) -> Result<PluginStatisticEntry> {
        let trimmed = plugin_id.trim();
        valid_id(trimmed)?;
        if !(1..=5).contains(&rating) {
            return Err(AppError::new(
                "validation",
                "Plugin rating must be an integer between 1 and 5.",
            ));
        }
        let stored = StoredPluginRating {
            plugin_id: trimmed.to_owned(),
            rating,
            updated_at: now(),
        };
        self.db.put(RATINGS_COLLECTION, trimmed, &stored)?;
        let installs = u64::from(self.plugin_info(trimmed).is_ok());
        Ok(PluginStatisticEntry {
            plugin_id: trimmed.to_owned(),
            installs,
            rating: Some(f64::from(rating)),
            rating_count: 1,
            user_rating: Some(rating),
        })
    }

    /// Fetch plugin install statistics and ratings, merging configured remote data with local state.
    pub async fn plugin_statistics(
        &self,
        plugin_filter: Option<&str>,
    ) -> Result<PluginStatisticsReport> {
        let config = self
            .db
            .get::<PluginMarketplaceConfig>(MARKETPLACE_COLLECTION, MARKETPLACE_DOC_ID)?
            .unwrap_or_default();
        let catalog = self.plugin_catalog()?;
        let total_installed = catalog.len();
        let local_ratings: BTreeMap<String, u8> = self
            .db
            .list::<StoredPluginRating>(RATINGS_COLLECTION)?
            .into_iter()
            .map(|r| (r.plugin_id, r.rating))
            .collect();

        let mut stats: BTreeMap<String, PluginStatisticEntry> = BTreeMap::new();
        for info in &catalog {
            let user_rating = local_ratings.get(&info.id).copied();
            stats.insert(
                info.id.clone(),
                PluginStatisticEntry {
                    plugin_id: info.id.clone(),
                    installs: 1,
                    rating: user_rating.map(f64::from),
                    rating_count: u64::from(user_rating.is_some()),
                    user_rating,
                },
            );
        }
        for (plugin_id, rating) in &local_ratings {
            stats
                .entry(plugin_id.clone())
                .or_insert_with(|| PluginStatisticEntry {
                    plugin_id: plugin_id.clone(),
                    installs: 0,
                    rating: Some(f64::from(*rating)),
                    rating_count: 1,
                    user_rating: Some(*rating),
                });
        }

        let mut source = "local".to_owned();
        if let Some(raw_stat_url) = config.statistic_url.as_deref() {
            let url = validate_marketplace_url(raw_stat_url, config.allow_loopback)?;
            let client = marketplace_client(self)?;
            let payload = fetch_json_bounded(&client, &url).await?;
            source = "remote".to_owned();
            if let Some(map) = payload.as_object() {
                for (plugin_id, val) in map {
                    let installs = val
                        .as_u64()
                        .or_else(|| val.get("installs").and_then(Value::as_u64))
                        .or_else(|| val.get("download_count").and_then(Value::as_u64))
                        .unwrap_or(0);
                    let remote_rating = val.get("rating").and_then(Value::as_f64);
                    let remote_count = val.get("rating_count").and_then(Value::as_u64).unwrap_or(0);
                    let user_rating = local_ratings.get(plugin_id).copied();
                    let entry =
                        stats
                            .entry(plugin_id.clone())
                            .or_insert_with(|| PluginStatisticEntry {
                                plugin_id: plugin_id.clone(),
                                installs: 0,
                                rating: None,
                                rating_count: 0,
                                user_rating,
                            });
                    entry.installs = entry.installs.max(installs);
                    if let Some(r) = remote_rating {
                        entry.rating = Some(r);
                    }
                    entry.rating_count = entry.rating_count.max(remote_count);
                }
            } else if let Some(arr) = payload.as_array() {
                for item in arr {
                    let Some(obj) = item.as_object() else {
                        continue;
                    };
                    let Some(plugin_id) = obj
                        .get("plugin_id")
                        .or_else(|| obj.get("id"))
                        .and_then(Value::as_str)
                    else {
                        continue;
                    };
                    let installs = obj
                        .get("installs")
                        .or_else(|| obj.get("download_count"))
                        .and_then(Value::as_u64)
                        .unwrap_or(0);
                    let remote_rating = obj.get("rating").and_then(Value::as_f64);
                    let remote_count = obj.get("rating_count").and_then(Value::as_u64).unwrap_or(0);
                    let user_rating = local_ratings.get(plugin_id).copied();
                    let entry =
                        stats
                            .entry(plugin_id.to_owned())
                            .or_insert_with(|| PluginStatisticEntry {
                                plugin_id: plugin_id.to_owned(),
                                installs: 0,
                                rating: None,
                                rating_count: 0,
                                user_rating,
                            });
                    entry.installs = entry.installs.max(installs);
                    if let Some(r) = remote_rating {
                        entry.rating = Some(r);
                    }
                    entry.rating_count = entry.rating_count.max(remote_count);
                }
            }
        }

        let mut plugins: Vec<PluginStatisticEntry> = stats.into_values().collect();
        if let Some(filter) = plugin_filter.map(str::trim).filter(|s| !s.is_empty()) {
            plugins.retain(|entry| entry.plugin_id == filter);
        }

        Ok(PluginStatisticsReport {
            plugins,
            total_installed,
            source,
        })
    }
}
