use anyhow::{anyhow, Result};
use librqbit::api::{Api, ApiTorrentListOpts, TorrentDetailsResponse, TorrentIdOrHash};
use librqbit::limits::LimitsConfig;
use librqbit::{
    AddTorrent, AddTorrentOptions, ConnectionOptions, DhtSessionConfig, ListenerMode,
    ListenerOptions, Session, SessionOptions, SessionPersistenceConfig,
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::net::{Ipv4Addr, Ipv6Addr, SocketAddr};
use std::num::NonZeroU32;
use std::path::{Path, PathBuf};
use std::sync::Arc;

pub fn ping() -> &'static str {
    "qbrowse-torrent"
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct TorrentEngineConfig {
    pub download_limit_bps: Option<u32>,
    pub upload_limit_bps: Option<u32>,
    pub enable_dht: Option<bool>,
    pub enable_lsd: Option<bool>,
    pub enable_upnp: Option<bool>,
    pub enable_utp: Option<bool>,
    pub listen_port: Option<u16>,
    pub ipv4_only: Option<bool>,
    pub peer_limit: Option<usize>,
    pub concurrent_init_limit: Option<usize>,
    pub disable_trackers: Option<bool>,
    pub default_trackers: Option<Vec<String>>,
    pub blocklist_url: Option<String>,
    pub proxy_url: Option<String>,
    pub fastresume: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AddTorrentExtraOpts {
    pub list_only: bool,
    pub sub_folder: Option<String>,
    pub peer_limit: Option<usize>,
    pub download_limit_bps: Option<u32>,
    pub upload_limit_bps: Option<u32>,
    pub disable_trackers: bool,
    pub trackers: Option<Vec<String>>,
    pub overwrite: Option<bool>,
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
    pub total_pieces: u32,
    pub downloaded_pieces: u64,
    pub error: Option<String>,
    pub files: Vec<TorrentFileView>,
}

fn to_nonzero_bps(val: Option<u32>) -> Option<NonZeroU32> {
    val.and_then(NonZeroU32::new)
}

fn clean_opt_str(val: &Option<String>) -> Option<String> {
    val.as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

pub fn build_session_options(
    persistence_folder: PathBuf,
    config: &TorrentEngineConfig,
) -> SessionOptions {
    let ipv4_only = config.ipv4_only.unwrap_or(false);
    let enable_dht = config.enable_dht.unwrap_or(true);
    let enable_lsd = config.enable_lsd.unwrap_or(true);
    let enable_upnp = config.enable_upnp.unwrap_or(false);
    let enable_utp = config.enable_utp.unwrap_or(false);
    let listen_port = config.listen_port.unwrap_or(0);
    let fastresume = config.fastresume.unwrap_or(true);
    let disable_trackers = config.disable_trackers.unwrap_or(false);
    let concurrent_init_limit = config
        .concurrent_init_limit
        .filter(|&v| v > 0)
        .map(|v| v.min(16))
        .or(Some(4));
    let peer_limit = config.peer_limit.filter(|&v| v > 0).map(|v| v.min(2048));

    let dht = if enable_dht {
        Some(DhtSessionConfig::default())
    } else {
        None
    };

    let listen_addr: SocketAddr = if ipv4_only {
        (Ipv4Addr::UNSPECIFIED, listen_port).into()
    } else {
        (Ipv6Addr::UNSPECIFIED, listen_port).into()
    };

    let listen = Some(ListenerOptions {
        mode: if enable_utp {
            ListenerMode::TcpAndUtp
        } else {
            ListenerMode::TcpOnly
        },
        listen_addr,
        enable_upnp_port_forwarding: enable_upnp,
        ipv4_only,
        ..Default::default()
    });

    let proxy_url = clean_opt_str(&config.proxy_url);
    let connect = proxy_url.map(|proxy| ConnectionOptions {
        proxy_url: Some(proxy),
        enable_tcp: true,
        peer_opts: None,
    });

    let trackers: HashSet<url::Url> = config
        .default_trackers
        .as_ref()
        .map(|list| {
            list.iter()
                .filter_map(|raw| {
                    let trimmed = raw.trim();
                    if trimmed.is_empty() {
                        None
                    } else {
                        url::Url::parse(trimmed).ok()
                    }
                })
                .collect()
        })
        .unwrap_or_default();

    SessionOptions {
        dht,
        disable_trackers,
        fastresume,
        persistence: Some(SessionPersistenceConfig::Json {
            folder: Some(persistence_folder),
        }),
        listen,
        connect,
        concurrent_init_limit,
        ratelimits: LimitsConfig {
            download_bps: to_nonzero_bps(config.download_limit_bps),
            upload_bps: to_nonzero_bps(config.upload_limit_bps),
        },
        blocklist_url: clean_opt_str(&config.blocklist_url),
        trackers,
        peer_limit,
        disable_local_service_discovery: !enable_lsd,
        ipv4_only,
        ..Default::default()
    }
}

pub fn build_add_torrent_options(
    output_folder: Option<String>,
    only_files: Option<Vec<usize>>,
    paused: bool,
    extra: Option<&AddTorrentExtraOpts>,
) -> AddTorrentOptions {
    let extra = extra.cloned().unwrap_or_default();
    let clean_output = clean_opt_str(&output_folder);
    let clean_sub = if clean_output.is_some() {
        None
    } else {
        clean_opt_str(&extra.sub_folder)
    };
    let trackers = extra.trackers.map(|list| {
        list.into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
    });

    AddTorrentOptions {
        paused: paused && !extra.list_only,
        only_files,
        overwrite: extra.overwrite.unwrap_or(true),
        list_only: extra.list_only,
        output_folder: clean_output,
        sub_folder: clean_sub,
        peer_limit: extra.peer_limit.filter(|&v| v > 0).map(|v| v.min(2048)),
        disable_trackers: extra.disable_trackers,
        trackers: trackers.filter(|v| !v.is_empty()),
        ratelimits: LimitsConfig {
            download_bps: to_nonzero_bps(extra.download_limit_bps),
            upload_bps: to_nonzero_bps(extra.upload_limit_bps),
        },
        ..Default::default()
    }
}

pub struct TorrentEngine {
    session: Arc<Session>,
    api: Api,
}

impl TorrentEngine {
    pub async fn new(
        default_output_folder: PathBuf,
        persistence_folder: PathBuf,
        config: Option<TorrentEngineConfig>,
    ) -> Result<Self> {
        std::fs::create_dir_all(&default_output_folder)?;
        std::fs::create_dir_all(&persistence_folder)?;

        let cfg = config.unwrap_or_default();
        let opts = build_session_options(persistence_folder, &cfg);

        let session = Session::new_with_opts(default_output_folder, opts).await?;
        let api = Api::new(session.clone(), None);
        Ok(Self { session, api })
    }

    pub fn set_rate_limits(&self, download_bps: Option<u32>, upload_bps: Option<u32>) {
        self.session
            .ratelimits
            .set_download_bps(to_nonzero_bps(download_bps));
        self.session
            .ratelimits
            .set_upload_bps(to_nonzero_bps(upload_bps));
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
        let downloaded_pieces = live
            .map(|l| l.snapshot.downloaded_and_checked_pieces)
            .unwrap_or(0);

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
            total_pieces: details.total_pieces,
            downloaded_pieces,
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
        self.add_magnet_with_opts(uri, output_folder, only_files, paused, None)
            .await
    }

    pub async fn add_magnet_with_opts(
        &self,
        uri: &str,
        output_folder: Option<String>,
        only_files: Option<Vec<usize>>,
        paused: bool,
        extra: Option<AddTorrentExtraOpts>,
    ) -> Result<TorrentItemView> {
        let trimmed = uri.trim();
        if !trimmed.to_lowercase().starts_with("magnet:") {
            return Err(anyhow!("Invalid magnet URI"));
        }
        let opts = build_add_torrent_options(output_folder, only_files, paused, extra.as_ref());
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
        self.add_torrent_file_with_opts(file_path, output_folder, only_files, paused, None)
            .await
    }

    pub async fn add_torrent_file_with_opts(
        &self,
        file_path: &Path,
        output_folder: Option<String>,
        only_files: Option<Vec<usize>>,
        paused: bool,
        extra: Option<AddTorrentExtraOpts>,
    ) -> Result<TorrentItemView> {
        let bytes = tokio::fs::read(file_path).await?;
        let opts = build_add_torrent_options(output_folder, only_files, paused, extra.as_ref());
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
                    if let Ok(mut detailed) = self.api.api_torrent_details(TorrentIdOrHash::Id(id))
                    {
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

    pub fn session_stats(&self) -> serde_json::Value {
        let stats = self.api.api_session_stats();
        let dht = self.api.api_dht_stats().ok();
        let limits = self.session.ratelimits.get_config();
        serde_json::json!({
            "announcePort": self.session.announce_port(),
            "downloadLimitBps": limits.download_bps.map(|v| v.get()),
            "uploadLimitBps": limits.upload_bps.map(|v| v.get()),
            "stats": stats,
            "dht": dht,
        })
    }

    pub fn peer_stats(&self, id: usize, include_all: bool) -> Result<serde_json::Value> {
        let filter = serde_json::from_value(serde_json::json!({
            "state": if include_all { "all" } else { "live" }
        }))
        .unwrap_or_default();
        let snap = self.api.api_peer_stats(TorrentIdOrHash::Id(id), filter)?;
        Ok(serde_json::to_value(snap)?)
    }

    pub async fn pause(&self, id: usize) -> Result<()> {
        self.api
            .api_torrent_action_pause(TorrentIdOrHash::Id(id))
            .await?;
        Ok(())
    }

    pub async fn resume(&self, id: usize) -> Result<()> {
        self.api
            .api_torrent_action_start(TorrentIdOrHash::Id(id))
            .await?;
        Ok(())
    }

    pub async fn remove(&self, id: usize, delete_files: bool) -> Result<()> {
        if delete_files {
            self.api
                .api_torrent_action_delete(TorrentIdOrHash::Id(id))
                .await?;
        } else {
            self.api
                .api_torrent_action_forget(TorrentIdOrHash::Id(id))
                .await?;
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_build_session_options_maps_config_cleanly() {
        let cfg = TorrentEngineConfig {
            download_limit_bps: Some(2_000_000),
            upload_limit_bps: Some(500_000),
            enable_dht: Some(false),
            enable_lsd: Some(false),
            enable_upnp: Some(true),
            enable_utp: Some(true),
            listen_port: Some(51413),
            ipv4_only: Some(true),
            peer_limit: Some(64),
            concurrent_init_limit: Some(2),
            disable_trackers: Some(true),
            default_trackers: Some(vec![
                "udp://tracker.opentrackr.org:1337/announce".into(),
                "not a valid url".into(),
            ]),
            blocklist_url: Some(" https://example.com/blocklist.txt ".into()),
            proxy_url: Some("socks5://127.0.0.1:1080".into()),
            fastresume: Some(false),
        };
        let opts = build_session_options(PathBuf::from("torrents"), &cfg);
        assert!(opts.dht.is_none());
        assert!(opts.disable_local_service_discovery);
        assert!(opts.disable_trackers);
        assert!(!opts.fastresume);
        assert!(opts.ipv4_only);
        assert_eq!(opts.peer_limit, Some(64));
        assert_eq!(opts.concurrent_init_limit, Some(2));
        assert_eq!(opts.ratelimits.download_bps.unwrap().get(), 2_000_000);
        assert_eq!(opts.ratelimits.upload_bps.unwrap().get(), 500_000);
        assert_eq!(opts.trackers.len(), 1);
        assert_eq!(
            opts.blocklist_url.as_deref(),
            Some("https://example.com/blocklist.txt")
        );
        let listen = opts.listen.expect("listener options");
        assert!(listen.enable_upnp_port_forwarding);
        assert!(listen.mode.utp_enabled());
        assert_eq!(listen.listen_addr.port(), 51413);
        let conn = opts.connect.expect("proxy connect options");
        assert_eq!(conn.proxy_url.as_deref(), Some("socks5://127.0.0.1:1080"));
    }

    #[test]
    fn test_build_add_torrent_options_list_only_unpauses() {
        let extra = AddTorrentExtraOpts {
            list_only: true,
            sub_folder: Some("ignored_if_output_set".into()),
            peer_limit: Some(42),
            download_limit_bps: Some(1_048_576),
            upload_limit_bps: Some(0),
            disable_trackers: true,
            trackers: Some(vec!["https://t.example/announce".into(), "  ".into()]),
            overwrite: Some(false),
        };
        let opts = build_add_torrent_options(
            Some("/tmp/dl".into()),
            Some(vec![0, 2]),
            true,
            Some(&extra),
        );
        assert!(opts.list_only);
        assert!(!opts.paused);
        assert_eq!(opts.output_folder.as_deref(), Some("/tmp/dl"));
        assert!(opts.sub_folder.is_none());
        assert_eq!(opts.peer_limit, Some(42));
        assert!(!opts.overwrite);
        assert!(opts.disable_trackers);
        assert_eq!(opts.trackers.unwrap().len(), 1);
        assert_eq!(opts.ratelimits.download_bps.unwrap().get(), 1_048_576);
        assert!(opts.ratelimits.upload_bps.is_none());
    }
}
