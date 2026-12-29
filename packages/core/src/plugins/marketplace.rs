//! Plugin marketplace repository resolution, bounded package download,
//! Python compatibility manifest synthesis, and one-click installation.

use super::{
    ecosystem::{
        marketplace_client, parse_online_entry, validate_marketplace_url, OnlinePluginEntry,
        PluginMarketplaceConfig, MARKETPLACE_COLLECTION, MARKETPLACE_DOC_ID, MAX_MARKETPLACE_BYTES,
    },
    management::{component, valid_id, MAX_BYTES, MAX_FILES},
    session::SESSION_PROTOCOL_VERSION,
};
use crate::{
    models::{
        PluginContributions, PluginFilesystemPermission, PluginInfo, PluginLimits, PluginManifest,
        PluginMetadata, PluginPermissions, PluginRuntime, PluginRuntimeKind,
    },
    AppError, Engine, Result,
};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::{Cursor, Read, Write},
    path::Path,
    sync::OnceLock,
};
use tempfile::tempdir;
use ts_rs::TS;
use zip::ZipArchive;

const MAX_PACKAGE_ARCHIVE_BYTES: usize = 32 * 1024 * 1024;
const MAX_REQUIREMENTS_BYTES: usize = 64 * 1024;
const DEFAULT_MARKETPLACE_REPOS: &[&str] = &["https://github.com/jxxghp/MoviePilot-Plugins"];

/// Built-in default marketplace repository URLs used when no user repositories
/// have been configured yet.
pub fn default_marketplace_repos() -> Vec<String> {
    DEFAULT_MARKETPLACE_REPOS
        .iter()
        .map(|repo| (*repo).to_owned())
        .collect()
}

/// Options for one-click installation of a plugin from a marketplace repository.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MarketplaceInstallOptions {
    pub repo_url: Option<String>,
    pub force: Option<bool>,
    pub version: Option<String>,
}

/// Result of installing or upgrading a plugin from a marketplace repository.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct MarketplaceInstallResult {
    pub plugin: PluginInfo,
    pub repo_url: String,
    pub synthesized_manifest: bool,
    pub requirements: Vec<String>,
    pub upgraded: bool,
}

#[derive(Debug, Clone)]
pub(super) enum RepoSource {
    /// Direct JSON index URL (e.g. `https://example.com/package.json`).
    DirectJson(url::Url),
    /// GitHub repository (`owner`, `repo`, optional explicit `branch`).
    GitHub {
        owner: String,
        repo: String,
        branch: Option<String>,
        canonical_url: String,
    },
    /// Generic HTTP(S) repository base URL serving `package.v2.json` / `package.json`
    /// and plugin archives.
    BaseUrl(url::Url),
}

impl RepoSource {
    pub(super) fn label(&self) -> String {
        match self {
            Self::DirectJson(url) | Self::BaseUrl(url) => url.to_string(),
            Self::GitHub { canonical_url, .. } => canonical_url.clone(),
        }
    }
}

pub(super) fn classify_repo_url(url: &url::Url) -> RepoSource {
    let path_lower = url.path().to_ascii_lowercase();
    if path_lower.ends_with(".json") {
        return RepoSource::DirectJson(url.clone());
    }
    if let Some(host) = url.host_str().map(str::to_ascii_lowercase) {
        if host == "github.com" || host == "www.github.com" {
            let segments: Vec<&str> = url
                .path_segments()
                .map(|s| s.filter(|part| !part.is_empty()).collect())
                .unwrap_or_default();
            if segments.len() >= 2 {
                let owner = segments[0].to_owned();
                let repo = segments[1].trim_end_matches(".git").to_owned();
                let branch = if segments.len() >= 4 && segments[2] == "tree" {
                    Some(segments[3..].join("/"))
                } else {
                    None
                };
                if !owner.is_empty() && !repo.is_empty() {
                    let canonical_url = match &branch {
                        Some(b) => format!("https://github.com/{owner}/{repo}/tree/{b}"),
                        None => format!("https://github.com/{owner}/{repo}"),
                    };
                    return RepoSource::GitHub {
                        owner,
                        repo,
                        branch,
                        canonical_url,
                    };
                }
            }
        }
    }
    RepoSource::BaseUrl(url.clone())
}

fn is_github_host(host: &str) -> bool {
    let lower = host.to_ascii_lowercase();
    lower == "github.com"
        || lower == "www.github.com"
        || lower == "raw.githubusercontent.com"
        || lower == "api.github.com"
        || lower == "codeload.github.com"
}

