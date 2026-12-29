use moviepilot_core::{
    models::{LibraryAvailability, PathMapping},
    music::{
        library::{MusicLibraryGroupBasis, MusicLibraryPage},
        processing::MusicProcessingPolicy,
        recognition::MusicBatchRecognitionStatus,
        tagging::MusicTagPolicy,
    },
    vault::Vault,
    AppError, Engine, Result,
};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Duration,
};
use tempfile::{tempdir, TempDir};
use wiremock::{
    matchers::{method, path, query_param},
    Mock, MockServer, ResponseTemplate,
};

const ARTIST_A: &str = "11111111-1111-4111-8111-111111111111";
const ARTIST_B: &str = "22222222-2222-4222-8222-222222222222";
const GROUP_A: &str = "33333333-3333-4333-8333-333333333333";
const GROUP_B: &str = "44444444-4444-4444-8444-444444444444";
const RELEASE_A: &str = "55555555-5555-4555-8555-555555555555";
const RELEASE_B: &str = "66666666-6666-4666-8666-666666666666";
const TRACK_A1: &str = "77777777-7777-4777-8777-777777777771";
const TRACK_A2: &str = "77777777-7777-4777-8777-777777777772";
const TRACK_B1: &str = "88888888-8888-4888-8888-888888888881";
const TRACK_B2: &str = "88888888-8888-4888-8888-888888888882";
const REC_A1: &str = "99999999-9999-4999-8999-999999999991";
const REC_A2: &str = "99999999-9999-4999-8999-999999999992";
const REC_B1: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const REC_B2: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

#[derive(Default)]
struct MemoryVault(Mutex<HashMap<String, String>>);

impl Vault for MemoryVault {
    fn get(&self, key: &str) -> Result<String> {
        self.0
            .lock()
            .unwrap()
            .get(key)
            .cloned()
            .ok_or_else(|| AppError::new("credentials", "Missing fixture credential"))
    }

    fn set(&self, key: &str, value: &str) -> Result<()> {
        self.0.lock().unwrap().insert(key.into(), value.into());
        Ok(())
    }
}

fn tagged_flac(comments: &[String]) -> Vec<u8> {
    let original = include_bytes!("fixtures/audio/flac-16-44100.flac");
    let mut offset = 4;
    loop {
        let length = u32::from_be_bytes([
            0,
            original[offset + 1],
            original[offset + 2],
            original[offset + 3],
        ]) as usize;
        let end = offset + 4 + length;
        if original[offset] & 0x7f == 4 {
            let vendor = b"MoviePilot watched grouping";
            let mut body = (vendor.len() as u32).to_le_bytes().to_vec();
            body.extend_from_slice(vendor);
            body.extend_from_slice(&(comments.len() as u32).to_le_bytes());
            for comment in comments {
                body.extend_from_slice(&(comment.len() as u32).to_le_bytes());
                body.extend_from_slice(comment.as_bytes());
            }
            let mut output = original[..offset + 1].to_vec();
            output.extend_from_slice(&(body.len() as u32).to_be_bytes()[1..]);
            output.extend(body);
            output.extend_from_slice(&original[end..]);
            return output;
        }
        assert_eq!(original[offset] & 0x80, 0, "fixture lacks Vorbis comments");
        offset = end;
    }
}

fn release_json(
    release_id: &str,
    group_id: &str,
    artist_id: &str,
    artist_name: &str,
    album_title: &str,
    media: Vec<Value>,
) -> Value {
    let credits = json!([{"name": artist_name, "artist": {"id": artist_id, "name": artist_name}}]);
    json!({
        "id": release_id,
        "title": album_title,
        "status": "Official",
        "date": "2026-01-02",
        "release-group": {
            "id": group_id,
            "title": album_title,
            "primary-type": "Album",
            "first-release-date": "2026-01-02",
            "artist-credit": credits,
        },
        "artist-credit": credits,
        "media": media,
    })
}

struct WatchedHarness {
    _root: TempDir,
    watched: PathBuf,
    destination: PathBuf,
    server: MockServer,
    engine: Arc<Engine>,
}

