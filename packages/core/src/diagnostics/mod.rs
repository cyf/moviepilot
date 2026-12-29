use crate::{
    dashboard::{summary, SystemSummary},
    models::{
        DownloaderKind, Job, NotificationChannelKind, Settings, WorkflowRun, WorkflowRunState,
    },
    music::{MusicCatalogSource, MusicExploreEntity, MusicExploreMode, MusicExploreRequest},
    AppError, Engine, Result,
};
use serde::{Deserialize, Serialize};
use std::{
    fs::File,
    io::{BufRead, BufReader},
    path::Path,
    sync::Arc,
    time::Duration,
};
use ts_rs::TS;

const MAX_LOG_LIMIT: u32 = 1000;
const DEFAULT_LOG_LIMIT: u32 = 200;
const MAX_EXPORT_LINES: usize = 5000;
const MAX_EXPORT_BYTES: usize = 2 * 1024 * 1024;
const PROBE_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct SystemLogFile {
    pub name: String,
    pub size_bytes: u64,
    pub modified_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct SystemLogEntry {
    pub line: u32,
    pub timestamp: String,
    pub level: String,
    pub target: String,
    pub message: String,
    pub raw: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct SystemLogsPage {
    pub files: Vec<SystemLogFile>,
    pub selected_file: Option<String>,
    pub entries: Vec<SystemLogEntry>,
    pub total_matching: u32,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct SystemLogExport {
    pub filename: String,
    pub content: String,
    pub line_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct NetworkTargetInfo {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct NetworkTestResult {
    pub target_id: String,
    pub name: String,
    pub address: String,
    pub ok: bool,
    pub latency_ms: Option<u64>,
    pub error: Option<String>,
    pub checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct DiagnosticModuleInfo {
    pub id: String,
    pub name: String,
    pub category: String,
    pub subtype: String,
    pub enabled: bool,
    pub active: bool,
    pub can_test: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct DiagnosticModuleResult {
    pub id: String,
    pub ok: bool,
    pub latency_ms: u64,
    pub message: Option<String>,
    pub checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct ScheduledJobStatus {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub status: String,
    pub last_run_at: Option<String>,
    pub next_run_at: Option<String>,
    pub detail: Option<String>,
    pub can_trigger: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct DiagnosticsServiceStatus {
    pub system: SystemSummary,
    pub active_jobs: u32,
    pub recent_jobs: Vec<Job>,
    pub scheduler_jobs: Vec<ScheduledJobStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
pub struct ScheduledJobTriggerResult {
    pub id: String,
    pub triggered: bool,
    pub job_id: Option<String>,
    pub message: Option<String>,
}

struct NetworkTargetDef<'a> {
    id: &'static str,
    name: &'static str,
    provider: &'static str,
    endpoint: &'a str,
}

fn configured_network_targets(settings: &Settings) -> Vec<NetworkTargetDef<'_>> {
    [
        ("tmdb_api", "TMDB API", "tmdb", settings.tmdb_url.as_str()),
        ("tvdb_api", "TVDB API", "tvdb", settings.tvdb_url.as_str()),
        (
            "douban_api",
            "Douban",
            "douban",
            settings.douban_url.as_str(),
        ),
        (
            "bangumi_api",
            "Bangumi",
            "bangumi",
            settings.bangumi_url.as_str(),
        ),
        (
            "anilist_api",
            "AniList",
            "anilist",
            settings.anilist_url.as_str(),
        ),
        (
            "imdb_api",
            "IMDb",
            "imdb",
            settings.imdb_suggestion_url.as_str(),
        ),
        (
            "prowlarr",
            "Prowlarr",
            "prowlarr",
            settings.prowlarr_url.as_str(),
        ),
    ]
    .into_iter()
    .filter(|(_, _, _, endpoint)| !endpoint.trim().is_empty())
    .map(|(id, name, provider, endpoint)| NetworkTargetDef {
        id,
        name,
        provider,
        endpoint,
    })
    .collect()
}

type ModuleDef = (&'static str, &'static str, &'static str, &'static str);

const METADATA_MODULES: &[ModuleDef] = &[
    ("TheMovieDbModule", "TheMovieDb", "TMDB", "tmdb"),
    ("TheTvDbModule", "TheTvDb", "TVDB", "tvdb"),
    ("ImdbModule", "IMDb", "IMDb", "imdb"),
    ("DoubanModule", "Douban", "Douban", "douban"),
    ("BangumiModule", "Bangumi", "Bangumi", "bangumi"),
    ("AniListModule", "AniList", "AniList", "anilist"),
    ("MusicBrainzModule", "MusicBrainz", "MusicBrainz", ""),
    ("TheAudioDbModule", "TheAudioDB", "TheAudioDB", ""),
];

const BUILTIN_MODULES: &[ModuleDef] = &[
    ("ListenBrainzModule", "ListenBrainz", "ListenBrainz", ""),
    ("LrclibModule", "LRCLIB", "Lrclib", ""),
    ("SubtitleModule", "Subtitles", "Subtitle", ""),
    ("FilterModule", "Filter", "Filter", ""),
    ("FileManagerModule", "File Manager", "FileManager", ""),
];

const DOWNLOADER_MODULES: &[ModuleDef] = &[
    (
        "QbittorrentModule",
        "qBittorrent",
        "Qbittorrent",
        "qbittorrent",
    ),
    (
        "TransmissionModule",
        "Transmission",
        "Transmission",
        "transmission",
    ),
    ("RtorrentModule", "rTorrent", "Rtorrent", "rtorrent"),
];

const SERVER_MODULES: &[ModuleDef] = &[
    ("EmbyModule", "Emby", "Emby", "emby"),
    ("JellyfinModule", "Jellyfin", "Jellyfin", "jellyfin"),
    ("PlexModule", "Plex", "Plex", "plex"),
    ("VyoModule", "Vyo", "Vyo", "mediavault"),
    ("NavidromeModule", "Navidrome", "Navidrome", "navidrome"),
    ("TrimeMediaModule", "TrimeMedia", "TrimeMedia", "trimemedia"),
    ("UgreenModule", "Ugreen", "Ugreen", "ugreen"),
    ("ZSpaceModule", "ZSpace", "ZSpace", "zspace"),
];

const NOTIFICATION_MODULES: &[(ModuleDef, NotificationChannelKind)] = &[
    (
        ("TelegramModule", "Telegram", "Telegram", "telegram"),
        NotificationChannelKind::Telegram,
    ),
    (
        ("SlackModule", "Slack", "Slack", "slack"),
        NotificationChannelKind::Slack,
    ),
    (
        ("DiscordModule", "Discord", "Discord", "discord"),
        NotificationChannelKind::Discord,
    ),
    (
        ("QQBotModule", "QQ", "QQ", "qqbot"),
        NotificationChannelKind::Qq,
    ),
    (
        ("WechatModule", "WeCom", "Wechat", "wechat"),
        NotificationChannelKind::Wechat,
    ),
    (
        (
            "WechatClawBotModule",
            "WeChat ClawBot",
            "WechatClawBot",
            "wechatclawbot",
        ),
        NotificationChannelKind::WechatClawBot,
    ),
    (
        ("DingTalkModule", "DingTalk", "DingTalk", "dingtalk"),
        NotificationChannelKind::DingTalk,
    ),
    (
        ("FeishuModule", "Feishu", "Feishu", "feishu"),
        NotificationChannelKind::Feishu,
    ),
    (
        (
            "SynologyChatModule",
            "Synology Chat",
            "SynologyChat",
            "synologychat",
        ),
        NotificationChannelKind::SynologyChat,
    ),
    (
        ("VoceChatModule", "VoceChat", "VoceChat", "vocechat"),
        NotificationChannelKind::VoceChat,
    ),
    (
        ("WebPushModule", "Web Push", "WebPush", "webpush"),
        NotificationChannelKind::WebPush,
    ),
];

fn downloader_type_name(kind: DownloaderKind) -> &'static str {
    match kind {
        DownloaderKind::Qbittorrent => "qbittorrent",
        DownloaderKind::Transmission => "transmission",
        DownloaderKind::Rtorrent => "rtorrent",
    }
}

fn server_kind(value: &str) -> &str {
    if value == "vyo" {
        "mediavault"
    } else {
        value
    }
}

fn list_log_files(logs_dir: &Path) -> Result<Vec<SystemLogFile>> {
    if !logs_dir.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    for entry in std::fs::read_dir(logs_dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        if !name.ends_with(".log") {
            continue;
        }
        let metadata = entry.metadata()?;
        let modified_at = metadata
            .modified()
            .ok()
            .map(|time| chrono::DateTime::<chrono::Utc>::from(time).to_rfc3339());
        files.push(SystemLogFile {
            name: name.to_string(),
            size_bytes: metadata.len(),
            modified_at,
        });
    }
    files.sort_by(|left, right| right.name.cmp(&left.name));
    Ok(files)
}

fn resolve_log_file<'a>(
    files: &'a [SystemLogFile],
    requested: Option<&str>,
) -> Result<Option<&'a str>> {
    match requested.map(str::trim).filter(|value| !value.is_empty()) {
        None => Ok(files.first().map(|file| file.name.as_str())),
        Some(name) => {
            if name.contains('/') || name.contains('\\') || name.contains("..") {
                return Err(AppError::new("validation", "Choose an available log file."));
            }
            files
                .iter()
                .find(|file| file.name == name)
                .map(|file| Some(file.name.as_str()))
                .ok_or_else(|| AppError::new("validation", "Choose an available log file."))
        }
    }
}

fn parse_log_line(line_num: u32, raw: &str, fallback_level: &str) -> SystemLogEntry {
    let trimmed = raw.trim_end_matches(&['\r', '\n'][..]);
    let mut parts = trimmed.split_whitespace();
    if let (Some(ts), Some(lvl)) = (parts.next(), parts.next()) {
        if matches!(lvl, "ERROR" | "WARN" | "INFO" | "DEBUG" | "TRACE") {
            let rest = trimmed
                .split_once(lvl)
                .map(|(_, tail)| tail.trim_start())
                .unwrap_or_default();
            let (target, message) = match rest.split_once(": ") {
                Some((target, msg)) => (target.trim().to_string(), msg.to_string()),
                None => (String::new(), rest.to_string()),
            };
            return SystemLogEntry {
                line: line_num,
                timestamp: ts.to_string(),
                level: lvl.to_string(),
                target,
                message,
                raw: trimmed.to_string(),
            };
        }
    }
    SystemLogEntry {
        line: line_num,
        timestamp: String::new(),
        level: fallback_level.to_string(),
        target: String::new(),
        message: trimmed.to_string(),
        raw: trimmed.to_string(),
    }
}

fn matches_log_filter(entry: &SystemLogEntry, level: Option<&str>, query: Option<&str>) -> bool {
    if let Some(level) = level.map(str::trim).filter(|v| !v.is_empty()) {
        if !level.eq_ignore_ascii_case("all") && !entry.level.eq_ignore_ascii_case(level) {
            return false;
        }
    }
    if let Some(query) = query.map(str::trim).filter(|v| !v.is_empty()) {
        let needle = query.to_lowercase();
        if !entry.raw.to_lowercase().contains(&needle) {
            return false;
        }
    }
    true
}

fn read_filtered_entries(
    path: &Path,
    level: Option<&str>,
    query: Option<&str>,
) -> Result<Vec<SystemLogEntry>> {
    let file = File::open(path)?;
    let reader = BufReader::new(file);
    let mut current_level = String::from("INFO");
    let mut entries = Vec::new();
    for (idx, line_bytes) in reader.split(b'\n').enumerate() {
        let bytes = line_bytes?;
        let text = String::from_utf8_lossy(&bytes);
        let entry = parse_log_line((idx + 1) as u32, &text, &current_level);
        current_level = entry.level.clone();
        if matches_log_filter(&entry, level, query) {
            entries.push(entry);
        }
    }
    Ok(entries)
}

impl Engine {
    /// List recent daemon log entries with optional file, level, search query, and limit.
    pub fn system_logs(
        &self,
        file: Option<&str>,
        level: Option<&str>,
        query: Option<&str>,
        limit: Option<u32>,
    ) -> Result<SystemLogsPage> {
        let logs_dir = self.root.join("logs");
        let files = list_log_files(&logs_dir)?;
        let selected = resolve_log_file(&files, file)?.map(str::to_string);
        let Some(selected_name) = selected.as_deref() else {
            return Ok(SystemLogsPage {
                files,
                selected_file: None,
                entries: Vec::new(),
                total_matching: 0,
                truncated: false,
            });
        };
        let mut matching = read_filtered_entries(&logs_dir.join(selected_name), level, query)?;
        let total_matching = u32::try_from(matching.len()).unwrap_or(u32::MAX);
        matching.reverse();
        let cap = limit.unwrap_or(DEFAULT_LOG_LIMIT).clamp(1, MAX_LOG_LIMIT) as usize;
        let truncated = matching.len() > cap;
        matching.truncate(cap);
        Ok(SystemLogsPage {
            files,
            selected_file: selected,
            entries: matching,
            total_matching,
            truncated,
        })
    }

    /// Export filtered daemon logs as plain text for download.
    pub fn export_system_logs(
        &self,
        file: Option<&str>,
        level: Option<&str>,
        query: Option<&str>,
    ) -> Result<SystemLogExport> {
        let logs_dir = self.root.join("logs");
        let files = list_log_files(&logs_dir)?;
        let selected = resolve_log_file(&files, file)?
            .ok_or_else(|| AppError::new("not_found", "No log file is available to export."))?
            .to_string();
        let matching = read_filtered_entries(&logs_dir.join(&selected), level, query)?;
        let start = matching.len().saturating_sub(MAX_EXPORT_LINES);
        let mut content = String::new();
        let mut line_count = 0u32;
        for entry in &matching[start..] {
            if content.len() + entry.raw.len() + 1 > MAX_EXPORT_BYTES {
                break;
            }
            if !content.is_empty() {
                content.push('\n');
            }
            content.push_str(&entry.raw);
            line_count += 1;
        }
        Ok(SystemLogExport {
            filename: selected,
            content,
            line_count,
        })
    }

    /// Return configured network probe targets without exposing credentials or query strings.
    pub fn network_targets(&self) -> Result<Vec<NetworkTargetInfo>> {
        let settings = self.settings()?;
        Ok(configured_network_targets(&settings)
            .into_iter()
            .filter_map(|target| {
                let parsed = url::Url::parse(target.endpoint).ok()?;
                Some(NetworkTargetInfo {
                    id: target.id.to_string(),
                    name: target.name.to_string(),
                    provider: target.provider.to_string(),
                    address: parsed.origin().ascii_serialization(),
                })
            })
            .collect())
    }

    /// Run a connectivity probe against a configured network target.
    pub async fn run_network_test(&self, target_id: &str) -> Result<NetworkTestResult> {
        let settings = self.settings()?;
        let targets = configured_network_targets(&settings);
        let target = targets
            .iter()
            .find(|item| item.id == target_id)
            .ok_or_else(|| {
                AppError::new("validation", "Choose a configured network test target.")
            })?;
        let address = url::Url::parse(target.endpoint)
            .map(|parsed| parsed.origin().ascii_serialization())
            .unwrap_or_default();
        let start = std::time::Instant::now();
        let outcome =
            tokio::time::timeout(PROBE_TIMEOUT, self.test_connection(target.provider)).await;
        let elapsed = start.elapsed().as_millis() as u64;
        let checked_at = chrono::Utc::now().to_rfc3339();
        match outcome {
            Ok(Ok(_)) => Ok(NetworkTestResult {
                target_id: target.id.to_string(),
                name: target.name.to_string(),
                address,
                ok: true,
                latency_ms: Some(elapsed),
                error: None,
                checked_at,
            }),
            Ok(Err(error)) => Ok(NetworkTestResult {
                target_id: target.id.to_string(),
                name: target.name.to_string(),
                address,
                ok: false,
                latency_ms: Some(elapsed),
                error: Some(error.message),
                checked_at,
            }),
            Err(_) => Ok(NetworkTestResult {
                target_id: target.id.to_string(),
                name: target.name.to_string(),
                address,
                ok: false,
                latency_ms: Some(elapsed),
                error: Some("The connection check timed out.".to_string()),
                checked_at,
            }),
        }
    }

    /// List system modules with configuration and active status.
    pub fn diagnostic_modules(&self) -> Result<Vec<DiagnosticModuleInfo>> {
        let settings = self.settings()?;
        let downloads = self.downloader_connections()?.instances;
        let servers = self.media_server_connections()?;
        let notifications = self.notification_channels()?;

        let mut rows: Vec<_> = METADATA_MODULES
            .iter()
            .map(|module| DiagnosticModuleInfo {
                id: module.0.to_string(),
                name: module.1.to_string(),
                category: "mediarecognize".to_string(),
                subtype: module.2.to_string(),
                enabled: true,
                active: true,
                can_test: true,
            })
            .collect();

        rows.extend(BUILTIN_MODULES.iter().map(|module| DiagnosticModuleInfo {
            id: module.0.to_string(),
            name: module.1.to_string(),
            category: "other".to_string(),
            subtype: module.2.to_string(),
            enabled: true,
            active: true,
            can_test: module.0 != "LrclibModule",
        }));

        rows.push(DiagnosticModuleInfo {
            id: "IndexerModule".to_string(),
            name: "Site Indexer".to_string(),
            category: "indexer".to_string(),
            subtype: "Indexer".to_string(),
            enabled: true,
            active: true,
            can_test: false,
        });

        for module in DOWNLOADER_MODULES {
            let option = module.3;
            let configured = downloads.iter().filter(|entry| {
                downloader_type_name(entry.config.kind).eq_ignore_ascii_case(option)
            });
            let legacy = !settings.downloader_url().trim().is_empty()
                && downloader_type_name(settings.downloader_kind).eq_ignore_ascii_case(option);
            let active = legacy || configured.clone().any(|entry| entry.config.enabled);
            rows.push(DiagnosticModuleInfo {
                id: module.0.to_string(),
                name: module.1.to_string(),
                category: "downloader".to_string(),
                subtype: module.2.to_string(),
                enabled: active || configured.count() == 0,
                active,
                can_test: true,
            });
        }

        for module in SERVER_MODULES {
            let configured = servers
                .iter()
                .filter(|entry| server_kind(&entry.config.kind) == module.3);
            let legacy = !settings.media_server_url.trim().is_empty()
                && server_kind(&settings.media_server_kind) == module.3;
            let active = legacy || configured.clone().any(|entry| entry.config.enabled);
            rows.push(DiagnosticModuleInfo {
                id: module.0.to_string(),
                name: module.1.to_string(),
                category: "mediaserver".to_string(),
                subtype: module.2.to_string(),
                enabled: active || configured.count() == 0,
                active,
                can_test: true,
            });
        }

        for (module, kind) in NOTIFICATION_MODULES {
            let configured = notifications
                .iter()
                .filter(|entry| entry.config.kind == *kind);
            let active = configured.clone().any(|entry| entry.config.enabled);
            rows.push(DiagnosticModuleInfo {
                id: module.0.to_string(),
                name: module.1.to_string(),
                category: "notification".to_string(),
                subtype: module.2.to_string(),
                enabled: active || configured.count() == 0,
                active,
                can_test: true,
            });
        }

        Ok(rows)
    }

    /// Run a health check against a single module.
    pub async fn test_diagnostic_module(&self, id: &str) -> Result<DiagnosticModuleResult> {
        let start = std::time::Instant::now();
        let outcome = tokio::time::timeout(PROBE_TIMEOUT, self.check_module_health(id)).await;
        let latency_ms = start.elapsed().as_millis() as u64;
        let checked_at = chrono::Utc::now().to_rfc3339();
        match outcome {
            Ok(Ok(())) => Ok(DiagnosticModuleResult {
                id: id.to_string(),
                ok: true,
                latency_ms,
                message: None,
                checked_at,
            }),
            Ok(Err(error)) => Ok(DiagnosticModuleResult {
                id: id.to_string(),
                ok: false,
                latency_ms,
                message: Some(error.message),
                checked_at,
            }),
            Err(_) => Ok(DiagnosticModuleResult {
                id: id.to_string(),
                ok: false,
                latency_ms,
                message: Some("The connection check timed out.".to_string()),
                checked_at,
            }),
        }
    }

    async fn check_module_health(&self, id: &str) -> Result<()> {
        match id {
            "MusicBrainzModule" => {
                self.music_recordings("test", 1).await?;
                return Ok(());
            }
            "TheAudioDbModule" => {
                self.search_selected_catalog("coldplay", 1, &[MusicCatalogSource::TheAudioDb])
                    .await?;
                return Ok(());
            }
            "ListenBrainzModule" => {
                self.music_explore(MusicExploreRequest {
                    mode: MusicExploreMode::Chart,
                    entity: MusicExploreEntity::Recording,
                    range_name: "this_week".into(),
                    count: 1,
                    ..Default::default()
                })
                .await?;
                return Ok(());
            }
            "FilterModule" | "FileManagerModule" | "SubtitleModule" => return Ok(()),
            _ => {}
        }
        let missing = || {
            AppError::new(
                "configuration",
                "Configure and enable an instance of this service.",
            )
        };
        if let Some(module) = METADATA_MODULES
            .iter()
            .find(|module| module.0 == id && !module.3.is_empty())
        {
            self.test_connection(module.3).await?;
            return Ok(());
        }
        if let Some(module) = DOWNLOADER_MODULES.iter().find(|module| module.0 == id) {
            let downloads = self.downloader_connections()?.instances;
            let mut found = false;
            for entry in downloads {
                if entry.config.enabled
                    && downloader_type_name(entry.config.kind).eq_ignore_ascii_case(module.3)
                {
                    self.test_downloader_connection(&entry.config.id).await?;
                    found = true;
                }
            }
            if !found {
                let settings = self.settings()?;
                if !settings.downloader_url().trim().is_empty()
                    && downloader_type_name(settings.downloader_kind).eq_ignore_ascii_case(module.3)
                {
                    self.test_connection("downloader").await?;
                    found = true;
                }
            }
            return found.then_some(()).ok_or_else(missing);
        }
        if let Some(module) = SERVER_MODULES.iter().find(|module| module.0 == id) {
            let settings = self.settings()?;
            let mut found = false;
            if !settings.media_server_url.trim().is_empty()
                && server_kind(&settings.media_server_kind) == module.3
            {
                self.test_connection("media_server").await?;
                found = true;
            }
            for server in self.media_server_connections()? {
                if server.config.enabled && server_kind(&server.config.kind) == module.3 {
                    self.test_media_server_connection(&server.config.id).await?;
                    found = true;
                }
            }
            return found.then_some(()).ok_or_else(missing);
        }
        if let Some((_, kind)) = NOTIFICATION_MODULES
            .iter()
            .find(|(module, _)| module.0 == id)
        {
            let channels = self.notification_channels()?;
            let mut enabled = channels
                .iter()
                .filter(|channel| channel.config.enabled && channel.config.kind == *kind)
                .peekable();
            return (enabled.peek().is_some() && enabled.all(|channel| channel.credential_saved))
                .then_some(())
                .ok_or_else(missing);
        }
        Err(AppError::new(
            "module",
            "This module has no connection check.",
        ))
    }

    /// Return daemon runtime summary, recent jobs, and scheduled task statuses.
    pub fn diagnostics_service_status(&self) -> Result<DiagnosticsServiceStatus> {
        let system = summary()?;
        let settings = self.settings()?;
        let mut jobs: Vec<Job> = self.db.list("jobs")?;
        jobs.sort_by(|left, right| right.created_at.cmp(&left.created_at));
        let active_jobs = jobs
            .iter()
            .filter(|job| job.state == "running" || job.state == "queued")
            .count() as u32;

        let backup_state = self.database_backup_state()?;
        let cookiecloud = self.cookiecloud()?;
        let servers = self.media_server_connections()?;
        let sites = self.sites()?;

        let latest_job = |kinds: &[&str]| -> Option<&Job> {
            jobs.iter().find(|job| kinds.contains(&job.kind.as_str()))
        };

        let mut scheduler_jobs = vec![
            ScheduledJobStatus {
                id: "database_backup".to_string(),
                name: "Database Backup".to_string(),
                kind: "service".to_string(),
                status: if backup_state
                    .last_job
                    .as_ref()
                    .is_some_and(|job| job.state == "running")
                {
                    "running".to_string()
                } else if !backup_state.policy.enabled {
                    "disabled".to_string()
                } else if backup_state.error_code.is_some() {
                    "failed".to_string()
                } else {
                    "idle".to_string()
                },
                last_run_at: backup_state.last_job.as_ref().map(|j| j.created_at.clone()),
                next_run_at: backup_state.next_run,
                detail: backup_state.last_job.as_ref().map(|j| j.detail.clone()),
                can_trigger: true,
            },
            ScheduledJobStatus {
                id: "cookiecloud".to_string(),
                name: "CookieCloud Sync".to_string(),
                kind: "service".to_string(),
                status: if latest_job(&["cookiecloud"]).is_some_and(|j| j.state == "running") {
                    "running".to_string()
                } else if !cookiecloud.config.enabled {
                    "disabled".to_string()
                } else if cookiecloud.last_error.is_some() {
                    "failed".to_string()
                } else {
                    "idle".to_string()
                },
                last_run_at: cookiecloud.last_attempt_at,
                next_run_at: None,
                detail: cookiecloud.last_error,
                can_trigger: cookiecloud.config.enabled && cookiecloud.credentials_saved,
            },
            ScheduledJobStatus {
                id: "mediaserver_sync".to_string(),
                name: "Media Server Sync".to_string(),
                kind: "service".to_string(),
                status: if latest_job(&["server_library_sync"])
                    .is_some_and(|j| j.state == "running")
                {
                    "running".to_string()
                } else if servers.iter().any(|s| s.config.enabled)
                    || !settings.media_server_url.trim().is_empty()
                {
                    "idle".to_string()
                } else {
                    "disabled".to_string()
                },
                last_run_at: latest_job(&["server_library_sync"]).map(|j| j.created_at.clone()),
                next_run_at: None,
                detail: latest_job(&["server_library_sync"]).map(|j| j.detail.clone()),
                can_trigger: servers.iter().any(|s| s.config.enabled)
                    || !settings.media_server_url.trim().is_empty(),
            },
            ScheduledJobStatus {
                id: "sitedata_refresh".to_string(),
                name: "Site Statistics Refresh".to_string(),
                kind: "service".to_string(),
                status: if latest_job(&["site_statistics"]).is_some_and(|j| j.state == "running") {
                    "running".to_string()
                } else if sites.iter().any(|s| s.config.enabled) {
                    "idle".to_string()
                } else {
                    "disabled".to_string()
                },
                last_run_at: latest_job(&["site_statistics"]).map(|j| j.created_at.clone()),
                next_run_at: None,
                detail: latest_job(&["site_statistics"]).map(|j| j.detail.clone()),
                can_trigger: sites.iter().any(|s| s.config.enabled),
            },
            ScheduledJobStatus {
                id: "transfer".to_string(),
                name: "Download Post-Processing".to_string(),
                kind: "service".to_string(),
                status: if latest_job(&["organize", "postprocess"])
                    .is_some_and(|j| j.state == "running")
                {
                    "running".to_string()
                } else if settings.postprocessing.enabled {
                    "idle".to_string()
                } else {
                    "disabled".to_string()
                },
                last_run_at: latest_job(&["organize", "postprocess"]).map(|j| j.created_at.clone()),
                next_run_at: None,
                detail: latest_job(&["organize", "postprocess"]).map(|j| j.detail.clone()),
                can_trigger: true,
            },
            ScheduledJobStatus {
                id: "subscribe_search".to_string(),
                name: "Subscription Search".to_string(),
                kind: "service".to_string(),
                status: if latest_job(&["subscription_search"])
                    .is_some_and(|j| j.state == "running")
                {
                    "running".to_string()
                } else {
                    "idle".to_string()
                },
                last_run_at: latest_job(&["subscription_search"]).map(|j| j.created_at.clone()),
                next_run_at: None,
                detail: latest_job(&["subscription_search"]).map(|j| j.detail.clone()),
                can_trigger: true,
            },
        ];

        let workflows = self.workflows()?;
        let runtime = self.workflow_runtime()?;
        for workflow in workflows {
            let state = runtime.iter().find(|item| item.workflow_id == workflow.id);
            let last_run: Option<WorkflowRun> = state
                .and_then(|item| item.last_run_id.as_deref())
                .and_then(|run_id| self.db.get("workflow_runs", run_id).ok().flatten());
            let status = if !workflow.enabled {
                "disabled"
            } else if state.is_some_and(|item| {
                matches!(
                    item.active_state,
                    Some(WorkflowRunState::Running | WorkflowRunState::Queued)
                )
            }) {
                "running"
            } else if last_run
                .as_ref()
                .is_some_and(|run| matches!(run.state, WorkflowRunState::Failed))
            {
                "failed"
            } else {
                "idle"
            };
            scheduler_jobs.push(ScheduledJobStatus {
                id: workflow.id,
                name: workflow.name,
                kind: "workflow".to_string(),
                status: status.to_string(),
                last_run_at: last_run.map(|run| run.created_at),
                next_run_at: state.and_then(|item| item.next_run_at.clone()),
                detail: None,
                can_trigger: workflow.enabled,
            });
        }

        let recent_jobs = jobs.into_iter().take(12).collect();
        Ok(DiagnosticsServiceStatus {
            system,
            active_jobs,
            recent_jobs,
            scheduler_jobs,
        })
    }

    /// Manually trigger a built-in scheduled service or workflow.
    pub async fn run_scheduled_job(
        self: &Arc<Self>,
        id: &str,
    ) -> Result<ScheduledJobTriggerResult> {
        let job_id = match id {
            "database_backup" => Some(self.start_database_backup()?.id),
            "transfer" => {
                self.schedule_postprocessing()?;
                None
            }
            "cookiecloud" => Some(self.start_cookiecloud(true)?.id),
            "mediaserver_sync" => {
                self.start_all_server_library_sync()?;
                None
            }
            "sitedata_refresh" => {
                let selected = self
                    .sites()?
                    .into_iter()
                    .filter(|site| site.config.enabled)
                    .map(|site| site.config.id)
                    .collect();
                Some(self.start_site_statistics(selected)?.id)
            }
            "subscribe_search" => {
                self.run_subscriptions(false).await?;
                None
            }
            other => Some(self.start_workflow(other)?.id),
        };
        Ok(ScheduledJobTriggerResult {
            id: id.to_string(),
            triggered: true,
            job_id,
            message: None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn parses_tracing_lines_and_inherits_continuation_level() {
        let first = parse_log_line(
            1,
            "2026-12-29T10:00:00.123Z WARN moviepilot_core::sites: Rate limit reached",
            "INFO",
        );
        assert_eq!(first.level, "WARN");
        assert_eq!(first.target, "moviepilot_core::sites");
        assert_eq!(first.message, "Rate limit reached");

        let continuation = parse_log_line(2, "  caused by timeout", &first.level);
        assert_eq!(continuation.level, "WARN");
        assert_eq!(continuation.message, "  caused by timeout");
    }

    #[test]
    fn system_logs_filters_and_rejects_path_traversal() {
        let dir = tempdir().unwrap();
        let engine = Engine::open_managed(dir.path()).unwrap();
        let logs_dir = dir.path().join("logs");
        std::fs::create_dir_all(&logs_dir).unwrap();
        std::fs::write(
            logs_dir.join("daemon.2026-12-29.log"),
            concat!(
                "2026-12-29T08:00:00Z INFO moviepilot_core::service: Daemon started\n",
                "2026-12-29T08:01:00Z WARN moviepilot_core::sites: Retry queued\n",
                "2026-12-29T08:02:00Z ERROR moviepilot_core::downloads: Connection refused\n",
            ),
        )
        .unwrap();

        let page = engine
            .system_logs(None, Some("ERROR"), Some("Connection"), Some(50))
            .unwrap();
        assert_eq!(page.files.len(), 1);
        assert_eq!(page.selected_file.as_deref(), Some("daemon.2026-12-29.log"));
        assert_eq!(page.total_matching, 1);
        assert_eq!(page.entries[0].level, "ERROR");

        let err = engine
            .system_logs(Some("../secret.log"), None, None, None)
            .unwrap_err();
        assert_eq!(err.code, "validation");

        let exported = engine.export_system_logs(None, Some("WARN"), None).unwrap();
        assert_eq!(exported.line_count, 1);
        assert!(exported.content.contains("Retry queued"));
    }

    #[test]
    fn network_targets_strip_paths_to_origin() {
        let dir = tempdir().unwrap();
        let engine = Engine::open_managed(dir.path()).unwrap();
        let mut settings = engine.settings().unwrap();
        settings.tmdb_url = "https://api.themoviedb.org/3".to_string();
        settings.prowlarr_url = "http://localhost:9696/api/v1".to_string();
        engine.save_settings(settings).unwrap();

        let targets = engine.network_targets().unwrap();
        let tmdb = targets.iter().find(|t| t.id == "tmdb_api").unwrap();
        assert_eq!(tmdb.address, "https://api.themoviedb.org");
        let prowlarr = targets.iter().find(|t| t.id == "prowlarr").unwrap();
        assert_eq!(prowlarr.address, "http://localhost:9696");
    }

    #[test]
    fn diagnostic_modules_and_service_status_work_on_fresh_engine() {
        let dir = tempdir().unwrap();
        let engine = Engine::open_managed(dir.path()).unwrap();
        let modules = engine.diagnostic_modules().unwrap();
        assert!(modules.iter().any(|m| m.id == "TheMovieDbModule"));
        assert!(modules.iter().any(|m| m.id == "QbittorrentModule"));

        let status = engine.diagnostics_service_status().unwrap();
        assert!(!status.scheduler_jobs.is_empty());
        assert!(status
            .scheduler_jobs
            .iter()
            .any(|j| j.id == "database_backup"));
    }
}