fn apply_github_proxy(raw_url: &str, github_proxy: Option<&str>) -> Result<url::Url> {
    if let Some(proxy) = github_proxy.map(str::trim).filter(|s| !s.is_empty()) {
        let proxy_base = proxy.trim_end_matches('/');
        let proxied = format!("{proxy_base}/{raw_url}");
        url::Url::parse(&proxied)
            .map_err(|_| AppError::new("validation", "Invalid GitHub proxy URL."))
    } else {
        url::Url::parse(raw_url)
            .map_err(|_| AppError::new("plugin_marketplace", "Invalid GitHub URL."))
    }
}

async fn send_get_bounded(
    client: &reqwest::Client,
    url: &url::Url,
    github_token: Option<&str>,
    github_proxy: Option<&str>,
    max_bytes: usize,
) -> Result<(reqwest::StatusCode, Vec<u8>)> {
    let mut request = client
        .get(url.clone())
        .header(reqwest::header::USER_AGENT, "MoviePilot-Desktop");
    let attach_token = url.host_str().is_some_and(|host| {
        is_github_host(host)
            || github_proxy
                .and_then(|p| url::Url::parse(p).ok())
                .and_then(|p| p.host_str().map(str::to_owned))
                .is_some_and(|proxy_host| proxy_host.eq_ignore_ascii_case(host))
    });
    if attach_token {
        if let Some(token) = github_token.map(str::trim).filter(|s| !s.is_empty()) {
            request = request.bearer_auth(token);
        }
    }

    let mut response = request.send().await.map_err(|error| {
        if error.is_timeout() {
            AppError::new("plugin_timeout", "Marketplace request timed out.")
        } else {
            AppError::new(
                "plugin_marketplace",
                format!("Marketplace request failed: {error}"),
            )
        }
    })?;
    let status = response.status();
    if !status.is_success() {
        return Ok((status, Vec::new()));
    }
    if response
        .content_length()
        .is_some_and(|len| len > max_bytes as u64)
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
        if bytes.len() + chunk.len() > max_bytes {
            return Err(AppError::new(
                "plugin_marketplace",
                "Marketplace response exceeded maximum allowed size.",
            ));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok((status, bytes))
}

async fn fetch_json_with_auth(
    client: &reqwest::Client,
    url: &url::Url,
    github_token: Option<&str>,
    github_proxy: Option<&str>,
) -> Result<(reqwest::StatusCode, Option<Value>)> {
    let (status, bytes) = send_get_bounded(
        client,
        url,
        github_token,
        github_proxy,
        MAX_MARKETPLACE_BYTES,
    )
    .await?;
    if !status.is_success() {
        return Ok((status, None));
    }
    let value: Value = serde_json::from_slice(&bytes).map_err(|_| {
        AppError::new(
            "plugin_marketplace",
            "Marketplace returned invalid JSON payload.",
        )
    })?;
    Ok((status, Some(value)))
}

pub(super) async fn fetch_repo_catalog(
    client: &reqwest::Client,
    source: &RepoSource,
    installed_versions: &BTreeMap<String, String>,
    github_token: Option<&str>,
    github_proxy: Option<&str>,
) -> Result<Vec<OnlinePluginEntry>> {
    let label = source.label();
    let (payload, is_v2) = match source {
        RepoSource::DirectJson(url) => {
            let (status, body) =
                fetch_json_with_auth(client, url, github_token, github_proxy).await?;
            let value = body.ok_or_else(|| {
                AppError::new(
                    "plugin_marketplace",
                    format!("Marketplace returned HTTP {}.", status.as_u16()),
                )
            })?;
            let is_v2 = url.path().to_ascii_lowercase().ends_with("package.v2.json");
            (value, is_v2)
        }
        RepoSource::GitHub {
            owner,
            repo,
            branch,
            ..
        } => {
            let branches: Vec<&str> = match branch.as_deref() {
                Some(b) => vec![b],
                None => vec!["main", "master"],
            };
            let mut found = None;
            let mut last_status = None;
            'outer: for b in branches {
                for (file, v2_flag) in [("package.v2.json", true), ("package.json", false)] {
                    let raw =
                        format!("https://raw.githubusercontent.com/{owner}/{repo}/{b}/{file}");
                    let url = apply_github_proxy(&raw, github_proxy)?;
                    let (status, body) =
                        fetch_json_with_auth(client, &url, github_token, github_proxy).await?;
                    if let Some(value) = body {
                        found = Some((value, v2_flag));
                        break 'outer;
                    }
                    last_status = Some(status.as_u16());
                }
            }
            found.ok_or_else(|| {
                AppError::new(
                    "plugin_marketplace",
                    format!(
                        "Marketplace index not found (HTTP {}).",
                        last_status.unwrap_or(404)
                    ),
                )
            })?
        }
        RepoSource::BaseUrl(base) => {
            let base_str = base.as_str().trim_end_matches('/');
            let mut found = None;
            let mut last_status = None;
            for (file, v2_flag) in [("package.v2.json", true), ("package.json", false)] {
                let candidate = url::Url::parse(&format!("{base_str}/{file}"))
                    .map_err(|_| AppError::new("validation", "Invalid marketplace URL."))?;
                let (status, body) =
                    fetch_json_with_auth(client, &candidate, github_token, github_proxy).await?;
                if let Some(value) = body {
                    found = Some((value, v2_flag));
                    break;
                }
                last_status = Some(status.as_u16());
            }
            found.ok_or_else(|| {
                AppError::new(
                    "plugin_marketplace",
                    format!(
                        "Marketplace index not found (HTTP {}).",
                        last_status.unwrap_or(404)
                    ),
                )
            })?
        }
    };

    Ok(extract_online_entries_v2(
        &payload,
        &label,
        installed_versions,
        is_v2,
    ))
}

