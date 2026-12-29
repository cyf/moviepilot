//! Conversation actions reuse native metadata, coverage and download services.
use super::{
    config::TelegramConnection,
    conversation::phrase,
    session::{
        DestinationChoice, MusicCandidate, MusicSubscribeTarget, MusicSubscriptionEntry,
        ResourceChoice,
    },
    telegram::TelegramBotCommand,
};
use crate::{
    automation,
    downloads::source,
    filters::rules,
    models::*,
    music::{
        recording_subscriptions::{
            MusicRecordingSubscriptionConfig, MusicRecordingSubscriptionRequest,
        },
        subscriptions::{MusicSubscriptionConfig, MusicSubscriptionRequest},
    },
    providers::CatalogProvider,
    service::{lock, now},
    AppError, Engine, Result,
};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};

fn changed() -> AppError {
    AppError::new(
        "telegram_selection_changed",
        "The reviewed selection changed. Search again and review the new choices.",
    )
}

fn same_resource(choice: &ResourceChoice, release: &Release) -> bool {
    choice.title == release.title
        && choice.indexer == release.indexer
        && choice.size == release.size
}

impl Engine {
    pub(super) async fn telegram_media(&self, query: &str, language: &str) -> Result<Vec<Media>> {
        ResourceQuery::Text {
            query: query.into(),
        }
        .validate()?;
        let recognized = self.recognition_words(&[])?.recognize(query)?;
        let title = if recognized.title.trim().is_empty() {
            query
        } else {
            &recognized.title
        };
        let provider = self.tmdb()?;
        let mut candidates = Vec::new();
        let mut identities = HashSet::new();
        for kind in ["movie", "tv"] {
            if recognized.season.is_some() && kind == "movie" {
                continue;
            }
            let page = provider
                .browse(
                    &BrowseRequest {
                        source: BrowseSource::Search,
                        kind: kind.into(),
                        query: title.into(),
                        year: recognized.year,
                        ..BrowseRequest::default()
                    },
                    language,
                )
                .await?;
            for media in page.items {
                media.require_tmdb()?;
                if media.id == 0 || media.kind != kind || media.title.trim().is_empty() {
                    return Err(AppError::new(
                        "metadata_response",
                        "Metadata search returned an invalid movie or television identity.",
                    ));
                }
                if identities.insert((media.kind.clone(), media.id)) {
                    candidates.push(media);
                }
            }
        }
        candidates.truncate(100);
        Ok(candidates)
    }

    pub(super) async fn telegram_seasons(&self, media: &Media, language: &str) -> Result<Vec<u32>> {
        media.require_tmdb()?;
        if media.kind == "movie" {
            return Ok(Vec::new());
        }
        if media.kind != "tv" {
            return Err(changed());
        }
        let mut seasons: Vec<u32> = if let Some(group) = &media.episode_group {
            self.tmdb()?
                .episode_group(media.id, group, language)
                .await?
                .seasons
                .into_iter()
                .filter(|value| !value.episodes.is_empty())
                .map(|value| value.season)
                .collect()
        } else {
            self.ordered_rich_details(media, language)
                .await?
                .seasons
                .into_iter()
                .filter(|value| value.episode_count > 0)
                .map(|value| value.season)
                .collect()
        };
        seasons.retain(|value| *value <= 99);
        seasons.sort_unstable();
        seasons.dedup();
        if seasons.is_empty() {
            return Err(AppError::new("subscription_metadata", "No available seasons were returned for this title. Check its metadata before subscribing or downloading."));
        }
        Ok(seasons)
    }

    pub(super) fn telegram_subscription(
        &self,
        media: Media,
        season: Option<u32>,
        upgrade: bool,
    ) -> Result<Subscription> {
        media.require_tmdb()?;
        if (media.kind == "tv") != season.is_some() {
            return Err(changed());
        }
        Subscription::from_tmdb_request(media, season, upgrade)
    }

