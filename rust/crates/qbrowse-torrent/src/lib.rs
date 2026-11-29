use anyhow::{anyhow, Result};
use librqbit::api::{Api, ApiTorrentListOpts, TorrentDetailsResponse, TorrentIdOrHash};
use librqbit::{AddTorrent, AddTorrentOptions, Session, SessionOptions, SessionPersistenceConfig};
use serde::Serialize;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;

pub fn ping() -> &'static str {
    "qbrowse-torrent"
}

#[derive(Debug, Clone, Serialize)]
pub struct TorrentFileView {
    pub index: usize,
    pub name: String,
    pub length: u64,
    pub progress_bytes: u64,
    pub included: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct TorrentItemView {
    pub id: u32,
    pub info_hash: String,
    pub name: String,
    pub output_folder: String,
    pub state: String,
    pub paused: bool,
    pub finished: bool,
    pub progress_bytes: u64,
    pub total_bytes: u64,
    pub uploaded_bytes: u64,
    pub download_speed_bps: u64,
    pub upload_speed_bps: u64,
    pub eta_seconds: Option<u64>,
    pub peers_live: u32,
    pub peers_seen: u32,
    pub error: Option<String>,
    pub files: Vec<TorrentFileView>,
}

pub struct TorrentEngine {
    session: Arc<Session>,
    api: Api,
}

impl TorrentEngine {
    pub async fn new(default_output_folder: PathBuf, persistence_folder: PathBuf) -> Result<Self> {
        std::fs::create_dir_all(&default_output_folder)?;
        std::fs::create_dir_all(&persistence_folder)?;

        let opts = SessionOptions {
            fastresume: true,
            persistence: Some(SessionPersistenceConfig::Json {
                folder: Some(persistence_folder),
            }),
            concurrent_init_limit: Some(4),
            ..Default::default()
        };

        let session = Session::new_with_opts(default_output_folder, opts).await?;
        let api = Api::new(session.clone(), None);
        Ok(Self { session, api })
    }

    fn map_details(&self, details: TorrentDetailsResponse) -> TorrentItemView {
        let id = details.id.unwrap_or(0) as u32;
        let stats = details.stats.as_ref();
        let finished = stats.map(|s| s.finished).unwrap_or(false);
        let raw_state = stats
            .map(|s| s.state.to_string().to_lowercase())
            .unwrap_or_else(|| "initializing".to_string());

        let paused = raw_state.contains("paused");
        let has_error = raw_state.contains("error") || stats.and_then(|s| s.error.as_ref()).is_some();

        let state = if has_error {
            "error".to_string()
        } else if paused && finished {
            "completed".to_string()
        } else if paused {
            "paused".to_string()
        } else if finished {
            "seeding".to_string()
        } else if raw_state.contains("initializing") {
            "initializing".to_string()
        } else {
            "downloading".to_string()
        };

        let progress_bytes = stats.map(|s| s.progress_bytes).unwrap_or(0);
        let total_bytes = stats.map(|s| s.total_bytes).unwrap_or(0);
        let uploaded_bytes = stats.map(|s| s.uploaded_bytes).unwrap_or(0);
        let live = stats.and_then(|s| s.live.as_ref());
        let download_speed_bps = live.map(|l| l.download_speed.as_bytes()).unwrap_or(0);
        let upload_speed_bps = live.map(|l| l.upload_speed.as_bytes()).unwrap_or(0);
        let peers_live = live.map(|l| l.snapshot.peer_stats.live).unwrap_or(0);
        let peers_seen = live.map(|l| l.snapshot.peer_stats.seen).unwrap_or(0);

        let eta_seconds = if !finished && download_speed_bps > 0 && total_bytes > progress_bytes {
            Some((total_bytes - progress_bytes) / download_speed_bps)
        } else {
            None
        };

        let file_progress = stats.map(|s| s.file_progress.as_slice()).unwrap_or(&[]);
        let files = details
            .files
            .unwrap_or_default()
            .into_iter()
            .enumerate()
            .map(|(idx, f)| TorrentFileView {
                index: idx,
                name: f.name,
                length: f.length,
                progress_bytes: file_progress.get(idx).copied().unwrap_or(0),
                included: f.included,
            })
            .collect();

        TorrentItemView {
            id,
            info_hash: details.info_hash,
            name: details
                .name
                .filter(|n| !n.trim().is_empty())
                .unwrap_or_else(|| "Fetching torrent metadata...".to_string()),
            output_folder: details.output_folder,
            state,
            paused,
            finished,
            progress_bytes,
            total_bytes,
            uploaded_bytes,
            download_speed_bps,
            upload_speed_bps,
            eta_seconds,
            peers_live,
            peers_seen,
            error: stats.and_then(|s| s.error.clone()),
            files,
        }
    }