pub(super) fn extract_online_entries_v2(
    payload: &Value,
    repo_url: &str,
    installed_versions: &BTreeMap<String, String>,
    default_v2: bool,
) -> Vec<OnlinePluginEntry> {
    let mut entries = Vec::new();
    let array_items = payload
        .as_array()
        .or_else(|| payload.get("plugins").and_then(Value::as_array))
        .or_else(|| payload.get("data").and_then(Value::as_array));
    if let Some(items) = array_items {
        for item in items {
            let Some(obj) = item.as_object() else {
                continue;
            };
            let Some(id) = obj
                .get("id")
                .or_else(|| obj.get("plugin_id"))
                .and_then(Value::as_str)
                .map(str::to_owned)
            else {
                continue;
            };
            if let Some(entry) =
                parse_online_entry(id, obj, repo_url, installed_versions, default_v2)
            {
                entries.push(entry);
            }
        }
        return entries;
    }
    if let Some(map) = payload.as_object() {
        for (id, value) in map {
            if let Some(obj) = value.as_object() {
                if let Some(entry) =
                    parse_online_entry(id.clone(), obj, repo_url, installed_versions, default_v2)
                {
                    entries.push(entry);
                }
            }
        }
    }
    entries
}

/// Compare version strings numerically by dot-separated segments when possible.
pub(super) fn is_newer_version(installed: &str, remote: &str) -> bool {
    let inst = installed.trim().trim_start_matches(['v', 'V']);
    let rem = remote.trim().trim_start_matches(['v', 'V']);
    if rem.is_empty() || inst == rem {
        return false;
    }
    let parse_parts = |s: &str| -> Option<Vec<u64>> {
        s.split('.')
            .map(|part| {
                let digits: String = part.chars().take_while(|c| c.is_ascii_digit()).collect();
                if digits.is_empty() {
                    None
                } else {
                    digits.parse::<u64>().ok()
                }
            })
            .collect()
    };
    if let (Some(a), Some(b)) = (parse_parts(inst), parse_parts(rem)) {
        let len = a.len().max(b.len());
        for i in 0..len {
            let av = *a.get(i).unwrap_or(&0);
            let bv = *b.get(i).unwrap_or(&0);
            if bv != av {
                return bv > av;
            }
        }
        return false;
    }
    inst != rem
}

fn sanitize_zip_components(raw: &str) -> Result<Vec<String>> {
    let normalized = raw.replace('\\', "/");
    if normalized.starts_with('/') || normalized.contains(':') {
        return Err(AppError::new(
            "plugin_package",
            "Archive contains an unsafe absolute path.",
        ));
    }
    let mut parts = Vec::new();
    for seg in normalized.split('/') {
        if seg.is_empty() {
            continue;
        }
        if seg == "." || seg == ".." || !component(seg) {
            return Err(AppError::new(
                "plugin_package",
                "Archive contains an invalid or traversing path component.",
            ));
        }
        parts.push(seg.to_owned());
    }
    Ok(parts)
}