    pub(super) async fn telegram_resources(
        &self,
        media: &Media,
        season: Option<u32>,
        force: bool,
        language: &str,
    ) -> Result<Vec<ResourceChoice>> {
        let sub = self.telegram_subscription(media.clone(), season, false)?;
        let metadata = if let Some(season) = season {
            let ordered = self.ordered_season(media, season, language).await?;
            if ordered.season != season
                || ordered.episodes.is_empty()
                || ordered.episodes.iter().any(|episode| {
                    episode.episode == 0
                        || episode.episode > 999
                        || !episode.air_date.is_empty()
                            && chrono::NaiveDate::parse_from_str(&episode.air_date, "%Y-%m-%d")
                                .is_err()
                })
            {
                return Err(AppError::new("subscription_metadata", "Season metadata has no valid episode coordinates. Refresh it before selecting a resource."));
            }
            Some(SubscriptionMetadata {
                subscription_id: sub.id.clone(),
                season_air_year: crate::subscriptions::progress::season_air_year(
                    &ordered.air_date,
                    ordered
                        .episodes
                        .iter()
                        .map(|episode| (episode.episode, episode.air_date.as_str())),
                ),
                episodes: ordered
                    .episodes
                    .into_iter()
                    .map(|episode| SubscriptionEpisode {
                        episode: episode.episode,
                        air_date: (!episode.air_date.is_empty()).then_some(episode.air_date),
                    })
                    .collect(),
                refreshed_at: Some(now()),
                attempted_at: now(),
                error_code: None,
            })
        } else {
            None
        };
        let mut coverage = self.acquisition_coverage(&sub).await?;
        if let Some(metadata) = &metadata {
            crate::subscriptions::progress::bound_pack_coverage(&sub, metadata, &mut coverage);
        }
        let query = season.map_or_else(
            || media.title.clone(),
            |value| format!("{} S{value:02}", media.title),
        );
        let result = self
            .search_resources_with_query(&ResourceQuery::Text { query })
            .await?;
        if result.searched == 0 {
            return Err(AppError::new(
                "search_configuration",
                "Configure and enable an indexer or site before searching.",
            ));
        }
        if !result.failures.is_empty() || !result.truncated.is_empty() {
            return Err(AppError::new("search_incomplete", "Some sources failed or truncated their results. Test the configured connections and retry the search."));
        }
        let rules = self.release_rules(&[])?;
        let matcher = automation::subscription_matcher(&sub)?;
        let mut candidates = Vec::new();
        for release in result.releases {
            let Some(recognition) = rules.recognize(&release, Some(media), None)? else {
                continue;
            };
            if !matcher.matches_recognized(&release, &recognition)? {
                continue;
            }
            let Some(scope) = crate::subscriptions::progress::tracked_scope(
                &sub,
                metadata.as_ref(),
                &recognition,
            ) else {
                continue;
            };
            if automation::pending_overlap(&sub, &scope, &coverage)
                || !force && !automation::eligible(&sub, &recognition, &scope, &coverage)
            {
                continue;
            }
            candidates.push((release, recognition));
        }
        candidates.sort_by(|(a, ar), (b, br)| {
            rules::rank(br)
                .cmp(&rules::rank(ar))
                .then_with(|| b.seeders.cmp(&a.seeders))
                .then_with(|| a.guid.cmp(&b.guid))
        });
        Ok(candidates
            .into_iter()
            .take(100)
            .map(|(release, _)| ResourceChoice {
                id: release.guid,
                title: release.title,
                indexer: release.indexer,
                size: release.size,
                seeders: release.seeders,
            })
            .collect())
    }