    pub async fn add_magnet(
        &self,
        uri: &str,
        output_folder: Option<String>,
        only_files: Option<Vec<usize>>,
        paused: bool,
    ) -> Result<TorrentItemView> {
        let trimmed = uri.trim();
        if !trimmed.to_lowercase().starts_with("magnet:") {
            return Err(anyhow!("Invalid magnet URI"));
        }
        let opts = AddTorrentOptions {
            paused,
            only_files,
            overwrite: true,
            output_folder,
            ..Default::default()
        };
        let resp = self
            .api
            .api_add_torrent(AddTorrent::from_url(trimmed), Some(opts))
            .await?;
        if let Some(id) = resp.id {
            if let Ok(full) = self.api.api_torrent_details(TorrentIdOrHash::Id(id)) {
                return Ok(self.map_details(full));
            }
        }
        Ok(self.map_details(resp.details))
    }

    pub async fn add_torrent_file(
        &self,
        file_path: &Path,
        output_folder: Option<String>,
        only_files: Option<Vec<usize>>,
        paused: bool,
    ) -> Result<TorrentItemView> {
        let bytes = tokio::fs::read(file_path).await?;
        let opts = AddTorrentOptions {
            paused,
            only_files,
            overwrite: true,
            output_folder,
            ..Default::default()
        };
        let resp = self
            .api
            .api_add_torrent(AddTorrent::from_bytes(bytes), Some(opts))
            .await?;
        if let Some(id) = resp.id {
            if let Ok(full) = self.api.api_torrent_details(TorrentIdOrHash::Id(id)) {
                return Ok(self.map_details(full));
            }
        }
        Ok(self.map_details(resp.details))
    }

    pub fn list(&self) -> Vec<TorrentItemView> {
        let list = self
            .api
            .api_torrent_list_ext(ApiTorrentListOpts { with_stats: true });
        list.torrents
            .into_iter()
            .map(|t| {
                if let Some(id) = t.id {
                    if let Ok(mut detailed) = self.api.api_torrent_details(TorrentIdOrHash::Id(id)) {
                        if detailed.stats.is_none() {
                            detailed.stats = t.stats;
                        }
                        return self.map_details(detailed);
                    }
                }
                self.map_details(t)
            })
            .collect()
    }

    pub async fn pause(&self, id: usize) -> Result<()> {
        self.api.api_torrent_action_pause(TorrentIdOrHash::Id(id)).await?;
        Ok(())
    }

    pub async fn resume(&self, id: usize) -> Result<()> {
        self.api.api_torrent_action_start(TorrentIdOrHash::Id(id)).await?;
        Ok(())
    }

    pub async fn remove(&self, id: usize, delete_files: bool) -> Result<()> {
        if delete_files {
            self.api.api_torrent_action_delete(TorrentIdOrHash::Id(id)).await?;
        } else {
            self.api.api_torrent_action_forget(TorrentIdOrHash::Id(id)).await?;
        }
        Ok(())
    }

    pub async fn update_only_files(&self, id: usize, files: Vec<usize>) -> Result<()> {
        let set: HashSet<usize> = files.into_iter().collect();
        self.api
            .api_torrent_action_update_only_files(TorrentIdOrHash::Id(id), &set)
            .await?;
        Ok(())
    }

    pub async fn shutdown(&self) {
        self.session.stop().await;
    }
}