fn match_plugin_relative_parts<'a>(
    parts: &'a [String],
    plugin_id_lower: &str,
    plugin_id: &str,
    has_single_root: bool,
) -> Option<&'a [String]> {
    let trimmed = if has_single_root && parts.len() > 1 {
        &parts[1..]
    } else {
        parts
    };
    if trimmed.len() >= 3
        && trimmed[0].eq_ignore_ascii_case("plugins")
        && (trimmed[1].eq_ignore_ascii_case(plugin_id_lower) || trimmed[1] == plugin_id)
    {
        return Some(&trimmed[2..]);
    }
    if parts.len() >= 3
        && parts[0].eq_ignore_ascii_case("plugins")
        && (parts[1].eq_ignore_ascii_case(plugin_id_lower) || parts[1] == plugin_id)
    {
        return Some(&parts[2..]);
    }
    if trimmed.len() >= 2
        && (trimmed[0].eq_ignore_ascii_case(plugin_id_lower) || trimmed[0] == plugin_id)
    {
        return Some(&trimmed[1..]);
    }
    None
}

fn extract_plugin_from_zip(zip_bytes: &[u8], plugin_id: &str, dest_dir: &Path) -> Result<usize> {
    let reader = Cursor::new(zip_bytes);
    let mut archive = ZipArchive::new(reader)
        .map_err(|_| AppError::new("plugin_package", "Downloaded plugin archive is invalid."))?;

    // Determine whether all entries share a single top-level directory (standard GitHub zipball layout).
    let mut top_dirs = HashSet::new();
    let mut all_entries_parts = Vec::with_capacity(archive.len());
    for idx in 0..archive.len() {
        let entry = archive
            .by_index(idx)
            .map_err(|_| AppError::new("plugin_package", "Failed reading archive entry."))?;
        if entry.is_symlink()
            || entry
                .unix_mode()
                .is_some_and(|mode| (mode & 0o170000) == 0o120000)
        {
            return Err(AppError::new(
                "plugin_package",
                "Plugin archives must not contain symbolic links.",
            ));
        }
        let raw_name = entry.name().map_err(|_| {
            AppError::new("plugin_package", "Archive entry has invalid UTF-8 path.")
        })?;
        let parts = sanitize_zip_components(&raw_name)?;
        if let Some(first) = parts.first() {
            top_dirs.insert(first.clone());
        }
        all_entries_parts.push((idx, entry.is_dir(), parts));
    }
    let has_single_root = top_dirs.len() == 1;
    let plugin_id_lower = plugin_id.to_ascii_lowercase();

    // Check if there are explicit `plugins/<id>/...` entries; if not, allow root-level standalone plugin zips.
    let has_plugins_prefix = all_entries_parts.iter().any(|(_, is_dir, parts)| {
        !*is_dir
            && match_plugin_relative_parts(parts, &plugin_id_lower, plugin_id, has_single_root)
                .is_some()
    });

    let mut extracted_files = 0usize;
    let mut total_bytes = 0u64;
    let mut seen_paths = HashSet::new();

    for (idx, is_dir, parts) in all_entries_parts {
        if is_dir || parts.is_empty() {
            continue;
        }
        let rel_parts: &[String] = if has_plugins_prefix {
            match match_plugin_relative_parts(&parts, &plugin_id_lower, plugin_id, has_single_root)
            {
                Some(rel) if !rel.is_empty() => rel,
                _ => continue,
            }
        } else if has_single_root && parts.len() > 1 {
            &parts[1..]
        } else {
            &parts[..]
        };

        if rel_parts.is_empty() || rel_parts.len() > 16 {
            return Err(AppError::new(
                "plugin_package",
                "Archive path depth exceeds limit.",
            ));
        }
        let rel_key = rel_parts.join("/").to_ascii_lowercase();
        if !seen_paths.insert(rel_key) {
            return Err(AppError::new(
                "plugin_package",
                "Archive contains duplicate file paths.",
            ));
        }

        extracted_files += 1;
        if extracted_files > MAX_FILES {
            return Err(AppError::new(
                "plugin_package",
                "Plugin exceeds maximum file count.",
            ));
        }

        let mut target = dest_dir.to_path_buf();
        for seg in rel_parts {
            target.push(seg);
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }

        let entry = archive
            .by_index(idx)
            .map_err(|_| AppError::new("plugin_package", "Failed reading archive entry."))?;
        let remaining = MAX_BYTES - total_bytes;
        let mut limited = entry.take(remaining + 1);
        let mut output = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&target)?;
        let copied = std::io::copy(&mut limited, &mut output)?;
        if copied > remaining {
            return Err(AppError::new(
                "plugin_package",
                "Plugin archive exceeds maximum extracted size.",
            ));
        }
        total_bytes += copied;
        output.flush()?;
        output.sync_all()?;
    }

    Ok(extracted_files)
}