    pub(super) fn telegram_destinations(
        &self,
        release: &ResourceChoice,
        media: &Media,
    ) -> Result<Vec<DestinationChoice>> {
        media.require_tmdb()?;
        let base = self.download_destination(&release.id, None, None)?;
        let policy = self.source_directories(Some(&base.downloader_id))?;
        let classification = crate::classification::evaluate(
            &self.classification_library()?.state.policy,
            media,
            None,
        )?
        .snapshot
        .effective;
        let mut seen = HashSet::new();
        seen.insert(base.requested_directory.clone());
        let mut choices = vec![DestinationChoice {
            name: base.name.clone(),
            directory: None,
            policy_revision: None,
            choice_id: None,
            destination: base.clone(),
        }];
        let mut directories = policy.directories;
        directories.sort_by(|a, b| b.priority.cmp(&a.priority).then_with(|| a.id.cmp(&b.id)));
        for entry in directories {
            if !entry.enabled
                || entry
                    .media_kind
                    .as_ref()
                    .is_some_and(|kind| kind != &media.kind)
                || entry.category_id.as_ref().is_some_and(|id| {
                    classification
                        .as_ref()
                        .is_none_or(|category| &category.category_id != id)
                })
            {
                continue;
            }
            let mut parts = Vec::new();
            if entry.media_kind.is_none() && entry.type_folder {
                parts.push(media.kind.clone());
            }
            if entry.category_id.is_none() && entry.category_folder {
                if let Some(category) = &classification {
                    parts.extend(category.path.iter().cloned());
                }
            }
            let directory = source::joined(&entry.path, &parts);
            crate::downloads::directory::validate(Some(&directory))?;
            let destination = self.download_destination(
                &release.id,
                Some(&base.downloader_id),
                Some(&directory),
            )?;
            if !seen.insert(destination.requested_directory.clone()) {
                continue;
            }
            choices.push(DestinationChoice {
                name: entry.name,
                directory: Some(directory),
                policy_revision: Some(policy.revision.clone()),
                choice_id: Some(entry.id),
                destination,
            });
            if choices.len() == 16 {
                break;
            }
        }
        Ok(choices)
    }

    pub(super) async fn telegram_submit(
        &self,
        connection: &TelegramConnection,
        media: Media,
        season: Option<u32>,
        release: ResourceChoice,
        destination: DestinationChoice,
    ) -> Result<Job> {
        connection.guard(self, || Ok(()))?;
        let media = self.pin_episode_order(&media).await?;
        let language = self.settings()?.language;
        let recognition_rules = self.recognition_words(&[])?.snapshot();
        let fresh = self
            .telegram_resources(&media, season, true, &language)
            .await?;
        if !fresh.iter().any(|value| {
            value.id == release.id
                && value.title == release.title
                && value.indexer == release.indexer
                && value.size == release.size
        }) {
            return Err(changed());
        }
        self.check_recognition_words(&recognition_rules, &[])?;
        let current = self.telegram_destinations(&release, &media)?;
        if !current.iter().any(|choice| {
            choice.choice_id == destination.choice_id
                && choice.policy_revision == destination.policy_revision
                && choice.directory == destination.directory
                && choice.destination.downloader_id == destination.destination.downloader_id
                && choice.destination.fingerprint == destination.destination.fingerprint
        }) {
            return Err(changed());
        }
        let cached = lock(&self.releases)?
            .get(&release.id)
            .cloned()
            .ok_or_else(changed)?;
        // Public handles can be refreshed by concurrent searches. Pin exactly the
        // selected facts without persisting private tracker URLs in the session.
        if !same_resource(&release, &cached.release) {
            return Err(changed());
        }
        connection.guard(self, || Ok(()))?;
        let flag = AtomicBool::new(false);
        let submit = self.submit_telegram_reviewed(
            &release.id,
            media,
            &destination.destination,
            destination.directory.as_deref(),
            crate::downloads::TelegramSubmission {
                connection,
                cancelled: &flag,
                cached,
                directory_policy_revision: destination.policy_revision.as_deref(),
                directory_choice_id: destination.choice_id.as_deref(),
                recognition_rules,
            },
        );
        tokio::pin!(submit);
        let mut interval = tokio::time::interval(Duration::from_millis(50));
        loop {
            tokio::select! {
                result = &mut submit => return result,
                _ = interval.tick() => {
                    if !connection.current(self).unwrap_or(false) { flag.store(true, Ordering::Relaxed); }
                }
            }
        }
    }