impl WatchedHarness {
    async fn new() -> Self {
        let root = tempdir().unwrap();
        let watched = root.path().join("watched");
        let destination = root.path().join("library");
        fs::create_dir_all(&watched).unwrap();
        fs::create_dir_all(&destination).unwrap();
        let server = MockServer::start().await;
        let vault = Arc::new(MemoryVault::default());
        let engine = Engine::with_vault(&root.path().join("profile"), vault).unwrap();
        let mut settings = engine.settings().unwrap();
        settings.musicbrainz_url = format!("{}/ws/2", server.uri());
        settings.download_directory = Some("/remote/watched".into());
        settings.path_mappings = vec![PathMapping {
            remote: "/remote/watched".into(),
            local: watched.to_string_lossy().into_owned(),
        }];
        engine.save_settings(settings).unwrap();
        Self {
            _root: root,
            watched,
            destination,
            server,
            engine,
        }
    }

    fn enable_policy(&self) {
        let current = self.engine.music_processing_policy().unwrap();
        self.engine
            .save_music_processing_policy(
                MusicProcessingPolicy {
                    enabled: true,
                    source_roots: vec![self.watched.to_string_lossy().into_owned()],
                    destination_root: self.destination.to_string_lossy().into_owned(),
                    template: "{{album_artist}}/{{album}}/{{track}} - {{title}}{{fileExt}}".into(),
                    include_companions: false,
                    tag_policy: MusicTagPolicy::Skip,
                    refresh_media_servers: false,
                },
                &current.revision,
            )
            .unwrap();
    }