struct GitHubAuth<'a> {
    token: Option<&'a str>,
    proxy: Option<&'a str>,
}

async fn download_github_tree_files(
    client: &reqwest::Client,
    owner: &str,
    repo: &str,
    branch: &str,
    plugin_id: &str,
    dest_dir: &Path,
    auth: GitHubAuth<'_>,
) -> Result<usize> {
    let api_url = url::Url::parse(&format!(
        "https://api.github.com/repos/{owner}/{repo}/git/trees/{branch}?recursive=1"
    ))
    .map_err(|_| AppError::new("plugin_marketplace", "Invalid GitHub API URL."))?;
    let (status, body) = fetch_json_with_auth(client, &api_url, auth.token, auth.proxy).await?;
    let Some(tree_json) = body else {
        return Err(AppError::new(
            "plugin_marketplace",
            format!("GitHub tree lookup returned HTTP {}.", status.as_u16()),
        ));
    };
    let Some(tree) = tree_json.get("tree").and_then(Value::as_array) else {
        return Err(AppError::new(
            "plugin_marketplace",
            "GitHub tree response did not contain a file list.",
        ));
    };

    let plugin_lower = plugin_id.to_ascii_lowercase();
    let prefix_lower = format!("plugins/{plugin_lower}/");
    let prefix_exact = format!("plugins/{plugin_id}/");
    let mut files = 0usize;
    let mut total_bytes = 0u64;

    for item in tree {
        if item.get("type").and_then(Value::as_str) != Some("blob") {
            continue;
        }
        let Some(raw_path) = item.get("path").and_then(Value::as_str) else {
            continue;
        };
        let rel = raw_path
            .strip_prefix(&prefix_lower)
            .or_else(|| raw_path.strip_prefix(&prefix_exact));
        let Some(rel) = rel else {
            continue;
        };
        let parts = sanitize_zip_components(rel)?;
        if parts.is_empty() || parts.len() > 16 {
            continue;
        }
        files += 1;
        if files > MAX_FILES {
            return Err(AppError::new(
                "plugin_package",
                "Plugin exceeds maximum file count.",
            ));
        }

        let raw_file_url =
            format!("https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{raw_path}");
        let url = apply_github_proxy(&raw_file_url, auth.proxy)?;
        let remaining = (MAX_BYTES - total_bytes).min(MAX_PACKAGE_ARCHIVE_BYTES as u64) as usize;
        let (file_status, bytes) =
            send_get_bounded(client, &url, auth.token, auth.proxy, remaining).await?;
        if !file_status.is_success() {
            return Err(AppError::new(
                "plugin_marketplace",
                format!(
                    "Failed downloading plugin file '{rel}' (HTTP {}).",
                    file_status.as_u16()
                ),
            ));
        }
        total_bytes += bytes.len() as u64;
        let mut target = dest_dir.to_path_buf();
        for seg in parts {
            target.push(seg);
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&target, &bytes)?;
    }

    Ok(files)
}

fn find_python_class_name(source: &str) -> Option<String> {
    static RE_BASE: OnceLock<Regex> = OnceLock::new();
    static RE_ANY: OnceLock<Regex> = OnceLock::new();
    let re_base = RE_BASE.get_or_init(|| {
        Regex::new(r"(?m)^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*_PluginBase[^)]*\)\s*:")
            .expect("valid regex")
    });
    if let Some(cap) = re_base.captures(source) {
        return cap.get(1).map(|m| m.as_str().to_owned());
    }
    let re_any = RE_ANY.get_or_init(|| {
        Regex::new(r"(?m)^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\([^)]*\))?\s*:")
            .expect("valid regex")
    });
    re_any
        .captures(source)
        .and_then(|cap| cap.get(1).map(|m| m.as_str().to_owned()))
}