    pub(super) fn telegram_create_subscription(
        &self,
        connection: &TelegramConnection,
        subscription: &Subscription,
    ) -> Result<()> {
        automation::validate_subscription(subscription)?;
        if subscription.enabled && subscription.downloader_id.is_some() {
            self.resolve_downloader(subscription.downloader_id.as_deref())?;
        }
        self.validate_category(
            subscription.category_id.as_deref(),
            &subscription.media.kind,
        )?;
        self.release_rules(&subscription.quality.rule_groups)?;
        connection.guard(self, || {
            self.db.create_subscription_if_absent(subscription.clone())
        })?;
        self.import_legacy_acquisitions()?;
        self.import_download_tasks()?;
        self.emit("subscriptions", "Subscription created");
        Ok(())
    }

    /// After automatic resource selection, create a normal subscription when the
    /// accepted download still leaves missing coverage for the reviewed title.
    pub(super) async fn telegram_coverage_incomplete(
        &self,
        media: &Media,
        season: Option<u32>,
        language: &str,
    ) -> Result<bool> {
        let sub = self.telegram_subscription(media.clone(), season, false)?;
        let metadata = if let Some(season) = season {
            let ordered = self.ordered_season(media, season, language).await?;
            if ordered.season != season
                || ordered.episodes.is_empty()
                || ordered.episodes.iter().any(|episode| {
                    episode.episode == 0
                        || episode.episode > 999
                        || !episode.air_date.is_empty()
                            && chrono::NaiveDate::parse_from_str(&episode.air_date, "%Y-%m-%d")
                                .is_err()
                })
            {
                return Ok(true);
            }
            Some(SubscriptionMetadata {
                subscription_id: sub.id.clone(),
                season_air_year: crate::subscriptions::progress::season_air_year(
                    &ordered.air_date,
                    ordered
                        .episodes
                        .iter()
                        .map(|episode| (episode.episode, episode.air_date.as_str())),
                ),
                episodes: ordered
                    .episodes
                    .into_iter()
                    .map(|episode| SubscriptionEpisode {
                        episode: episode.episode,
                        air_date: (!episode.air_date.is_empty()).then_some(episode.air_date),
                    })
                    .collect(),
                refreshed_at: Some(now()),
                attempted_at: now(),
                error_code: None,
            })
        } else {
            None
        };
        let mut coverage = self.acquisition_coverage(&sub).await?;
        if let Some(metadata) = &metadata {
            crate::subscriptions::progress::bound_pack_coverage(&sub, metadata, &mut coverage);
        }
        if media.kind == "movie" {
            return Ok(!coverage.iter().any(|record| {
                record.state == AcquisitionState::Submitted
                    && matches!(
                        record.scope,
                        AcquisitionScope::Movie | AcquisitionScope::Legacy
                    )
            }));
        }
        let Some(metadata) = metadata else {
            return Ok(true);
        };
        let Some(season) = season else {
            return Ok(true);
        };
        Ok(metadata.episodes.iter().any(|episode| {
            let target = AcquisitionScope::Episodes {
                season,
                episodes: vec![episode.episode],
            };
            !coverage.iter().any(|record| {
                record.state == AcquisitionState::Submitted
                    && automation::covers(&record.scope, &target)
            })
        }))
    }

    pub(super) fn telegram_delete_subscription(
        &self,
        connection: &TelegramConnection,
        subscription: &Subscription,
    ) -> Result<()> {
        connection.guard(self, || {
            self.db.remove_subscription_if_current(subscription)
        })?;
        self.emit("subscriptions", "Subscription deleted");
        Ok(())
    }

