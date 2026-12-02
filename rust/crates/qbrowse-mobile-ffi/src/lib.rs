#![allow(non_snake_case)]

use jni::objects::{JClass, JString};
use jni::sys::{jboolean, jint, jlong, jstring, JNI_FALSE, JNI_TRUE};
use jni::JNIEnv;
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use qbrowse_reader::extract_reader_article;
use qbrowse_shield::ShieldEngine;
use qbrowse_sync::{decrypt_v1_or_v2, encrypt_v2};
use qbrowse_torrent::TorrentEngine;
use qbrowse_vault::{generate_totp, VaultFile, VaultSession};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::runtime::Runtime;

static RUNTIME: Lazy<Runtime> = Lazy::new(|| {
    tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .worker_threads(2)
        .build()
        .expect("tokio runtime")
});

static SHIELD: Lazy<ShieldEngine> = Lazy::new(ShieldEngine::new);
static TORRENT_ENGINE: Lazy<Mutex<Option<Arc<TorrentEngine>>>> = Lazy::new(|| Mutex::new(None));

fn jstr_to_string(env: &mut JNIEnv, s: JString) -> String {
    if s.is_null() {
        return String::new();
    }
    env.get_string(&s)
        .map(|js| js.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn to_jstring(env: &mut JNIEnv, s: &str) -> jstring {
    env.new_string(s)
        .map(|js| js.into_raw())
        .unwrap_or(std::ptr::null_mut())
}

#[derive(Serialize)]
struct AddTorrentResp {
    ok: bool,
    id: Option<u32>,
    error: Option<String>,
}

#[derive(Serialize)]
struct VaultUnlockResp {
    ok: bool,
    error: Option<String>,
    items: Vec<qbrowse_vault::DecryptedVaultItem>,
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeCoreVersion(
    mut env: JNIEnv,
    _class: JClass,
) -> jstring {
    to_jstring(&mut env, "qbrowse-mobile-ffi 1.6.0 (Rust)")
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeShieldSetTabContext(
    mut env: JNIEnv,
    _class: JClass,
    tab_id: jlong,
    page_url: JString,
    is_ghost: jboolean,
) {
    let url = jstr_to_string(&mut env, page_url);
    let space = if is_ghost != JNI_FALSE {
        Some("ghost".to_string())
    } else {
        Some("default".to_string())
    };
    SHIELD.set_tab_context(tab_id as u32, &url, space, false);
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeShieldSetPausedDomains(
    mut env: JNIEnv,
    _class: JClass,
    domains_json: JString,
) {
    let raw = jstr_to_string(&mut env, domains_json);
    if let Ok(domains) = serde_json::from_str::<Vec<String>>(&raw) {
        SHIELD.set_paused_domains(domains);
    }
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeShieldCheckRequest(
    mut env: JNIEnv,
    _class: JClass,
    tab_id: jlong,
    url: JString,
    first_party_url: JString,
    resource_type: JString,
) -> jboolean {
    let url_s = jstr_to_string(&mut env, url);
    let fp_s = jstr_to_string(&mut env, first_party_url);
    let rtype_s = jstr_to_string(&mut env, resource_type);
    let fp_opt = if fp_s.is_empty() {
        None
    } else {
        Some(fp_s.as_str())
    };
    let decision = SHIELD.check_request(tab_id as u32, &url_s, fp_opt, &rtype_s);
    if decision.blocked {
        JNI_TRUE
    } else {
        JNI_FALSE
    }
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeExtractReaderArticle(
    mut env: JNIEnv,
    _class: JClass,
    html: JString,
    base_url: JString,
) -> jstring {
    let html_s = jstr_to_string(&mut env, html);
    let base_s = jstr_to_string(&mut env, base_url);
    match extract_reader_article(&html_s, &base_s) {
        Ok(article) => {
            let json = serde_json::to_string(&article).unwrap_or_else(|_| "{}".to_string());
            to_jstring(&mut env, &json)
        }
        Err(_) => to_jstring(&mut env, "{}"),
    }
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeTorrentInit(
    mut env: JNIEnv,
    _class: JClass,
    output_dir: JString,
    persistence_dir: JString,
) -> jboolean {
    let out_s = jstr_to_string(&mut env, output_dir);
    let persist_s = jstr_to_string(&mut env, persistence_dir);
    if TORRENT_ENGINE.lock().is_some() {
        return JNI_TRUE;
    }
    let res = RUNTIME.block_on(TorrentEngine::new(
        PathBuf::from(out_s),
        PathBuf::from(persist_s),
        None,
    ));
    match res {
        Ok(engine) => {
            *TORRENT_ENGINE.lock() = Some(Arc::new(engine));
            JNI_TRUE
        }
        Err(_) => JNI_FALSE,
    }
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeTorrentAddMagnet(
    mut env: JNIEnv,
    _class: JClass,
    magnet: JString,
    output_dir: JString,
) -> jstring {
    let magnet_s = jstr_to_string(&mut env, magnet);
    let out_s = jstr_to_string(&mut env, output_dir);
    let engine = TORRENT_ENGINE.lock().clone();
    let Some(engine) = engine else {
        let resp = serde_json::to_string(&AddTorrentResp {
            ok: false,
            id: None,
            error: Some("Torrent engine not initialized".to_string()),
        })
        .unwrap_or_default();
        return to_jstring(&mut env, &resp);
    };
    let out_opt = if out_s.is_empty() {
        None
    } else {
        Some(out_s)
    };
    let resp = match RUNTIME.block_on(engine.add_magnet(&magnet_s, out_opt, None, false)) {
        Ok(item) => AddTorrentResp {
            ok: true,
            id: Some(item.id),
            error: None,
        },
        Err(e) => AddTorrentResp {
            ok: false,
            id: None,
            error: Some(e.to_string()),
        },
    };
    let json = serde_json::to_string(&resp).unwrap_or_default();
    to_jstring(&mut env, &json)
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeTorrentListJson(
    mut env: JNIEnv,
    _class: JClass,
) -> jstring {
    let engine = TORRENT_ENGINE.lock().clone();
    let Some(engine) = engine else {
        return to_jstring(&mut env, "[]");
    };
    let items = engine.list();
    let json = serde_json::to_string(&items).unwrap_or_else(|_| "[]".to_string());
    to_jstring(&mut env, &json)
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeTorrentPause(
    _env: JNIEnv,
    _class: JClass,
    id: jint,
) -> jboolean {
    let engine = TORRENT_ENGINE.lock().clone();
    let Some(engine) = engine else {
        return JNI_FALSE;
    };
    match RUNTIME.block_on(engine.pause(id as usize)) {
        Ok(_) => JNI_TRUE,
        Err(_) => JNI_FALSE,
    }
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeTorrentResume(
    _env: JNIEnv,
    _class: JClass,
    id: jint,
) -> jboolean {
    let engine = TORRENT_ENGINE.lock().clone();
    let Some(engine) = engine else {
        return JNI_FALSE;
    };
    match RUNTIME.block_on(engine.resume(id as usize)) {
        Ok(_) => JNI_TRUE,
        Err(_) => JNI_FALSE,
    }
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeTorrentDelete(
    _env: JNIEnv,
    _class: JClass,
    id: jint,
    delete_files: jboolean,
) -> jboolean {
    let engine = TORRENT_ENGINE.lock().clone();
    let Some(engine) = engine else {
        return JNI_FALSE;
    };
    match RUNTIME.block_on(engine.remove(id as usize, delete_files != JNI_FALSE)) {
        Ok(_) => JNI_TRUE,
        Err(_) => JNI_FALSE,
    }
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeVaultGenerateTotp(
    mut env: JNIEnv,
    _class: JClass,
    secret: JString,
) -> jstring {
    let secret_s = jstr_to_string(&mut env, secret);
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let code = generate_totp(&secret_s, now_ms, 30, 6, qbrowse_vault::TotpAlgorithm::Sha1)
        .unwrap_or_default();
    to_jstring(&mut env, &code)
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeVaultUnlockJson(
    mut env: JNIEnv,
    _class: JClass,
    vault_json: JString,
    master_password: JString,
) -> jstring {
    let raw_vault = jstr_to_string(&mut env, vault_json);
    let password = jstr_to_string(&mut env, master_password);
    let resp = match serde_json::from_str::<VaultFile>(&raw_vault) {
        Ok(mut vault) => {
            let mut session = VaultSession::new();
            match session.unlock_with_password(&mut vault, &password) {
                Ok(items) => VaultUnlockResp {
                    ok: true,
                    error: None,
                    items,
                },
                Err(e) => VaultUnlockResp {
                    ok: false,
                    error: Some(e.to_string()),
                    items: Vec::new(),
                },
            }
        }
        Err(e) => VaultUnlockResp {
            ok: false,
            error: Some(format!("Invalid vault JSON: {e}")),
            items: Vec::new(),
        },
    };
    let out = serde_json::to_string(&resp).unwrap_or_else(|_| "{\"ok\":false}".to_string());
    to_jstring(&mut env, &out)
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeSyncDecrypt(
    mut env: JNIEnv,
    _class: JClass,
    passphrase: JString,
    salt_hex: JString,
    iv_hex: JString,
    cipher_hex: JString,
) -> jstring {
    let pass = jstr_to_string(&mut env, passphrase);
    let salt = jstr_to_string(&mut env, salt_hex);
    let iv = jstr_to_string(&mut env, iv_hex);
    let cipher = jstr_to_string(&mut env, cipher_hex);
    match decrypt_v1_or_v2(&pass, &salt, &iv, &cipher) {
        Ok(plain) => to_jstring(&mut env, &plain),
        Err(_) => to_jstring(&mut env, ""),
    }
}

#[no_mangle]
pub extern "system" fn Java_com_qbrowse_android_nativecore_QBrowseNativeBridge_nativeSyncEncrypt(
    mut env: JNIEnv,
    _class: JClass,
    passphrase: JString,
    plaintext_json: JString,
) -> jstring {
    let pass = jstr_to_string(&mut env, passphrase);
    let plain = jstr_to_string(&mut env, plaintext_json);
    match encrypt_v2(&pass, &plain) {
        Ok(env_obj) => {
            let json = serde_json::to_string(&env_obj).unwrap_or_default();
            to_jstring(&mut env, &json)
        }
        Err(_) => to_jstring(&mut env, ""),
    }
}