    async fn scan(&self) -> MusicLibraryPage {
        let job = self
            .engine
            .scan_music_library(self.watched.to_str().unwrap())
            .await
            .unwrap();
        tokio::time::timeout(Duration::from_secs(10), async {
            loop {
                let page = self.engine.music_library(1).unwrap();
                if page
                    .scan
                    .as_ref()
                    .is_some_and(|scan| scan.id == job.id && scan.state == "completed")
                {
                    return page;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        })
        .await
        .expect("music scan did not complete")
    }

    async fn reconcile_all(&self) {
        tokio::time::timeout(Duration::from_secs(30), async {
            loop {
                let busy = self
                    .engine
                    .music_batch_recognitions(1)
                    .unwrap()
                    .items
                    .iter()
                    .any(|run| run.status == MusicBatchRecognitionStatus::Running);
                if busy {
                    tokio::time::sleep(Duration::from_millis(25)).await;
                    continue;
                }
                let active = self.engine.reconcile_watched_music().await.unwrap();
                if !active {
                    let still_busy = self
                        .engine
                        .music_batch_recognitions(1)
                        .unwrap()
                        .items
                        .iter()
                        .any(|run| run.status == MusicBatchRecognitionStatus::Running);
                    if !still_busy {
                        break;
                    }
                }
                tokio::time::sleep(Duration::from_millis(25)).await;
            }
        })
        .await
        .expect("watched reconciliation did not settle");
    }
}

async fn mount_release(server: &MockServer, release_id: &str, body: Value) {
    Mock::given(method("GET"))
        .and(path(format!("/ws/2/release/{release_id}")))
        .respond_with(ResponseTemplate::new(200).set_body_json(body))
        .mount(server)
        .await;
}

#[tokio::test]
async fn mixed_watched_folder_partitions_multiple_albums_without_merging_or_inventing_metadata() {
    let h = WatchedHarness::new().await;
    let mixed = h.watched.join("mixed");
    fs::create_dir_all(&mixed).unwrap();

    // Album A: explicit MusicBrainz ReleaseId
    for (idx, title) in ["Alpha One", "Alpha Two"].iter().enumerate() {
        fs::write(
            mixed.join(format!("a{}.flac", idx + 1)),
            tagged_flac(&[
                format!("TITLE={title}"),
                "ALBUM=Album Alpha".into(),
                "ARTIST=Artist Alpha".into(),
                "ALBUMARTIST=Artist Alpha".into(),
                format!("TRACKNUMBER={}", idx + 1),
                "DISCNUMBER=1".into(),
                format!("MUSICBRAINZ_ALBUMID={RELEASE_A}"),
                format!("MUSICBRAINZ_RELEASEGROUPID={GROUP_A}"),
            ]),
        )
        .unwrap();
    }

    // Album B: tags only (no ReleaseId)
    for (idx, title) in ["Beta One", "Beta Two"].iter().enumerate() {
        fs::write(
            mixed.join(format!("b{}.flac", idx + 1)),
            tagged_flac(&[
                format!("TITLE={title}"),
                "ALBUM=Album Beta".into(),
                "ARTIST=Artist Beta".into(),
                "ALBUMARTIST=Artist Beta".into(),
                format!("TRACKNUMBER={}", idx + 1),
                "DISCNUMBER=1".into(),
            ]),
        )
        .unwrap();
    }

    // Unrelated track sharing Album="Album Alpha" but with a different Artist and no AlbumArtist/ReleaseId.
    // Must NOT borrow AlbumArtist from Album A or merge into Album A.
    let unrelated = mixed.join("unrelated.flac");
    let unrelated_bytes = tagged_flac(&[
        "TITLE=Gamma One".into(),
        "ALBUM=Album Alpha".into(),
        "ARTIST=Artist Gamma".into(),
        "TRACKNUMBER=1".into(),
    ]);
    fs::write(&unrelated, &unrelated_bytes).unwrap();

    mount_release(
        &h.server,
        RELEASE_A,
        release_json(
            RELEASE_A,
            GROUP_A,
            ARTIST_A,
            "Artist Alpha",
            "Album Alpha",
            vec![json!({
                "position": 1,
                "format": "CD",
                "track-count": 2,
                "tracks": [
                    {"id": TRACK_A1, "position": 1, "number": "1", "title": "Alpha One", "length": 1500, "recording": {"id": REC_A1}},
                    {"id": TRACK_A2, "position": 2, "number": "2", "title": "Alpha Two", "length": 1500, "recording": {"id": REC_A2}},
                ]
            })],
        ),
    )
    .await;

    Mock::given(method("GET"))
        .and(path("/ws/2/release"))
        .and(query_param(
            "query",
            "release:\"Album Beta\" AND artist:\"Artist Beta\"",
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "count": 1,
            "releases": [{"id": RELEASE_B, "score": 100}]
        })))
        .mount(&h.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/ws/2/release"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"count": 0, "releases": []})))
        .mount(&h.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/ws/2/recording"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({"count": 0, "recordings": []})),
        )
        .mount(&h.server)
        .await;
    mount_release(
        &h.server,
        RELEASE_B,
        release_json(
            RELEASE_B,
            GROUP_B,
            ARTIST_B,
            "Artist Beta",
            "Album Beta",
            vec![json!({
                "position": 1,
                "format": "CD",
                "track-count": 2,
                "tracks": [
                    {"id": TRACK_B1, "position": 1, "number": "1", "title": "Beta One", "length": 1500, "recording": {"id": REC_B1}},
                    {"id": TRACK_B2, "position": 2, "number": "2", "title": "Beta Two", "length": 1500, "recording": {"id": REC_B2}},
                ]
            })],
        ),
    )
    .await;

    h.scan().await;
    h.enable_policy();
    h.engine
        .save_music_library_watch_options(true, Some(true), Some(true))
        .unwrap();

    h.reconcile_all().await;

    let runs = h.engine.music_batch_recognitions(1).unwrap().items;
    let matched_releases: Vec<_> = runs
        .iter()
        .filter(|run| run.status == MusicBatchRecognitionStatus::Matched)
        .filter_map(|run| run.selected.as_ref().map(|s| s.release.id.as_str()))
        .collect();
    assert!(matched_releases.contains(&RELEASE_A));
    assert!(matched_releases.contains(&RELEASE_B));

    assert!(h
        .destination
        .join("Artist Alpha/Album Alpha/01 - Alpha One.flac")
        .is_file());
    assert!(h
        .destination
        .join("Artist Alpha/Album Alpha/02 - Alpha Two.flac")
        .is_file());
    assert!(h
        .destination
        .join("Artist Beta/Album Beta/01 - Beta One.flac")
        .is_file());
    assert!(h
        .destination
        .join("Artist Beta/Album Beta/02 - Beta Two.flac")
        .is_file());
    assert!(!h
        .destination
        .join("Artist Alpha/Album Alpha/01 - Gamma One.flac")
        .exists());
    assert_eq!(fs::read(&unrelated).unwrap(), unrelated_bytes);
}

#[tokio::test]
async fn mixed_watched_folder_groups_multidisc_album_and_holds_conflicting_disc_totals_for_review()
{
    let h = WatchedHarness::new().await;
    let multi = h.watched.join("Double Album");
    fs::create_dir_all(multi.join("Disc 1")).unwrap();
    fs::create_dir_all(multi.join("Disc 2")).unwrap();

    fs::write(
        multi.join("Disc 1/01.flac"),
        tagged_flac(&[
            "TITLE=Alpha One".into(),
            "ALBUM=Double Album".into(),
            "ARTIST=Artist Alpha".into(),
            "ALBUMARTIST=Artist Alpha".into(),
            "TRACKNUMBER=1".into(),
            "DISCNUMBER=1".into(),
            "DISCTOTAL=2".into(),
        ]),
    )
    .unwrap();
    fs::write(
        multi.join("Disc 2/01.flac"),
        tagged_flac(&[
            "TITLE=Alpha Two".into(),
            "ALBUM=Double Album".into(),
            "ARTIST=Artist Alpha".into(),
            "ALBUMARTIST=Artist Alpha".into(),
            "TRACKNUMBER=1".into(),
            "DISCNUMBER=2".into(),
            "DISCTOTAL=2".into(),
        ]),
    )
    .unwrap();

    // Conflicting DiscTotal in mixed folder must be held for review, never auto-recognized.
    let conflict_dir = h.watched.join("mixed_conflict");
    fs::create_dir_all(&conflict_dir).unwrap();
    fs::write(
        conflict_dir.join("01.flac"),
        tagged_flac(&[
            "TITLE=Beta One".into(),
            "ALBUM=Ambiguous Edition".into(),
            "ARTIST=Artist Beta".into(),
            "ALBUMARTIST=Artist Beta".into(),
            "TRACKNUMBER=1".into(),
            "DISCNUMBER=1".into(),
            "DISCTOTAL=1".into(),
        ]),
    )
    .unwrap();
    fs::write(
        conflict_dir.join("02.flac"),
        tagged_flac(&[
            "TITLE=Beta Two".into(),
            "ALBUM=Ambiguous Edition".into(),
            "ARTIST=Artist Beta".into(),
            "ALBUMARTIST=Artist Beta".into(),
            "TRACKNUMBER=2".into(),
            "DISCNUMBER=1".into(),
            "DISCTOTAL=2".into(),
        ]),
    )
    .unwrap();

    Mock::given(method("GET"))
        .and(path("/ws/2/release"))
        .and(query_param(
            "query",
            "release:\"Double Album\" AND artist:\"Artist Alpha\"",
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "count": 1,
            "releases": [{"id": RELEASE_A, "score": 100}]
        })))
        .mount(&h.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/ws/2/release"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"count": 0, "releases": []})))
        .mount(&h.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/ws/2/recording"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({"count": 0, "recordings": []})),
        )
        .mount(&h.server)
        .await;
    mount_release(
        &h.server,
        RELEASE_A,
        release_json(
            RELEASE_A,
            GROUP_A,
            ARTIST_A,
            "Artist Alpha",
            "Double Album",
            vec![
                json!({
                    "position": 1,
                    "format": "CD",
                    "track-count": 1,
                    "tracks": [
                        {"id": TRACK_A1, "position": 1, "number": "1", "title": "Alpha One", "length": 1500, "recording": {"id": REC_A1}},
                    ]
                }),
                json!({
                    "position": 2,
                    "format": "CD",
                    "track-count": 1,
                    "tracks": [
                        {"id": TRACK_A2, "position": 1, "number": "1", "title": "Alpha Two", "length": 1500, "recording": {"id": REC_A2}},
                    ]
                }),
            ],
        ),
    )
    .await;

    h.scan().await;
    h.enable_policy();
    h.engine
        .save_music_library_watch_options(true, Some(true), Some(true))
        .unwrap();
    h.reconcile_all().await;

    let runs = h.engine.music_batch_recognitions(1).unwrap().items;
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].status, MusicBatchRecognitionStatus::Matched);
    assert_eq!(runs[0].files.len(), 2);
}