    pub(super) fn telegram_search_subscription(
        self: &Arc<Self>,
        connection: &TelegramConnection,
        subscription: &Subscription,
    ) -> Result<Job> {
        connection.guard(self, || {
            self.start_subscription_search_reviewed(&subscription.id, &subscription.revision)
        })
    }

    pub(super) async fn telegram_music_search(
        &self,
        query: &str,
        include_albums: bool,
        include_recordings: bool,
    ) -> Result<Vec<MusicCandidate>> {
        let trimmed = query.trim();
        if trimmed.is_empty() || trimmed.len() > 200 {
            return Err(AppError::new(
                "telegram_request",
                "Provide a non-empty music search query.",
            ));
        }
        let mut candidates = Vec::new();
        match (include_albums, include_recordings) {
            (true, true) => {
                let (albums_res, recordings_res) = tokio::join!(
                    self.music_search(trimmed, 1),
                    self.music_recordings(trimmed, 1)
                );
                match (albums_res, recordings_res) {
                    (Err(err), Err(_)) => return Err(err),
                    (albums, recordings) => {
                        if let Ok(page) = albums {
                            for album in page.albums {
                                candidates.push(MusicCandidate::Album(album));
                            }
                        }
                        if let Ok(page) = recordings {
                            for recording in page.recordings {
                                candidates.push(MusicCandidate::Recording(recording));
                            }
                        }
                    }
                }
            }
            (true, false) => {
                let page = self.music_search(trimmed, 1).await?;
                for album in page.albums {
                    candidates.push(MusicCandidate::Album(album));
                }
            }
            (false, true) => {
                let page = self.music_recordings(trimmed, 1).await?;
                for recording in page.recordings {
                    candidates.push(MusicCandidate::Recording(recording));
                }
            }
            (false, false) => {}
        }
        candidates.truncate(100);
        Ok(candidates)
    }

    pub(super) async fn telegram_music_target(
        &self,
        candidate: &MusicCandidate,
    ) -> Result<MusicSubscribeTarget> {
        match candidate {
            MusicCandidate::Album(album) => {
                let target = self
                    .create_music_acquisition_target(&album.id, None)
                    .await?;
                Ok(MusicSubscribeTarget::Album(Box::new(target)))
            }
            MusicCandidate::Recording(recording) => {
                let target = self
                    .music_recording_acquisition_target(&recording.id)
                    .await?;
                Ok(MusicSubscribeTarget::Recording(Box::new(target)))
            }
        }
    }

    pub(super) fn telegram_music_subscribe(
        &self,
        connection: &TelegramConnection,
        target: &MusicSubscribeTarget,
    ) -> Result<String> {
        connection.guard(self, || match target {
            MusicSubscribeTarget::Album(target) => {
                let sub = self.save_music_subscription(MusicSubscriptionRequest {
                    id: None,
                    expected_revision: None,
                    target_id: target.id.clone(),
                    config: MusicSubscriptionConfig {
                        enabled: true,
                        min_seeders: 1,
                        ..Default::default()
                    },
                })?;
                Ok(sub.id)
            }
            MusicSubscribeTarget::Recording(target) => {
                let sub =
                    self.save_music_recording_subscription(MusicRecordingSubscriptionRequest {
                        id: None,
                        expected_revision: None,
                        target_id: target.id.clone(),
                        config: MusicRecordingSubscriptionConfig {
                            enabled: true,
                            min_seeders: 1,
                            ..Default::default()
                        },
                    })?;
                Ok(sub.id)
            }
        })
    }

    pub(super) fn telegram_music_subscriptions(&self) -> Result<Vec<MusicSubscriptionEntry>> {
        let mut entries: Vec<MusicSubscriptionEntry> = self
            .music_subscriptions()?
            .into_iter()
            .map(|sub| MusicSubscriptionEntry::Album(Box::new(sub)))
            .chain(
                self.music_recording_subscriptions()?
                    .into_iter()
                    .map(|sub| MusicSubscriptionEntry::Recording(Box::new(sub))),
            )
            .collect();
        entries.sort_by(|a, b| a.title().cmp(b.title()).then_with(|| a.id().cmp(b.id())));
        entries.truncate(1000);
        Ok(entries)
    }