fn extract_py_str_attr(source: &str, attr: &str) -> Option<String> {
    let pattern = format!(r#"(?m)^\s*{attr}\s*=\s*["']([^"'\r\n]+)["']"#);
    let re = Regex::new(&pattern).ok()?;
    re.captures(source)
        .and_then(|cap| cap.get(1).map(|m| m.as_str().trim().to_owned()))
        .filter(|s| !s.is_empty())
}

fn detect_python_contributions(source: &str) -> PluginContributions {
    let has_def = |name: &str| -> bool {
        let pattern = format!(r"(?m)^\s*(?:async\s+)?def\s+{name}\s*\(");
        Regex::new(&pattern).is_ok_and(|re| re.is_match(source))
    };
    PluginContributions {
        form: has_def("get_form"),
        page: has_def("get_page"),
        commands: has_def("get_command"),
        services: has_def("get_service"),
        routes: has_def("get_api"),
        module: has_def("get_module"),
        actions: has_def("get_actions"),
        dashboard: has_def("get_dashboard"),
        dashboard_meta: has_def("get_dashboard_meta"),
        render_mode: has_def("get_render_mode"),
        sidebar_nav: has_def("get_sidebar_nav"),
    }
}

fn read_requirements(plugin_dir: &Path) -> Result<Vec<String>> {
    let req_path = plugin_dir.join("requirements.txt");
    if !req_path.is_file() {
        return Ok(Vec::new());
    }
    let meta = fs::symlink_metadata(&req_path)?;
    if meta.file_type().is_symlink() || meta.len() > MAX_REQUIREMENTS_BYTES as u64 {
        return Err(AppError::new(
            "plugin_package",
            "Plugin requirements.txt exceeds size limit.",
        ));
    }
    let content = fs::read_to_string(&req_path)?;
    Ok(content
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .map(str::to_owned)
        .collect())
}

fn synthesize_manifest_if_needed(
    plugin_dir: &Path,
    plugin_id: &str,
    catalog_entry: Option<&OnlinePluginEntry>,
) -> Result<bool> {
    let manifest_path = plugin_dir.join("manifest.json");
    if manifest_path.exists() {
        return Ok(false);
    }

    let plugin_lower = plugin_id.to_ascii_lowercase();
    let entry_file = if plugin_dir.join("__init__.py").is_file() {
        "__init__.py".to_owned()
    } else if plugin_dir.join(format!("{plugin_lower}.py")).is_file() {
        format!("{plugin_lower}.py")
    } else {
        return Err(AppError::new(
            "plugin_manifest",
            "Plugin package does not contain manifest.json or a Python entry module.",
        ));
    };

    let entry_source = fs::read_to_string(plugin_dir.join(&entry_file))?;
    let class_name = find_python_class_name(&entry_source).ok_or_else(|| {
        AppError::new(
            "plugin_manifest",
            "Could not detect a Python plugin class in the entry module.",
        )
    })?;

    let name = catalog_entry
        .map(|e| e.name.trim())
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .or_else(|| extract_py_str_attr(&entry_source, "plugin_name"))
        .unwrap_or_else(|| plugin_id.to_owned());
    let version = catalog_entry
        .map(|e| e.version.trim())
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .or_else(|| extract_py_str_attr(&entry_source, "plugin_version"))
        .unwrap_or_else(|| "1.0.0".to_owned());
    let description = catalog_entry
        .map(|e| e.description.trim())
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .or_else(|| extract_py_str_attr(&entry_source, "plugin_desc"))
        .unwrap_or_default();
    let author = catalog_entry
        .map(|e| e.author.trim())
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .or_else(|| extract_py_str_attr(&entry_source, "plugin_author"))
        .unwrap_or_default();
    let icon = catalog_entry
        .map(|e| e.icon.trim())
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .or_else(|| extract_py_str_attr(&entry_source, "plugin_icon"))
        .unwrap_or_default();
    let labels = catalog_entry.map(|e| e.labels.clone()).unwrap_or_default();
    let author_url = catalog_entry
        .and_then(|e| e.author_url.clone())
        .unwrap_or_default();

    let contributions = detect_python_contributions(&entry_source);
    let plugin_config_prefix = extract_py_str_attr(&entry_source, "plugin_config_prefix");

    let manifest = PluginManifest {
        id: plugin_id.to_owned(),
        name,
        version,
        sdk_version: 0,
        capabilities: Vec::new(),
        wasm: String::new(),
        executable: String::new(),
        configuration: Vec::new(),
        events: Vec::new(),
        session_protocol: Some(SESSION_PROTOCOL_VERSION),
        metadata: Some(PluginMetadata {
            description,
            author,
            author_url,
            icon,
            labels,
            homepage: String::new(),
            license: String::new(),
        }),
        contributions,
        menu: Vec::new(),
        runtime: Some(PluginRuntime {
            kind: PluginRuntimeKind::Python,
            entry: Some(entry_file),
            class: Some(class_name),
            python: Some(">=3.10".into()),
        }),
        permissions: Some(PluginPermissions {
            operations: vec![
                "plugin_data_get".into(),
                "plugin_data_save".into(),
                "plugin_data_del".into(),
                "plugin_configuration".into(),
                "save_plugin_configuration".into(),
                "system_config_get".into(),
                "system_config_set".into(),
                "system_config_delete".into(),
            ],
            network: true,
            filesystem: PluginFilesystemPermission::DataDir,
        }),
        limits: Some(PluginLimits::default()),
        order: None,
        plugin_config_prefix,
    };

    fs::write(&manifest_path, serde_json::to_vec_pretty(&manifest)?)?;
    Ok(true)
}

fn validate_requested_repo_url(raw: &str, config: &PluginMarketplaceConfig) -> Result<url::Url> {
    if let Ok(url) = validate_marketplace_url(raw, false) {
        return Ok(url);
    }
    if config.allow_loopback {
        let candidate = validate_marketplace_url(raw, true)?;
        let candidate_origin = (
            candidate.scheme(),
            candidate.host_str(),
            candidate.port_or_known_default(),
        );
        let matches_configured = config.repos.iter().any(|configured| {
            url::Url::parse(configured).ok().is_some_and(|u| {
                (u.scheme(), u.host_str(), u.port_or_known_default()) == candidate_origin
            })
        });
        if matches_configured {
            return Ok(candidate);
        }
    }
    validate_marketplace_url(raw, false)
}

impl Engine {
    pub(super) fn github_credentials(
        &self,
        config: &PluginMarketplaceConfig,
    ) -> (Option<String>, Option<String>) {
        let token = self
            .vault
            .get("github_token")
            .ok()
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty());
        let proxy = config.github_proxy.clone().or_else(|| {
            self.vault
                .get("github_proxy")
                .ok()
                .map(|s| s.trim().to_owned())
                .filter(|s| !s.is_empty())
        });
        (token, proxy)
    }

    /// Download and install (or upgrade) a plugin from a configured or explicit
    /// marketplace repository directly into the local plugin package store.
    pub async fn install_marketplace_plugin(
        &self,
        plugin_id: &str,
        options: MarketplaceInstallOptions,
    ) -> Result<MarketplaceInstallResult> {
        let plugin_id = plugin_id.trim();
        valid_id(plugin_id)?;

        let config = self
            .db
            .get::<PluginMarketplaceConfig>(MARKETPLACE_COLLECTION, MARKETPLACE_DOC_ID)?
            .unwrap_or_default();
        let (github_token, github_proxy) = self.github_credentials(&config);
        let client = marketplace_client(self)?;

        let installed_versions: BTreeMap<String, String> = self
            .plugin_catalog()?
            .into_iter()
            .filter_map(|info| info.manifest.map(|m| (info.id, m.version)))
            .collect();

        // Resolve target repository and optional catalog metadata.
        let mut candidate_sources = Vec::new();
        if let Some(raw_repo) = options
            .repo_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let parsed = validate_requested_repo_url(raw_repo, &config)?;
            candidate_sources.push(classify_repo_url(&parsed));
        } else {
            for raw in &config.repos {
                let parsed = validate_marketplace_url(raw, config.allow_loopback)?;
                candidate_sources.push(classify_repo_url(&parsed));
            }
        }
        if candidate_sources.is_empty() {
            return Err(AppError::new(
                "validation",
                "No marketplace repository URL was provided or configured.",
            ));
        }

        let mut selected_source: Option<RepoSource> = None;
        let mut selected_entry: Option<OnlinePluginEntry> = None;
        for source in &candidate_sources {
            if let Ok(entries) = fetch_repo_catalog(
                &client,
                source,
                &installed_versions,
                github_token.as_deref(),
                github_proxy.as_deref(),
            )
            .await
            {
                if let Some(entry) = entries
                    .into_iter()
                    .find(|e| e.id == plugin_id || e.id.eq_ignore_ascii_case(plugin_id))
                {
                    selected_source = Some(source.clone());
                    selected_entry = Some(entry);
                    break;
                }
            }
        }
        let source = selected_source.unwrap_or_else(|| candidate_sources.remove(0));

        // Check existing installation against `force` and version.
        let existing_version = installed_versions.get(plugin_id).cloned();
        let force = options.force.unwrap_or(false);
        if let Some(ref current_ver) = existing_version {
            let target_ver = options
                .version
                .as_deref()
                .or_else(|| selected_entry.as_ref().map(|e| e.version.as_str()))
                .unwrap_or("");
            let is_upgrade = !target_ver.is_empty() && is_newer_version(current_ver, target_ver);
            if !force && !is_upgrade {
                return Err(AppError::new(
                    "plugin_changed",
                    "Plugin is already installed at this version; pass force=true to reinstall.",
                ));
            }
        }

        let staging = tempdir()?;
        let plugin_dir = staging.path().join(plugin_id);
        fs::create_dir_all(&plugin_dir)?;

        let mut extracted_count = 0usize;
        let plugin_lower = plugin_id.to_ascii_lowercase();

        // 1. If the catalog entry specifies an explicit `package_url`, try downloading that archive.
        if let Some(pkg_url_raw) = selected_entry
            .as_ref()
            .and_then(|e| e.package_url.as_deref())
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let pkg_url = validate_requested_repo_url(pkg_url_raw, &config)?;
            let (status, bytes) = send_get_bounded(
                &client,
                &pkg_url,
                github_token.as_deref(),
                github_proxy.as_deref(),
                MAX_PACKAGE_ARCHIVE_BYTES,
            )
            .await?;
            if status.is_success() {
                extracted_count = extract_plugin_from_zip(&bytes, plugin_id, &plugin_dir)?;
            }
        }

        // 2. Otherwise download from the repository source (archive zip or GitHub tree).
        if extracted_count == 0 {
            match &source {
                RepoSource::GitHub {
                    owner,
                    repo,
                    branch,
                    ..
                } => {
                    let branches: Vec<&str> = match branch.as_deref() {
                        Some(b) => vec![b],
                        None => vec!["main", "master"],
                    };
                    for b in branches {
                        let archive_raw =
                            format!("https://github.com/{owner}/{repo}/archive/refs/heads/{b}.zip");
                        let archive_url =
                            apply_github_proxy(&archive_raw, github_proxy.as_deref())?;
                        let (status, bytes) = send_get_bounded(
                            &client,
                            &archive_url,
                            github_token.as_deref(),
                            github_proxy.as_deref(),
                            MAX_PACKAGE_ARCHIVE_BYTES,
                        )
                        .await?;
                        if status.is_success() {
                            extracted_count =
                                extract_plugin_from_zip(&bytes, plugin_id, &plugin_dir)?;
                            if extracted_count > 0 {
                                break;
                            }
                        }
                        if let Ok(tree_count) = download_github_tree_files(
                            &client,
                            owner,
                            repo,
                            b,
                            plugin_id,
                            &plugin_dir,
                            GitHubAuth {
                                token: github_token.as_deref(),
                                proxy: github_proxy.as_deref(),
                            },
                        )
                        .await
                        {
                            if tree_count > 0 {
                                extracted_count = tree_count;
                                break;
                            }
                        }
                    }
                }
                RepoSource::BaseUrl(base) | RepoSource::DirectJson(base) => {
                    let base_origin = if matches!(source, RepoSource::DirectJson(_)) {
                        let mut stripped = base.clone();
                        if let Ok(mut segs) = stripped.path_segments_mut() {
                            segs.pop();
                        }
                        stripped.as_str().trim_end_matches('/').to_owned()
                    } else {
                        base.as_str().trim_end_matches('/').to_owned()
                    };
                    let candidates = [
                        format!("{base_origin}/plugins/{plugin_lower}.zip"),
                        format!("{base_origin}/plugins/{plugin_id}.zip"),
                        format!("{base_origin}/archive/refs/heads/main.zip"),
                        format!("{base_origin}/archive.zip"),
                    ];
                    for raw_candidate in candidates {
                        let Ok(candidate_url) = url::Url::parse(&raw_candidate) else {
                            continue;
                        };
                        let (status, bytes) = send_get_bounded(
                            &client,
                            &candidate_url,
                            github_token.as_deref(),
                            github_proxy.as_deref(),
                            MAX_PACKAGE_ARCHIVE_BYTES,
                        )
                        .await?;
                        if status.is_success() {
                            extracted_count =
                                extract_plugin_from_zip(&bytes, plugin_id, &plugin_dir)?;
                            if extracted_count > 0 {
                                break;
                            }
                        }
                    }
                }
            }
        }

        if extracted_count == 0 {
            return Err(AppError::new(
                "not_found",
                format!("Plugin '{plugin_id}' package files were not found in repository."),
            ));
        }

        let requirements = read_requirements(&plugin_dir)?;
        let synthesized_manifest =
            synthesize_manifest_if_needed(&plugin_dir, plugin_id, selected_entry.as_ref())?;

        let (plugin, upgraded) = self
            .install_local_package_dir(&plugin_dir, force || existing_version.is_some())
            .await?;

        Ok(MarketplaceInstallResult {
            plugin,
            repo_url: source.label(),
            synthesized_manifest,
            requirements,
            upgraded,
        })
    }
}