#[tokio::test]
async fn mixed_watched_folder_isolates_conflicting_tracks_for_review_without_blocking_clean_albums()
{
    let h = WatchedHarness::new().await;
    let mixed = h.watched.join("mixed");
    fs::create_dir_all(&mixed).unwrap();

    // Clean Album A
    for (idx, title) in ["Alpha One", "Alpha Two"].iter().enumerate() {
        fs::write(
            mixed.join(format!("a{}.flac", idx + 1)),
            tagged_flac(&[
                format!("TITLE={title}"),
                "ALBUM=Album Alpha".into(),
                "ARTIST=Artist Alpha".into(),
                "ALBUMARTIST=Artist Alpha".into(),
                format!("TRACKNUMBER={}", idx + 1),
                "DISCNUMBER=1".into(),
                format!("MUSICBRAINZ_ALBUMID={RELEASE_A}"),
            ]),
        )
        .unwrap();
    }

    // Conflicting ReleaseId track claiming the same Album="Album Alpha"
    fs::write(
        mixed.join("conflict_release.flac"),
        tagged_flac(&[
            "TITLE=Conflicting".into(),
            "ALBUM=Album Alpha".into(),
            "ARTIST=Artist Alpha".into(),
            "ALBUMARTIST=Artist Alpha".into(),
            "TRACKNUMBER=3".into(),
            format!("MUSICBRAINZ_ALBUMID={RELEASE_A}"),
            format!("MUSICBRAINZ_ALBUMID={RELEASE_B}"),
        ]),
    )
    .unwrap();

    // Duplicate track/disc position in the same folder
    for name in ["dup1.flac", "dup2.flac"] {
        fs::write(
            mixed.join(name),
            tagged_flac(&[
                "TITLE=Duplicate".into(),
                "ALBUM=Duplicate Album".into(),
                "ARTIST=Artist Beta".into(),
                "ALBUMARTIST=Artist Beta".into(),
                "TRACKNUMBER=1".into(),
                "DISCNUMBER=1".into(),
            ]),
        )
        .unwrap();
    }

    // Missing Album tag
    fs::write(
        mixed.join("no_album.flac"),
        tagged_flac(&["TITLE=Orphan".into(), "ARTIST=Artist Beta".into()]),
    )
    .unwrap();

    mount_release(
        &h.server,
        RELEASE_A,
        release_json(
            RELEASE_A,
            GROUP_A,
            ARTIST_A,
            "Artist Alpha",
            "Album Alpha",
            vec![json!({
                "position": 1,
                "format": "CD",
                "track-count": 2,
                "tracks": [
                    {"id": TRACK_A1, "position": 1, "number": "1", "title": "Alpha One", "length": 1500, "recording": {"id": REC_A1}},
                    {"id": TRACK_A2, "position": 2, "number": "2", "title": "Alpha Two", "length": 1500, "recording": {"id": REC_A2}},
                ]
            })],
        ),
    )
    .await;

    h.scan().await;
    let groups = h.engine.music_library_groups(1).unwrap();
    assert!(groups.items.iter().any(|group| {
        group.basis == MusicLibraryGroupBasis::Tags
            && group.title.as_deref() == Some("Album Alpha")
            && group.file_ids.len() == 2
            && group.blocked == 0
    }));
    assert!(groups.items.iter().any(|group| {
        group.basis == MusicLibraryGroupBasis::Directory
            && group.blocked > 0
            && group.file_ids.is_empty()
    }));

    h.enable_policy();
    h.engine
        .save_music_library_watch_options(true, Some(true), Some(true))
        .unwrap();
    h.reconcile_all().await;

    let runs = h.engine.music_batch_recognitions(1).unwrap().items;
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].status, MusicBatchRecognitionStatus::Matched);
    assert_eq!(runs[0].files.len(), 2);
}