    pub(super) fn telegram_music_subscription_refresh(
        &self,
        entry: &MusicSubscriptionEntry,
    ) -> Result<Option<MusicSubscriptionEntry>> {
        match entry {
            MusicSubscriptionEntry::Album(sub) => Ok(self
                .music_subscriptions()?
                .into_iter()
                .find(|saved| saved.id == sub.id)
                .map(|saved| MusicSubscriptionEntry::Album(Box::new(saved)))),
            MusicSubscriptionEntry::Recording(sub) => Ok(self
                .music_recording_subscriptions()?
                .into_iter()
                .find(|saved| saved.id == sub.id)
                .map(|saved| MusicSubscriptionEntry::Recording(Box::new(saved)))),
        }
    }

    pub(super) fn telegram_music_subscription_search(
        self: &Arc<Self>,
        connection: &TelegramConnection,
        entry: &MusicSubscriptionEntry,
    ) -> Result<Job> {
        connection.guard(self, || match entry {
            MusicSubscriptionEntry::Album(sub) => self.start_music_subscription_search(&sub.id),
            MusicSubscriptionEntry::Recording(sub) => {
                self.start_music_recording_subscription_search(&sub.id)
            }
        })
    }

    pub(super) fn telegram_music_subscription_delete(
        &self,
        connection: &TelegramConnection,
        entry: &MusicSubscriptionEntry,
    ) -> Result<()> {
        connection.guard(self, || match entry {
            MusicSubscriptionEntry::Album(sub) => {
                self.delete_music_subscription(&sub.id, &sub.revision)
            }
            MusicSubscriptionEntry::Recording(sub) => {
                self.delete_music_recording_subscription(&sub.id, &sub.revision)
            }
        })
    }

    pub(super) fn telegram_music_status(&self, language: &str) -> Result<String> {
        let library = self.music_library(1)?;
        let groups = self.music_library_groups(1)?;
        let album_subs = self.music_subscription_progress()?;
        let recording_subs = self.music_recording_subscription_progresses()?;
        let album_acquisitions = self.music_acquisitions(1)?;
        let recording_acquisitions = self.music_recording_acquisitions(1)?;
        let lines = [
            phrase(language, "Music Status", "音乐状态").to_owned(),
            format!(
                "{}: {} {} · {} {}",
                phrase(language, "Library", "音乐库"),
                library.total,
                phrase(language, "tracks", "首曲目"),
                groups.total,
                phrase(language, "albums", "张专辑")
            ),
            format!(
                "{}: {} · {}: {}",
                phrase(language, "Album subscriptions", "专辑订阅"),
                album_subs.len(),
                phrase(language, "Recording subscriptions", "单曲订阅"),
                recording_subs.len()
            ),
            format!(
                "{}: {} · {}: {}",
                phrase(language, "Album acquisitions", "专辑获取任务"),
                album_acquisitions.total,
                phrase(language, "Recording acquisitions", "单曲获取任务"),
                recording_acquisitions.total
            ),
        ];
        Ok(lines.join("\n"))
    }