#[tokio::test]
async fn mixed_watched_folder_respects_cue_sheet_boundaries() {
    let h = WatchedHarness::new().await;
    let cue_album = h.watched.join("cue_album");
    let invalid_cue = h.watched.join("bad_cue");
    fs::create_dir_all(&cue_album).unwrap();
    fs::create_dir_all(&invalid_cue).unwrap();

    // Split CUE album: album tags come from the CUE sheet, not embedded FLAC tags.
    fs::write(
        cue_album.join("01.flac"),
        tagged_flac(&["CUSTOM_PRESERVE=cue1".into()]),
    )
    .unwrap();
    fs::write(
        cue_album.join("02.flac"),
        tagged_flac(&["CUSTOM_PRESERVE=cue2".into()]),
    )
    .unwrap();
    fs::write(
        cue_album.join("album.cue"),
        concat!(
            "PERFORMER \"Artist Alpha\"\n",
            "TITLE \"Cue Album\"\n",
            "FILE \"01.flac\" WAVE\n",
            "  TRACK 01 AUDIO\n",
            "    TITLE \"Alpha One\"\n",
            "    INDEX 01 00:00:00\n",
            "FILE \"02.flac\" WAVE\n",
            "  TRACK 02 AUDIO\n",
            "    TITLE \"Alpha Two\"\n",
            "    INDEX 01 00:00:00\n",
        ),
    )
    .unwrap();

    // Directory with an invalid CUE must block automatic recognition there.
    fs::write(
        invalid_cue.join("01.flac"),
        tagged_flac(&[
            "TITLE=Beta One".into(),
            "ALBUM=Album Beta".into(),
            "ARTIST=Artist Beta".into(),
            "ALBUMARTIST=Artist Beta".into(),
        ]),
    )
    .unwrap();
    fs::write(
        invalid_cue.join("02.flac"),
        tagged_flac(&[
            "TITLE=Beta Two".into(),
            "ALBUM=Album Beta".into(),
            "ARTIST=Artist Beta".into(),
            "ALBUMARTIST=Artist Beta".into(),
        ]),
    )
    .unwrap();
    fs::write(invalid_cue.join("broken.cue"), "NOT A VALID CUE SHEET\n").unwrap();

    Mock::given(method("GET"))
        .and(path("/ws/2/release"))
        .and(query_param(
            "query",
            "release:\"Cue Album\" AND artist:\"Artist Alpha\"",
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "count": 1,
            "releases": [{"id": RELEASE_A, "score": 100}]
        })))
        .mount(&h.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/ws/2/release"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({"count": 0, "releases": []})))
        .mount(&h.server)
        .await;
    Mock::given(method("GET"))
        .and(path("/ws/2/recording"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({"count": 0, "recordings": []})),
        )
        .mount(&h.server)
        .await;
    mount_release(
        &h.server,
        RELEASE_A,
        release_json(
            RELEASE_A,
            GROUP_A,
            ARTIST_A,
            "Artist Alpha",
            "Cue Album",
            vec![json!({
                "position": 1,
                "format": "CD",
                "track-count": 2,
                "tracks": [
                    {"id": TRACK_A1, "position": 1, "number": "1", "title": "Alpha One", "length": 1500, "recording": {"id": REC_A1}},
                    {"id": TRACK_A2, "position": 2, "number": "2", "title": "Alpha Two", "length": 1500, "recording": {"id": REC_A2}},
                ]
            })],
        ),
    )
    .await;

    h.scan().await;
    h.engine
        .save_music_library_watch_options(true, Some(true), Some(false))
        .unwrap();
    h.reconcile_all().await;

    let runs = h.engine.music_batch_recognitions(1).unwrap().items;
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].status, MusicBatchRecognitionStatus::Matched);
    assert_eq!(runs[0].selected.as_ref().unwrap().release.id, RELEASE_A);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn incremental_watcher_reconciliation_updates_groups_on_add_and_remove() {
    let h = WatchedHarness::new().await;
    mount_release(
        &h.server,
        RELEASE_A,
        release_json(
            RELEASE_A,
            GROUP_A,
            ARTIST_A,
            "Artist Alpha",
            "Album Alpha",
            vec![json!({
                "position": 1,
                "format": "CD",
                "track-count": 2,
                "tracks": [
                    {"id": TRACK_A1, "position": 1, "number": "1", "title": "Alpha One", "length": 1500, "recording": {"id": REC_A1}},
                    {"id": TRACK_A2, "position": 2, "number": "2", "title": "Alpha Two", "length": 1500, "recording": {"id": REC_A2}},
                ]
            })],
        ),
    )
    .await;
    mount_release(
        &h.server,
        RELEASE_B,
        release_json(
            RELEASE_B,
            GROUP_B,
            ARTIST_B,
            "Artist Beta",
            "Album Beta",
            vec![json!({
                "position": 1,
                "format": "CD",
                "track-count": 2,
                "tracks": [
                    {"id": TRACK_B1, "position": 1, "number": "1", "title": "Beta One", "length": 1500, "recording": {"id": REC_B1}},
                    {"id": TRACK_B2, "position": 2, "number": "2", "title": "Beta Two", "length": 1500, "recording": {"id": REC_B2}},
                ]
            })],
        ),
    )
    .await;

    h.scan().await;
    h.engine
        .save_music_library_watch_options(true, Some(true), Some(false))
        .unwrap();
    let watched = h.engine.clone();
    let worker = tokio::spawn(async move { watched.run_music_library_watcher().await });

    let mixed = h.watched.join("mixed");
    fs::create_dir_all(&mixed).unwrap();
    for (idx, title) in ["Alpha One", "Alpha Two"].iter().enumerate() {
        fs::write(
            mixed.join(format!("a{}.flac", idx + 1)),
            tagged_flac(&[
                format!("TITLE={title}"),
                "ALBUM=Album Alpha".into(),
                "ARTIST=Artist Alpha".into(),
                "ALBUMARTIST=Artist Alpha".into(),
                format!("TRACKNUMBER={}", idx + 1),
                format!("MUSICBRAINZ_ALBUMID={RELEASE_A}"),
            ]),
        )
        .unwrap();
    }

    tokio::time::timeout(Duration::from_secs(8), async {
        loop {
            if h.engine
                .music_library(1)
                .unwrap()
                .files
                .iter()
                .filter(|f| f.availability == LibraryAvailability::Present)
                .count()
                == 2
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("initial watched album was not scanned");

    // Allow notify's 750ms coalesce window to settle so a trailing filesystem
    // event does not start a concurrent scan mid-recognition.
    tokio::time::sleep(Duration::from_millis(900)).await;
    h.reconcile_all().await;
    assert_eq!(h.engine.music_batch_recognitions(1).unwrap().total, 1);

    // Incrementally add Album B into the same mixed watched folder.
    let b2 = mixed.join("b2.flac");
    for (idx, title) in ["Beta One", "Beta Two"].iter().enumerate() {
        fs::write(
            mixed.join(format!("b{}.flac", idx + 1)),
            tagged_flac(&[
                format!("TITLE={title}"),
                "ALBUM=Album Beta".into(),
                "ARTIST=Artist Beta".into(),
                "ALBUMARTIST=Artist Beta".into(),
                format!("TRACKNUMBER={}", idx + 1),
                format!("MUSICBRAINZ_ALBUMID={RELEASE_B}"),
            ]),
        )
        .unwrap();
    }

    tokio::time::timeout(Duration::from_secs(8), async {
        loop {
            if h.engine
                .music_library(1)
                .unwrap()
                .files
                .iter()
                .filter(|f| f.availability == LibraryAvailability::Present)
                .count()
                == 4
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("added watched album was not scanned");

    // Allow notify's 750ms coalesce window to settle before reconciling Album B.
    tokio::time::sleep(Duration::from_millis(900)).await;
    h.reconcile_all().await;
    let runs = h.engine.music_batch_recognitions(1).unwrap();
    assert_eq!(runs.total, 2);
    assert!(
        runs.items
            .iter()
            .all(|run| run.status == MusicBatchRecognitionStatus::Matched),
        "unexpected runs: {:#?}",
        runs.items
            .iter()
            .map(|r| (&r.id, r.status, &r.error_code, r.files.len()))
            .collect::<Vec<_>>()
    );

    // Remove one file from Album B and verify watcher marks it Missing and updates groups.
    let b2_key = fs::canonicalize(&b2)
        .unwrap()
        .to_string_lossy()
        .into_owned();
    fs::remove_file(&b2).unwrap();
    tokio::time::timeout(Duration::from_secs(8), async {
        loop {
            if h.engine
                .music_library(1)
                .unwrap()
                .files
                .iter()
                .any(|f| f.path == b2_key && f.availability == LibraryAvailability::Missing)
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("removed watched file was not reconciled");

    let groups = h.engine.music_library_groups(1).unwrap();
    let beta_group = groups
        .items
        .iter()
        .find(|g| g.title.as_deref() == Some("Album Beta"))
        .unwrap();
    assert_eq!(beta_group.total, 1);

    assert!(!h.engine.set_music_library_watching(false).unwrap().watching);
    worker.abort();
    assert!(worker.await.unwrap_err().is_cancelled());
}