    pub(super) async fn telegram_plugin_commands(
        self: &Arc<Self>,
    ) -> Result<Vec<PluginChatCommand>> {
        let mut commands = Vec::new();
        let mut seen = HashSet::new();
        for info in self.plugin_catalog()? {
            if !info.enabled
                || info.error_code.is_some()
                || !info
                    .manifest
                    .as_ref()
                    .is_some_and(|m| m.uses_session() && m.contributions.commands)
            {
                continue;
            }
            let plugin_name = info
                .manifest
                .as_ref()
                .map(|m| m.name.clone())
                .unwrap_or_else(|| info.id.clone());
            if self
                .ensure_python_plugin_initialized(&info.id)
                .await
                .is_err()
            {
                continue;
            }
            let active = matches!(
                self.invoke_plugin(&info.id, "plugin.state", json!({}))
                    .await,
                Ok(Value::Bool(true))
            );
            if !active {
                continue;
            }
            let Ok(Value::Array(items)) = self
                .invoke_plugin(&info.id, "plugin.commands", json!({}))
                .await
            else {
                continue;
            };
            for item in items {
                let Some(raw_cmd) = item.get("cmd").and_then(Value::as_str) else {
                    continue;
                };
                let trimmed = raw_cmd.trim();
                if trimmed.is_empty()
                    || trimmed.len() > 64
                    || trimmed.chars().any(char::is_whitespace)
                {
                    continue;
                }
                let normalized = if trimmed.starts_with('/') {
                    trimmed.to_ascii_lowercase()
                } else {
                    format!("/{}", trimmed.to_ascii_lowercase())
                };
                if is_builtin_command(&normalized) || !seen.insert(normalized.clone()) {
                    continue;
                }
                let event = item
                    .get("event")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned);
                let func = item
                    .get("func")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty() && s.len() <= 256)
                    .map(str::to_owned);
                if event.is_none() && func.is_none() {
                    continue;
                }
                let description = item
                    .get("desc")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .unwrap_or("")
                    .to_owned();
                let data = item.get("data").cloned().unwrap_or_else(|| json!({}));
                commands.push(PluginChatCommand {
                    plugin_id: info.id.clone(),
                    plugin_name: plugin_name.clone(),
                    command: normalized,
                    description,
                    event,
                    func,
                    data,
                });
            }
        }
        Ok(commands)
    }

    pub(super) async fn telegram_dispatch_plugin_command(
        self: &Arc<Self>,
        cmd: &PluginChatCommand,
        args: &str,
        chat_id: &str,
        user_id: &str,
        language: &str,
    ) -> Result<String> {
        let info = self
            .plugin_catalog()?
            .into_iter()
            .find(|p| p.id == cmd.plugin_id)
            .ok_or_else(|| AppError::new("plugin_disabled", "Plugin is not installed."))?;
        if !info.enabled || info.error_code.is_some() {
            return Err(AppError::new(
                "plugin_disabled",
                "Enable the plugin before running its command.",
            ));
        }
        self.ensure_python_plugin_initialized(&cmd.plugin_id)
            .await?;
        let active = matches!(
            self.invoke_plugin(&cmd.plugin_id, "plugin.state", json!({}))
                .await,
            Ok(Value::Bool(true))
        );
        if !active {
            return Err(AppError::new(
                "plugin_disabled",
                "Activate the plugin before running its command.",
            ));
        }
        let mut payload = match &cmd.data {
            Value::Object(map) => map.clone(),
            _ => serde_json::Map::new(),
        };
        payload
            .entry("command".to_string())
            .or_insert_with(|| json!(cmd.command));
        payload
            .entry("args".to_string())
            .or_insert_with(|| json!(args.trim()));
        payload
            .entry("text".to_string())
            .or_insert_with(|| json!(args.trim()));
        payload
            .entry("chat_id".to_string())
            .or_insert_with(|| json!(chat_id));
        payload
            .entry("user_id".to_string())
            .or_insert_with(|| json!(user_id));
        payload
            .entry("channel".to_string())
            .or_insert_with(|| json!("Telegram"));

        let result = if let Some(event) = &cmd.event {
            self.invoke_plugin(
                &cmd.plugin_id,
                "plugin.event",
                json!({
                    "event": event,
                    "data": Value::Object(payload),
                }),
            )
            .await?
        } else if let Some(func) = &cmd.func {
            self.invoke_plugin(
                &cmd.plugin_id,
                "plugin.call",
                json!({
                    "handle": func,
                    "args": [],
                    "kwargs": Value::Object(payload),
                }),
            )
            .await?
        } else {
            return Err(AppError::new(
                "plugin_command",
                "Plugin command has no dispatch target.",
            ));
        };

        let reply = match &result {
            Value::String(text) if !text.trim().is_empty() => text.trim().to_owned(),
            Value::Object(map) => map
                .get("message")
                .or_else(|| map.get("text"))
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned)
                .unwrap_or_else(|| default_plugin_reply(cmd, language)),
            _ => default_plugin_reply(cmd, language),
        };
        Ok(reply)
    }

    pub(super) async fn telegram_bot_commands(self: &Arc<Self>) -> Result<Vec<TelegramBotCommand>> {
        let mut commands = vec![
            TelegramBotCommand {
                command: "help".into(),
                description: "Show available commands".into(),
            },
            TelegramBotCommand {
                command: "search".into(),
                description: "Search movies and TV shows".into(),
            },
            TelegramBotCommand {
                command: "subscribe".into(),
                description: "Subscribe to a movie or TV show".into(),
            },
            TelegramBotCommand {
                command: "upgrade".into(),
                description: "Subscribe with quality upgrades".into(),
            },
            TelegramBotCommand {
                command: "subscribes".into(),
                description: "Manage movie and TV subscriptions".into(),
            },
            TelegramBotCommand {
                command: "downloading".into(),
                description: "View active downloads".into(),
            },
            TelegramBotCommand {
                command: "music_search".into(),
                description: "Search music albums and recordings".into(),
            },
            TelegramBotCommand {
                command: "music_recording".into(),
                description: "Search music recordings".into(),
            },
            TelegramBotCommand {
                command: "music_subscribe".into(),
                description: "Subscribe to an album or recording".into(),
            },
            TelegramBotCommand {
                command: "music_subscribes".into(),
                description: "Manage music subscriptions".into(),
            },
            TelegramBotCommand {
                command: "music_status".into(),
                description: "View music library and subscription status".into(),
            },
            TelegramBotCommand {
                command: "cancel".into(),
                description: "Cancel the current conversation".into(),
            },
        ];
        let mut seen: HashSet<String> = commands.iter().map(|c| c.command.clone()).collect();
        for plugin_cmd in self.telegram_plugin_commands().await? {
            if commands.len() >= 100 {
                break;
            }
            let bare = plugin_cmd.command.trim_start_matches('/').to_owned();
            if bare.is_empty()
                || bare.len() > 32
                || !bare
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
                || !seen.insert(bare.clone())
            {
                continue;
            }
            let desc: String = if plugin_cmd.description.is_empty() {
                plugin_cmd.plugin_name.chars().take(256).collect()
            } else {
                plugin_cmd.description.chars().take(256).collect()
            };
            if desc.is_empty() {
                continue;
            }
            commands.push(TelegramBotCommand {
                command: bare,
                description: desc,
            });
        }
        Ok(commands)
    }
}

#[derive(Debug, Clone)]
pub(super) struct PluginChatCommand {
    pub plugin_id: String,
    pub plugin_name: String,
    pub command: String,
    pub description: String,
    pub event: Option<String>,
    pub func: Option<String>,
    pub data: Value,
}

fn is_builtin_command(command: &str) -> bool {
    matches!(
        command,
        "/help"
            | "/start"
            | "/cancel"
            | "/subscribes"
            | "/downloading"
            | "/search"
            | "/subscribe"
            | "/upgrade"
            | "/noai"
            | "/music_search"
            | "/music"
            | "/music_recording"
            | "/recording"
            | "/music_subscribe"
            | "/music_subscribes"
            | "/music_status"
    )
}

fn default_plugin_reply(cmd: &PluginChatCommand, language: &str) -> String {
    if language.starts_with("zh") {
        format!("已执行 {}（{}）。", cmd.command, cmd.plugin_name)
    } else {
        format!("Executed {} ({}).", cmd.command, cmd.plugin_name)
    }
}
