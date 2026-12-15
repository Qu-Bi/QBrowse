use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnCredentialDescriptor {
    pub id_hex: String,
    #[serde(default)]
    pub r#type: Option<String>,
    #[serde(default)]
    pub transports: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnGetRequest {
    pub rp_id: String,
    pub client_data_json: String,
    #[serde(default)]
    pub timeout_ms: Option<u32>,
    #[serde(default)]
    pub user_verification: Option<String>,
    #[serde(default)]
    pub allow_credentials: Vec<WebAuthnCredentialDescriptor>,
    #[serde(default)]
    pub is_in_private: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnGetResponse {
    pub ok: bool,
    pub unsupported: bool,
    pub dom_error: Option<String>,
    pub error: Option<String>,
    pub api_version: Option<u32>,
    pub hresult_hex: Option<String>,
    pub credential_id_hex: Option<String>,
    pub authenticator_data_hex: Option<String>,
    pub signature_hex: Option<String>,
    pub user_handle_hex: Option<String>,
    pub used_transport: Option<String>,
    pub authenticator_attachment: Option<String>,
}

impl WebAuthnGetResponse {
    fn unsupported(msg: impl Into<String>) -> Self {
        Self {
            ok: false,
            unsupported: true,
            dom_error: Some("NotSupportedError".to_string()),
            error: Some(msg.into()),
            api_version: None,
            hresult_hex: None,
            credential_id_hex: None,
            authenticator_data_hex: None,
            signature_hex: None,
            user_handle_hex: None,
            used_transport: None,
            authenticator_attachment: None,
        }
    }

    #[cfg_attr(not(windows), allow(dead_code))]
    fn err(
        dom_error: impl Into<String>,
        error: impl Into<String>,
        api_version: Option<u32>,
        hresult_hex: Option<String>,
    ) -> Self {
        Self {
            ok: false,
            unsupported: false,
            dom_error: Some(dom_error.into()),
            error: Some(error.into()),
            api_version,
            hresult_hex,
            credential_id_hex: None,
            authenticator_data_hex: None,
            signature_hex: None,
            user_handle_hex: None,
            used_transport: None,
            authenticator_attachment: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnRpEntity {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnUserEntity {
    pub id_hex: String,
    pub name: String,
    pub display_name: String,
    #[serde(default)]
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnPubKeyCredParam {
    #[serde(default)]
    pub r#type: Option<String>,
    pub alg: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnCreateRequest {
    pub rp: WebAuthnRpEntity,
    pub user: WebAuthnUserEntity,
    pub client_data_json: String,
    #[serde(default)]
    pub pub_key_cred_params: Vec<WebAuthnPubKeyCredParam>,
    #[serde(default)]
    pub timeout_ms: Option<u32>,
    #[serde(default)]
    pub authenticator_attachment: Option<String>,
    #[serde(default)]
    pub resident_key: Option<String>,
    #[serde(default)]
    pub require_resident_key: Option<bool>,
    #[serde(default)]
    pub user_verification: Option<String>,
    #[serde(default)]
    pub attestation: Option<String>,
    #[serde(default)]
    pub exclude_credentials: Vec<WebAuthnCredentialDescriptor>,
    #[serde(default)]
    pub is_in_private: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAuthnCreateResponse {
    pub ok: bool,
    pub unsupported: bool,
    pub dom_error: Option<String>,
    pub error: Option<String>,
    pub api_version: Option<u32>,
    pub hresult_hex: Option<String>,
    pub credential_id_hex: Option<String>,
    pub attestation_object_hex: Option<String>,
    pub authenticator_data_hex: Option<String>,
    pub transports: Vec<String>,
    pub authenticator_attachment: Option<String>,
    pub public_key_spki_hex: Option<String>,
    pub public_key_algorithm: Option<i32>,
}

impl WebAuthnCreateResponse {
    fn unsupported(msg: impl Into<String>) -> Self {
        Self {
            ok: false,
            unsupported: true,
            dom_error: Some("NotSupportedError".to_string()),
            error: Some(msg.into()),
            api_version: None,
            hresult_hex: None,
            credential_id_hex: None,
            attestation_object_hex: None,
            authenticator_data_hex: None,
            transports: Vec::new(),
            authenticator_attachment: None,
            public_key_spki_hex: None,
            public_key_algorithm: None,
        }
    }

    #[cfg_attr(not(windows), allow(dead_code))]
    fn err(
        dom_error: impl Into<String>,
        error: impl Into<String>,
        api_version: Option<u32>,
        hresult_hex: Option<String>,
    ) -> Self {
        Self {
            ok: false,
            unsupported: false,
            dom_error: Some(dom_error.into()),
            error: Some(error.into()),
            api_version,
            hresult_hex,
            credential_id_hex: None,
            attestation_object_hex: None,
            authenticator_data_hex: None,
            transports: Vec::new(),
            authenticator_attachment: None,
            public_key_spki_hex: None,
            public_key_algorithm: None,
        }
    }
}

#[cfg(windows)]
mod platform {
    use super::*;
    use core::ffi::c_void;
    use std::sync::OnceLock;
    use windows::core::{HRESULT, PCSTR, PCWSTR};
    use windows::Win32::Foundation::{BOOL, HWND};
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

    const WEBAUTHN_CLIENT_DATA_CURRENT_VERSION: u32 = 1;
    const WEBAUTHN_RP_ENTITY_INFORMATION_CURRENT_VERSION: u32 = 1;
    const WEBAUTHN_USER_ENTITY_INFORMATION_CURRENT_VERSION: u32 = 1;
    const WEBAUTHN_COSE_CREDENTIAL_PARAMETER_CURRENT_VERSION: u32 = 1;
    const WEBAUTHN_CREDENTIAL_EX_CURRENT_VERSION: u32 = 1;
    const WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS_VERSION_1: u32 = 1;
    const WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS_VERSION_3: u32 = 3;
    const WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS_VERSION_5: u32 = 5;
    const WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS_VERSION_1: u32 = 1;
    const WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS_VERSION_4: u32 = 4;
    const WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS_VERSION_6: u32 = 6;

    const WEBAUTHN_AUTHENTICATOR_ATTACHMENT_ANY: u32 = 0;
    const WEBAUTHN_AUTHENTICATOR_ATTACHMENT_PLATFORM: u32 = 1;
    const WEBAUTHN_AUTHENTICATOR_ATTACHMENT_CROSS_PLATFORM: u32 = 2;

    const WEBAUTHN_USER_VERIFICATION_REQUIREMENT_ANY: u32 = 0;
    const WEBAUTHN_USER_VERIFICATION_REQUIREMENT_REQUIRED: u32 = 1;
    const WEBAUTHN_USER_VERIFICATION_REQUIREMENT_PREFERRED: u32 = 2;
    const WEBAUTHN_USER_VERIFICATION_REQUIREMENT_DISCOURAGED: u32 = 3;

    const WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_ANY: u32 = 0;
    const WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_NONE: u32 = 1;
    const WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_INDIRECT: u32 = 2;
    const WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_DIRECT: u32 = 3;

    const WEBAUTHN_CTAP_TRANSPORT_USB: u32 = 0x0000_0001;
    const WEBAUTHN_CTAP_TRANSPORT_NFC: u32 = 0x0000_0002;
    const WEBAUTHN_CTAP_TRANSPORT_BLE: u32 = 0x0000_0004;
    const WEBAUTHN_CTAP_TRANSPORT_INTERNAL: u32 = 0x0000_0010;
    const WEBAUTHN_CTAP_TRANSPORT_HYBRID: u32 = 0x0000_0020;
    const WEBAUTHN_CTAP_TRANSPORT_SMART_CARD: u32 = 0x0000_0040;

    const HRESULT_ERROR_CANCELLED: i32 = 0x8007_04C7_u32 as i32;
    const HRESULT_NTE_USER_CANCELLED: i32 = 0x8009_0036_u32 as i32;
    const HRESULT_ERROR_TIMEOUT: i32 = 0x8007_05B4_u32 as i32;
    const HRESULT_NTE_EXISTS: i32 = 0x8009_000F_u32 as i32;
    const HRESULT_NTE_NOT_FOUND: i32 = 0x8009_0011_u32 as i32;
    const HRESULT_NTE_NOT_SUPPORTED: i32 = 0x8009_0029_u32 as i32;
    const HRESULT_NTE_INVALID_PARAMETER: i32 = 0x8009_0027_u32 as i32;
    const HRESULT_E_INVALIDARG: i32 = 0x8007_0057_u32 as i32;

    #[repr(C)]
    pub struct WebAuthnClientData {
        pub dw_version: u32,
        pub cb_client_data_json: u32,
        pub pb_client_data_json: *mut u8,
        pub pwsz_hash_alg_id: *const u16,
    }

    #[repr(C)]
    pub struct WebAuthnRpEntityInformation {
        pub dw_version: u32,
        pub pwsz_id: *const u16,
        pub pwsz_name: *const u16,
        pub pwsz_icon: *const u16,
    }

    #[repr(C)]
    pub struct WebAuthnUserEntityInformation {
        pub dw_version: u32,
        pub cb_id: u32,
        pub pb_id: *mut u8,
        pub pwsz_name: *const u16,
        pub pwsz_icon: *const u16,
        pub pwsz_display_name: *const u16,
    }

    #[repr(C)]
    pub struct WebAuthnCoseCredentialParameter {
        pub dw_version: u32,
        pub pwsz_credential_type: *const u16,
        pub l_alg: i32,
    }

    #[repr(C)]
    pub struct WebAuthnCoseCredentialParameters {
        pub c_credential_parameters: u32,
        pub p_credential_parameters: *mut WebAuthnCoseCredentialParameter,
    }

    #[repr(C)]
    pub struct WebAuthnCredential {
        pub dw_version: u32,
        pub cb_id: u32,
        pub pb_id: *mut u8,
        pub pwsz_credential_type: *const u16,
    }

    #[repr(C)]
    pub struct WebAuthnCredentials {
        pub c_credentials: u32,
        pub p_credentials: *mut WebAuthnCredential,
    }

    #[repr(C)]
    pub struct WebAuthnCredentialEx {
        pub dw_version: u32,
        pub cb_id: u32,
        pub pb_id: *mut u8,
        pub pwsz_credential_type: *const u16,
        pub dw_transports: u32,
    }

    #[repr(C)]
    pub struct WebAuthnCredentialList {
        pub c_credentials: u32,
        pub pp_credentials: *mut *mut WebAuthnCredentialEx,
    }

    #[repr(C)]
    pub struct WebAuthnExtension {
        pub pwsz_extension_identifier: *const u16,
        pub cb_extension: u32,
        pub pv_extension: *mut c_void,
    }

    #[repr(C)]
    pub struct WebAuthnExtensions {
        pub c_extensions: u32,
        pub p_extensions: *mut WebAuthnExtension,
    }

    #[repr(C)]
    pub struct WebAuthnAuthenticatorMakeCredentialOptions {
        pub dw_version: u32,
        pub dw_timeout_milliseconds: u32,
        pub credential_list: WebAuthnCredentials,
        pub extensions: WebAuthnExtensions,
        pub dw_authenticator_attachment: u32,
        pub b_require_resident_key: i32,
        pub dw_user_verification_requirement: u32,
        pub dw_attestation_conveyance_preference: u32,
        pub dw_flags: u32,
        pub p_cancellation_id: *const [u8; 16],
        pub p_exclude_credential_list: *const WebAuthnCredentialList,
        pub dw_enterprise_attestation: u32,
        pub dw_large_blob_support: u32,
        pub b_prefer_resident_key: i32,
        pub b_browser_in_private_mode: i32,
    }

    #[repr(C)]
    pub struct WebAuthnAuthenticatorGetAssertionOptions {
        pub dw_version: u32,
        pub dw_timeout_milliseconds: u32,
        pub credential_list: WebAuthnCredentials,
        pub extensions: WebAuthnExtensions,
        pub dw_authenticator_attachment: u32,
        pub dw_user_verification_requirement: u32,
        pub dw_flags: u32,
        pub pwsz_u2f_app_id: *const u16,
        pub pb_u2f_app_id: *mut i32,
        pub p_cancellation_id: *const [u8; 16],
        pub p_allow_credential_list: *const WebAuthnCredentialList,
        pub dw_cred_large_blob_operation: u32,
        pub cb_cred_large_blob: u32,
        pub pb_cred_large_blob: *mut u8,
        pub p_hmac_secret_salt_values: *mut c_void,
        pub b_browser_in_private_mode: i32,
    }

    #[repr(C)]
    pub struct WebAuthnCredentialAttestation {
        pub dw_version: u32,
        pub pwsz_format_type: *const u16,
        pub cb_authenticator_data: u32,
        pub pb_authenticator_data: *mut u8,
        pub cb_attestation: u32,
        pub pb_attestation: *mut u8,
        pub dw_attestation_decode_type: u32,
        pub pv_attestation_decode: *mut c_void,
        pub cb_attestation_object: u32,
        pub pb_attestation_object: *mut u8,
        pub cb_credential_id: u32,
        pub pb_credential_id: *mut u8,
        pub extensions: WebAuthnExtensions,
        pub dw_used_transport: u32,
        pub b_ep_att: i32,
        pub b_large_blob_supported: i32,
        pub b_resident_key: i32,
    }

    #[repr(C)]
    pub struct WebAuthnAssertion {
        pub dw_version: u32,
        pub cb_authenticator_data: u32,
        pub pb_authenticator_data: *mut u8,
        pub cb_signature: u32,
        pub pb_signature: *mut u8,
        pub credential: WebAuthnCredential,
        pub cb_user_id: u32,
        pub pb_user_id: *mut u8,
        pub extensions: WebAuthnExtensions,
        pub cb_cred_large_blob: u32,
        pub pb_cred_large_blob: *mut u8,
        pub dw_cred_large_blob_status: u32,
        pub p_hmac_secret: *mut c_void,
        pub dw_used_transport: u32,
    }

    type FnGetApiVersionNumber = unsafe extern "system" fn() -> u32;
    type FnIsUvpaa = unsafe extern "system" fn(*mut BOOL) -> HRESULT;
    type FnAuthenticatorMakeCredential = unsafe extern "system" fn(
        HWND,
        *const WebAuthnRpEntityInformation,
        *const WebAuthnUserEntityInformation,
        *const WebAuthnCoseCredentialParameters,
        *const WebAuthnClientData,
        *const WebAuthnAuthenticatorMakeCredentialOptions,
        *mut *mut WebAuthnCredentialAttestation,
    ) -> HRESULT;
    type FnAuthenticatorGetAssertion = unsafe extern "system" fn(
        HWND,
        PCWSTR,
        *const WebAuthnClientData,
        *const WebAuthnAuthenticatorGetAssertionOptions,
        *mut *mut WebAuthnAssertion,
    ) -> HRESULT;
    type FnFreeCredentialAttestation =
        unsafe extern "system" fn(*mut WebAuthnCredentialAttestation);
    type FnFreeAssertion = unsafe extern "system" fn(*mut WebAuthnAssertion);
    type FnGetErrorName = unsafe extern "system" fn(HRESULT) -> PCWSTR;

    struct WebAuthnApi {
        get_api_version_number: FnGetApiVersionNumber,
        is_uvpaa: FnIsUvpaa,
        make_credential: FnAuthenticatorMakeCredential,
        get_assertion: FnAuthenticatorGetAssertion,
        free_credential_attestation: FnFreeCredentialAttestation,
        free_assertion: FnFreeAssertion,
        get_error_name: Option<FnGetErrorName>,
    }

    static WEBAUTHN_API: OnceLock<Option<WebAuthnApi>> = OnceLock::new();

    unsafe fn resolve_proc<T>(module: windows::Win32::Foundation::HMODULE, name: &[u8]) -> Option<T> {
        let addr = GetProcAddress(module, PCSTR(name.as_ptr()))?;
        Some(std::mem::transmute_copy(&addr))
    }

    fn load_api() -> Option<&'static WebAuthnApi> {
        WEBAUTHN_API
            .get_or_init(|| unsafe {
                let dll_name = to_wide_null("webauthn.dll");
                let module = LoadLibraryW(PCWSTR(dll_name.as_ptr())).ok()?;
                let get_api_version_number: FnGetApiVersionNumber =
                    resolve_proc(module, b"WebAuthNGetApiVersionNumber\0")?;
                let is_uvpaa: FnIsUvpaa = resolve_proc(
                    module,
                    b"WebAuthNIsUserVerifyingPlatformAuthenticatorAvailable\0",
                )?;
                let make_credential: FnAuthenticatorMakeCredential =
                    resolve_proc(module, b"WebAuthNAuthenticatorMakeCredential\0")?;
                let get_assertion: FnAuthenticatorGetAssertion =
                    resolve_proc(module, b"WebAuthNAuthenticatorGetAssertion\0")?;
                let free_credential_attestation: FnFreeCredentialAttestation =
                    resolve_proc(module, b"WebAuthNFreeCredentialAttestation\0")?;
                let free_assertion: FnFreeAssertion =
                    resolve_proc(module, b"WebAuthNFreeAssertion\0")?;
                let get_error_name: Option<FnGetErrorName> =
                    resolve_proc(module, b"WebAuthNGetErrorName\0");

                Some(WebAuthnApi {
                    get_api_version_number,
                    is_uvpaa,
                    make_credential,
                    get_assertion,
                    free_credential_attestation,
                    free_assertion,
                    get_error_name,
                })
            })
            .as_ref()
    }

    struct ComGuard {
        should_uninit: bool,
    }

    impl ComGuard {
        fn enter() -> Self {
            let hr = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
            Self {
                should_uninit: hr.is_ok(),
            }
        }
    }

    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.should_uninit {
                unsafe { CoUninitialize() };
            }
        }
    }

    struct ScopedAssertion {
        ptr: *mut WebAuthnAssertion,
        free_fn: FnFreeAssertion,
    }

    impl Drop for ScopedAssertion {
        fn drop(&mut self) {
            if !self.ptr.is_null() {
                unsafe { (self.free_fn)(self.ptr) };
            }
        }
    }

    struct ScopedCredentialAttestation {
        ptr: *mut WebAuthnCredentialAttestation,
        free_fn: FnFreeCredentialAttestation,
    }

    impl Drop for ScopedCredentialAttestation {
        fn drop(&mut self) {
            if !self.ptr.is_null() {
                unsafe { (self.free_fn)(self.ptr) };
            }
        }
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe fn pcwstr_to_string(ptr: PCWSTR) -> Option<String> {
        if ptr.0.is_null() {
            return None;
        }
        let mut len = 0usize;
        while *ptr.0.add(len) != 0 {
            len += 1;
        }
        let slice = std::slice::from_raw_parts(ptr.0, len);
        Some(String::from_utf16_lossy(slice))
    }

    unsafe fn ptr_to_hex(ptr: *const u8, len: u32) -> Option<String> {
        if ptr.is_null() || len == 0 {
            return None;
        }
        let slice = std::slice::from_raw_parts(ptr, len as usize);
        Some(hex::encode(slice))
    }

    fn resolve_hwnd(hwnd_isize: i64) -> HWND {
        if hwnd_isize != 0 {
            HWND(hwnd_isize as *mut c_void)
        } else {
            unsafe { GetForegroundWindow() }
        }
    }

    fn parse_user_verification(uv: Option<&str>) -> u32 {
        match uv.unwrap_or("preferred") {
            "required" => WEBAUTHN_USER_VERIFICATION_REQUIREMENT_REQUIRED,
            "preferred" => WEBAUTHN_USER_VERIFICATION_REQUIREMENT_PREFERRED,
            "discouraged" => WEBAUTHN_USER_VERIFICATION_REQUIREMENT_DISCOURAGED,
            _ => WEBAUTHN_USER_VERIFICATION_REQUIREMENT_ANY,
        }
    }

    fn parse_attachment(att: Option<&str>) -> u32 {
        match att {
            Some("platform") => WEBAUTHN_AUTHENTICATOR_ATTACHMENT_PLATFORM,
            Some("cross-platform") => WEBAUTHN_AUTHENTICATOR_ATTACHMENT_CROSS_PLATFORM,
            _ => WEBAUTHN_AUTHENTICATOR_ATTACHMENT_ANY,
        }
    }

    fn parse_attestation(att: Option<&str>) -> u32 {
        match att.unwrap_or("none") {
            "none" => WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_NONE,
            "indirect" => WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_INDIRECT,
            "direct" => WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_DIRECT,
            _ => WEBAUTHN_ATTESTATION_CONVEYANCE_PREFERENCE_ANY,
        }
    }

    fn encode_transports(transports: &[String]) -> u32 {
        let mut mask = 0u32;
        for t in transports {
            match t.as_str() {
                "usb" => mask |= WEBAUTHN_CTAP_TRANSPORT_USB,
                "nfc" => mask |= WEBAUTHN_CTAP_TRANSPORT_NFC,
                "ble" => mask |= WEBAUTHN_CTAP_TRANSPORT_BLE,
                "internal" => mask |= WEBAUTHN_CTAP_TRANSPORT_INTERNAL,
                "hybrid" => mask |= WEBAUTHN_CTAP_TRANSPORT_HYBRID,
                "smart-card" => mask |= WEBAUTHN_CTAP_TRANSPORT_SMART_CARD,
                _ => {}
            }
        }
        mask
    }

    fn decode_transports(mask: u32) -> Vec<String> {
        let mut out = Vec::new();
        if (mask & WEBAUTHN_CTAP_TRANSPORT_USB) != 0 {
            out.push("usb".to_string());
        }
        if (mask & WEBAUTHN_CTAP_TRANSPORT_NFC) != 0 {
            out.push("nfc".to_string());
        }
        if (mask & WEBAUTHN_CTAP_TRANSPORT_BLE) != 0 {
            out.push("ble".to_string());
        }
        if (mask & WEBAUTHN_CTAP_TRANSPORT_INTERNAL) != 0 {
            out.push("internal".to_string());
        }
        if (mask & WEBAUTHN_CTAP_TRANSPORT_HYBRID) != 0 {
            out.push("hybrid".to_string());
        }
        if (mask & WEBAUTHN_CTAP_TRANSPORT_SMART_CARD) != 0 {
            out.push("smart-card".to_string());
        }
        out
    }

    fn map_hresult(api: &WebAuthnApi, hr: HRESULT) -> (String, String) {
        let code = hr.0;
        let win_name = api
            .get_error_name
            .and_then(|f| unsafe { pcwstr_to_string(f(hr)) });

        let (dom_error, msg) = match code {
            HRESULT_ERROR_CANCELLED | HRESULT_NTE_USER_CANCELLED => (
                "NotAllowedError",
                "The WebAuthn operation was cancelled or not allowed.",
            ),
            HRESULT_ERROR_TIMEOUT => ("NotAllowedError", "The WebAuthn operation timed out."),
            HRESULT_NTE_NOT_FOUND => ("NotAllowedError", "No matching credential was found."),
            HRESULT_NTE_EXISTS => (
                "InvalidStateError",
                "The authenticator already contains an excluded credential.",
            ),
            HRESULT_NTE_NOT_SUPPORTED => (
                "NotSupportedError",
                "The requested WebAuthn operation is not supported.",
            ),
            HRESULT_NTE_INVALID_PARAMETER | HRESULT_E_INVALIDARG => (
                "NotSupportedError",
                "Invalid WebAuthn parameters were supplied.",
            ),
            _ => {
                let dom = match win_name.as_deref() {
                    Some(
                        name @ ("NotAllowedError" | "InvalidStateError" | "NotSupportedError"
                        | "ConstraintError" | "SecurityError" | "AbortError"),
                    ) => name,
                    _ => "UnknownError",
                };
                return (
                    dom.to_string(),
                    format!(
                        "Windows WebAuthn failed ({}0x{:08X})",
                        win_name
                            .as_deref()
                            .map(|n| format!("{n}, "))
                            .unwrap_or_default(),
                        code as u32
                    ),
                );
            }
        };

        (
            dom_error.to_string(),
            format!("{msg} (HRESULT 0x{:08X})", code as u32),
        )
    }

    struct PreparedCredentialList {
        _ids: Vec<Vec<u8>>,
        _types: Vec<Vec<u16>>,
        _items: Vec<WebAuthnCredentialEx>,
        _ptrs: Vec<*mut WebAuthnCredentialEx>,
        list: WebAuthnCredentialList,
    }

    impl PreparedCredentialList {
        fn build(descriptors: &[WebAuthnCredentialDescriptor]) -> Result<Option<Self>, String> {
            if descriptors.is_empty() {
                return Ok(None);
            }
            let mut ids = Vec::with_capacity(descriptors.len());
            let mut types = Vec::with_capacity(descriptors.len());
            for desc in descriptors {
                let id_bytes = hex::decode(desc.id_hex.trim())
                    .map_err(|e| format!("Invalid credential idHex: {e}"))?;
                let cred_type = to_wide_null(desc.r#type.as_deref().unwrap_or("public-key"));
                ids.push(id_bytes);
                types.push(cred_type);
            }
            let mut items = Vec::with_capacity(descriptors.len());
            for (i, desc) in descriptors.iter().enumerate() {
                items.push(WebAuthnCredentialEx {
                    dw_version: WEBAUTHN_CREDENTIAL_EX_CURRENT_VERSION,
                    cb_id: ids[i].len() as u32,
                    pb_id: ids[i].as_mut_ptr(),
                    pwsz_credential_type: types[i].as_ptr(),
                    dw_transports: encode_transports(&desc.transports),
                });
            }
            let mut ptrs: Vec<*mut WebAuthnCredentialEx> =
                items.iter_mut().map(|c| c as *mut _).collect();
            let list = WebAuthnCredentialList {
                c_credentials: ptrs.len() as u32,
                pp_credentials: ptrs.as_mut_ptr(),
            };
            Ok(Some(Self {
                _ids: ids,
                _types: types,
                _items: items,
                _ptrs: ptrs,
                list,
            }))
        }

        fn as_ptr(&self) -> *const WebAuthnCredentialList {
            &self.list
        }
    }

    fn decode_cose_spki_from_auth_data(auth_data: &[u8]) -> (Option<i32>, Option<String>) {
        // authData layout: rpIdHash(32) + flags(1) + signCount(4) + [aaguid(16) + credIdLen(2) + credId + coseKey]
        if auth_data.len() < 55 || (auth_data[32] & 0x40) == 0 {
            return (None, None);
        }
        let cred_id_len = u16::from_be_bytes([auth_data[53], auth_data[54]]) as usize;
        let cose_start = 55 + cred_id_len;
        if cose_start >= auth_data.len() {
            return (None, None);
        }

        // Minimal self-contained CBOR parser for flat COSE_Key integer-keyed maps (no serde_cbor dependency)
        enum CborItem<'a> {
            Int(i128),
            Bytes(&'a [u8]),
            Other,
        }
        fn read_arg(data: &[u8], pos: &mut usize, add: u8) -> Option<usize> {
            match add {
                0..=23 => Some(add as usize),
                24 => {
                    let b = *data.get(*pos)?;
                    *pos += 1;
                    Some(b as usize)
                }
                25 => {
                    let s = data.get(*pos..*pos + 2)?;
                    *pos += 2;
                    Some(u16::from_be_bytes([s[0], s[1]]) as usize)
                }
                26 => {
                    let s = data.get(*pos..*pos + 4)?;
                    *pos += 4;
                    Some(u32::from_be_bytes([s[0], s[1], s[2], s[3]]) as usize)
                }
                _ => None,
            }
        }
        fn read_item<'a>(data: &'a [u8], pos: &mut usize) -> Option<CborItem<'a>> {
            let head = *data.get(*pos)?;
            *pos += 1;
            let major = head >> 5;
            let add = head & 0x1f;
            let val = read_arg(data, pos, add)?;
            match major {
                0 => Some(CborItem::Int(val as i128)),
                1 => Some(CborItem::Int(-1 - (val as i128))),
                2 => {
                    let slice = data.get(*pos..*pos + val)?;
                    *pos += val;
                    Some(CborItem::Bytes(slice))
                }
                3 => {
                    let _ = data.get(*pos..*pos + val)?;
                    *pos += val;
                    Some(CborItem::Other)
                }
                4 => {
                    for _ in 0..val {
                        read_item(data, pos)?;
                    }
                    Some(CborItem::Other)
                }
                5 => {
                    for _ in 0..val {
                        read_item(data, pos)?;
                        read_item(data, pos)?;
                    }
                    Some(CborItem::Other)
                }
                _ => Some(CborItem::Other),
            }
        }

        let cose = &auth_data[cose_start..];
        let mut pos = 0usize;
        let head = match cose.get(pos) {
            Some(&b) if (b >> 5) == 5 => {
                pos += 1;
                b
            }
            _ => return (None, None),
        };
        let Some(pair_count) = read_arg(cose, &mut pos, head & 0x1f) else {
            return (None, None);
        };

        let mut kty: Option<i128> = None;
        let mut alg: Option<i32> = None;
        let mut param_x: Option<&[u8]> = None;
        let mut param_y: Option<&[u8]> = None;

        for _ in 0..pair_count {
            let Some(k) = read_item(cose, &mut pos) else {
                return (None, None);
            };
            let Some(v) = read_item(cose, &mut pos) else {
                return (None, None);
            };
            if let CborItem::Int(key_id) = k {
                match (key_id, v) {
                    (1, CborItem::Int(n)) => kty = Some(n),
                    (3, CborItem::Int(n)) => alg = Some(n as i32),
                    (-2, CborItem::Bytes(b)) => param_x = Some(b),
                    (-3, CborItem::Bytes(b)) => param_y = Some(b),
                    _ => {}
                }
            }
        }

        // Build DER SubjectPublicKeyInfo for ES256 (P-256) or EdDSA (Ed25519)
        let spki_hex = match (kty, alg) {
            (Some(2), Some(-7)) => {
                // EC2 P-256: -2 = x (32 bytes), -3 = y (32 bytes)
                if let (Some(x), Some(y)) = (param_x, param_y) {
                    if x.len() == 32 && y.len() == 32 {
                        let mut der = vec![
                            0x30, 0x59, // SEQUENCE (89 bytes)
                            0x30, 0x13, // SEQUENCE (19 bytes) AlgorithmIdentifier
                            0x06, 0x07, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01, // id-ecPublicKey
                            0x06, 0x08, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07, // prime256v1
                            0x03, 0x42, 0x00, 0x04, // BIT STRING (66 bytes), 0 unused bits, uncompressed 0x04
                        ];
                        der.extend_from_slice(x);
                        der.extend_from_slice(y);
                        Some(hex::encode(der))
                    } else {
                        None
                    }
                } else {
                    None
                }
            }
            (Some(1), Some(-8)) => {
                // OKP Ed25519: -2 = pubkey (32 bytes)
                if let Some(pk) = param_x {
                    if pk.len() == 32 {
                        let mut der = vec![
                            0x30, 0x2A, // SEQUENCE (42 bytes)
                            0x30, 0x05, // SEQUENCE (5 bytes)
                            0x06, 0x03, 0x2B, 0x65, 0x70, // id-Ed25519
                            0x03, 0x21, 0x00, // BIT STRING (33 bytes), 0 unused bits
                        ];
                        der.extend_from_slice(pk);
                        Some(hex::encode(der))
                    } else {
                        None
                    }
                } else {
                    None
                }
            }
            _ => None,
        };

        (alg, spki_hex)
    }

    pub fn webauthn_is_supported() -> bool {
        load_api().is_some()
    }

    pub fn webauthn_get_api_version() -> u32 {
        let Some(api) = load_api() else {
            return 0;
        };
        unsafe { (api.get_api_version_number)() }
    }

    pub fn webauthn_is_uvpaa() -> bool {
        let Some(api) = load_api() else {
            return false;
        };
        let mut available = BOOL(0);
        let hr = unsafe { (api.is_uvpaa)(&mut available) };
        hr.is_ok() && available.as_bool()
    }

    pub fn webauthn_get_assertion(hwnd_isize: i64, req: WebAuthnGetRequest) -> WebAuthnGetResponse {
        let Some(api) = load_api() else {
            return WebAuthnGetResponse::unsupported(
                "Windows WebAuthn API (webauthn.dll) is unavailable on this system.",
            );
        };
        let _com = ComGuard::enter();
        let api_version = unsafe { (api.get_api_version_number)() };

        let allow_list = match PreparedCredentialList::build(&req.allow_credentials) {
            Ok(list) => list,
            Err(err) => return WebAuthnGetResponse::err("NotSupportedError", err, Some(api_version), None),
        };

        let rp_id_w = to_wide_null(&req.rp_id);
        let hash_alg_w = to_wide_null("SHA-256");
        let mut client_data_bytes = req.client_data_json.into_bytes();

        let client_data = WebAuthnClientData {
            dw_version: WEBAUTHN_CLIENT_DATA_CURRENT_VERSION,
            cb_client_data_json: client_data_bytes.len() as u32,
            pb_client_data_json: client_data_bytes.as_mut_ptr(),
            pwsz_hash_alg_id: hash_alg_w.as_ptr(),
        };

        let options_version = if api_version >= 6 {
            WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS_VERSION_6
        } else if api_version >= 2 {
            WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS_VERSION_4
        } else {
            WEBAUTHN_AUTHENTICATOR_GET_ASSERTION_OPTIONS_VERSION_1
        };

        let options = WebAuthnAuthenticatorGetAssertionOptions {
            dw_version: options_version,
            dw_timeout_milliseconds: req.timeout_ms.unwrap_or(60_000),
            credential_list: WebAuthnCredentials {
                c_credentials: 0,
                p_credentials: std::ptr::null_mut(),
            },
            extensions: WebAuthnExtensions {
                c_extensions: 0,
                p_extensions: std::ptr::null_mut(),
            },
            dw_authenticator_attachment: WEBAUTHN_AUTHENTICATOR_ATTACHMENT_ANY,
            dw_user_verification_requirement: parse_user_verification(
                req.user_verification.as_deref(),
            ),
            dw_flags: 0,
            pwsz_u2f_app_id: std::ptr::null(),
            pb_u2f_app_id: std::ptr::null_mut(),
            p_cancellation_id: std::ptr::null(),
            p_allow_credential_list: allow_list
                .as_ref()
                .map(|l| l.as_ptr())
                .unwrap_or(std::ptr::null()),
            dw_cred_large_blob_operation: 0,
            cb_cred_large_blob: 0,
            pb_cred_large_blob: std::ptr::null_mut(),
            p_hmac_secret_salt_values: std::ptr::null_mut(),
            b_browser_in_private_mode: if req.is_in_private.unwrap_or(false) { 1 } else { 0 },
        };

        let mut assertion_ptr: *mut WebAuthnAssertion = std::ptr::null_mut();
        let hr = unsafe {
            (api.get_assertion)(
                resolve_hwnd(hwnd_isize),
                PCWSTR(rp_id_w.as_ptr()),
                &client_data,
                &options,
                &mut assertion_ptr,
            )
        };
        let _scoped = ScopedAssertion {
            ptr: assertion_ptr,
            free_fn: api.free_assertion,
        };

        if hr.is_err() || assertion_ptr.is_null() {
            let (dom_err, msg) = map_hresult(api, hr);
            return WebAuthnGetResponse::err(
                dom_err,
                msg,
                Some(api_version),
                Some(format!("0x{:08X}", hr.0 as u32)),
            );
        }

        unsafe {
            let a = &*assertion_ptr;
            let used_transport_list = if a.dw_version >= 4 {
                decode_transports(a.dw_used_transport)
            } else {
                Vec::new()
            };
            let used_transport = used_transport_list.first().cloned();
            let authenticator_attachment = if a.dw_version >= 4 {
                if (a.dw_used_transport & WEBAUTHN_CTAP_TRANSPORT_INTERNAL) != 0 {
                    Some("platform".to_string())
                } else if a.dw_used_transport != 0 {
                    Some("cross-platform".to_string())
                } else {
                    None
                }
            } else {
                None
            };
            WebAuthnGetResponse {
                ok: true,
                unsupported: false,
                dom_error: None,
                error: None,
                api_version: Some(api_version),
                hresult_hex: Some(format!("0x{:08X}", hr.0 as u32)),
                credential_id_hex: ptr_to_hex(a.credential.pb_id, a.credential.cb_id),
                authenticator_data_hex: ptr_to_hex(a.pb_authenticator_data, a.cb_authenticator_data),
                signature_hex: ptr_to_hex(a.pb_signature, a.cb_signature),
                user_handle_hex: ptr_to_hex(a.pb_user_id, a.cb_user_id),
                used_transport,
                authenticator_attachment,
            }
        }
    }

    pub fn webauthn_make_credential(
        hwnd_isize: i64,
        req: WebAuthnCreateRequest,
    ) -> WebAuthnCreateResponse {
        let Some(api) = load_api() else {
            return WebAuthnCreateResponse::unsupported(
                "Windows WebAuthn API (webauthn.dll) is unavailable on this system.",
            );
        };
        let _com = ComGuard::enter();
        let api_version = unsafe { (api.get_api_version_number)() };

        let mut user_id_bytes = match hex::decode(req.user.id_hex.trim()) {
            Ok(b) => b,
            Err(err) => {
                return WebAuthnCreateResponse::err(
                    "NotSupportedError",
                    format!("Invalid user.idHex: {err}"),
                    Some(api_version),
                    None,
                )
            }
        };

        let exclude_list = match PreparedCredentialList::build(&req.exclude_credentials) {
            Ok(list) => list,
            Err(err) => {
                return WebAuthnCreateResponse::err("NotSupportedError", err, Some(api_version), None)
            }
        };

        let rp_id_w = to_wide_null(&req.rp.id);
        let rp_name_w = to_wide_null(&req.rp.name);
        let rp_icon_w = req.rp.icon.as_deref().map(to_wide_null);
        let rp_info = WebAuthnRpEntityInformation {
            dw_version: WEBAUTHN_RP_ENTITY_INFORMATION_CURRENT_VERSION,
            pwsz_id: rp_id_w.as_ptr(),
            pwsz_name: rp_name_w.as_ptr(),
            pwsz_icon: rp_icon_w
                .as_ref()
                .map(|v| v.as_ptr())
                .unwrap_or(std::ptr::null()),
        };

        let user_name_w = to_wide_null(&req.user.name);
        let user_display_w = to_wide_null(&req.user.display_name);
        let user_icon_w = req.user.icon.as_deref().map(to_wide_null);
        let user_info = WebAuthnUserEntityInformation {
            dw_version: WEBAUTHN_USER_ENTITY_INFORMATION_CURRENT_VERSION,
            cb_id: user_id_bytes.len() as u32,
            pb_id: user_id_bytes.as_mut_ptr(),
            pwsz_name: user_name_w.as_ptr(),
            pwsz_icon: user_icon_w
                .as_ref()
                .map(|v| v.as_ptr())
                .unwrap_or(std::ptr::null()),
            pwsz_display_name: user_display_w.as_ptr(),
        };

        let params_input = if req.pub_key_cred_params.is_empty() {
            vec![
                WebAuthnPubKeyCredParam {
                    r#type: Some("public-key".to_string()),
                    alg: -7,
                },
                WebAuthnPubKeyCredParam {
                    r#type: Some("public-key".to_string()),
                    alg: -257,
                },
            ]
        } else {
            req.pub_key_cred_params.clone()
        };

        let param_types_w: Vec<Vec<u16>> = params_input
            .iter()
            .map(|p| to_wide_null(p.r#type.as_deref().unwrap_or("public-key")))
            .collect();
        let mut cose_params: Vec<WebAuthnCoseCredentialParameter> = params_input
            .iter()
            .enumerate()
            .map(|(i, p)| WebAuthnCoseCredentialParameter {
                dw_version: WEBAUTHN_COSE_CREDENTIAL_PARAMETER_CURRENT_VERSION,
                pwsz_credential_type: param_types_w[i].as_ptr(),
                l_alg: p.alg,
            })
            .collect();
        let pub_key_cred_params = WebAuthnCoseCredentialParameters {
            c_credential_parameters: cose_params.len() as u32,
            p_credential_parameters: cose_params.as_mut_ptr(),
        };

        let hash_alg_w = to_wide_null("SHA-256");
        let mut client_data_bytes = req.client_data_json.into_bytes();
        let client_data = WebAuthnClientData {
            dw_version: WEBAUTHN_CLIENT_DATA_CURRENT_VERSION,
            cb_client_data_json: client_data_bytes.len() as u32,
            pb_client_data_json: client_data_bytes.as_mut_ptr(),
            pwsz_hash_alg_id: hash_alg_w.as_ptr(),
        };

        let require_rk = req.require_resident_key.unwrap_or(false)
            || req.resident_key.as_deref() == Some("required");
        let prefer_rk = req.resident_key.as_deref() == Some("preferred");

        let options_version = if api_version >= 4 {
            WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS_VERSION_5
        } else if api_version >= 2 {
            WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS_VERSION_3
        } else {
            WEBAUTHN_AUTHENTICATOR_MAKE_CREDENTIAL_OPTIONS_VERSION_1
        };

        let options = WebAuthnAuthenticatorMakeCredentialOptions {
            dw_version: options_version,
            dw_timeout_milliseconds: req.timeout_ms.unwrap_or(60_000),
            credential_list: WebAuthnCredentials {
                c_credentials: 0,
                p_credentials: std::ptr::null_mut(),
            },
            extensions: WebAuthnExtensions {
                c_extensions: 0,
                p_extensions: std::ptr::null_mut(),
            },
            dw_authenticator_attachment: parse_attachment(req.authenticator_attachment.as_deref()),
            b_require_resident_key: if require_rk { 1 } else { 0 },
            dw_user_verification_requirement: parse_user_verification(
                req.user_verification.as_deref(),
            ),
            dw_attestation_conveyance_preference: parse_attestation(req.attestation.as_deref()),
            dw_flags: 0,
            p_cancellation_id: std::ptr::null(),
            p_exclude_credential_list: exclude_list
                .as_ref()
                .map(|l| l.as_ptr())
                .unwrap_or(std::ptr::null()),
            dw_enterprise_attestation: 0,
            dw_large_blob_support: 0,
            b_prefer_resident_key: if prefer_rk { 1 } else { 0 },
            b_browser_in_private_mode: if req.is_in_private.unwrap_or(false) { 1 } else { 0 },
        };

        let mut attestation_ptr: *mut WebAuthnCredentialAttestation = std::ptr::null_mut();
        let hr = unsafe {
            (api.make_credential)(
                resolve_hwnd(hwnd_isize),
                &rp_info,
                &user_info,
                &pub_key_cred_params,
                &client_data,
                &options,
                &mut attestation_ptr,
            )
        };
        let _scoped = ScopedCredentialAttestation {
            ptr: attestation_ptr,
            free_fn: api.free_credential_attestation,
        };

        if hr.is_err() || attestation_ptr.is_null() {
            let (dom_err, msg) = map_hresult(api, hr);
            return WebAuthnCreateResponse::err(
                dom_err,
                msg,
                Some(api_version),
                Some(format!("0x{:08X}", hr.0 as u32)),
            );
        }

        unsafe {
            let att = &*attestation_ptr;
            let transports = if att.dw_version >= 3 {
                decode_transports(att.dw_used_transport)
            } else {
                Vec::new()
            };
            let authenticator_attachment = if att.dw_version >= 3 {
                if (att.dw_used_transport & WEBAUTHN_CTAP_TRANSPORT_INTERNAL) != 0 {
                    Some("platform".to_string())
                } else if att.dw_used_transport != 0 {
                    Some("cross-platform".to_string())
                } else {
                    None
                }
            } else {
                None
            };
            let (public_key_algorithm, public_key_spki_hex) = if !att.pb_authenticator_data.is_null() && att.cb_authenticator_data > 0 {
                let auth_slice = std::slice::from_raw_parts(att.pb_authenticator_data, att.cb_authenticator_data as usize);
                decode_cose_spki_from_auth_data(auth_slice)
            } else {
                (None, None)
            };
            WebAuthnCreateResponse {
                ok: true,
                unsupported: false,
                dom_error: None,
                error: None,
                api_version: Some(api_version),
                hresult_hex: Some(format!("0x{:08X}", hr.0 as u32)),
                credential_id_hex: ptr_to_hex(att.pb_credential_id, att.cb_credential_id),
                attestation_object_hex: ptr_to_hex(
                    att.pb_attestation_object,
                    att.cb_attestation_object,
                ),
                authenticator_data_hex: ptr_to_hex(
                    att.pb_authenticator_data,
                    att.cb_authenticator_data,
                ),
                transports,
                authenticator_attachment,
                public_key_spki_hex,
                public_key_algorithm,
            }
        }
    }
}

#[cfg(not(windows))]
mod platform {
    use super::*;

    #[allow(dead_code)]
    fn decode_cose_spki_from_auth_data(auth_data: &[u8]) -> (Option<i32>, Option<String>) {
        // authData layout: rpIdHash(32) + flags(1) + signCount(4) + [aaguid(16) + credIdLen(2) + credId + coseKey]
        if auth_data.len() < 55 || (auth_data[32] & 0x40) == 0 {
            return (None, None);
        }
        let cred_id_len = u16::from_be_bytes([auth_data[53], auth_data[54]]) as usize;
        let cose_start = 55 + cred_id_len;
        if cose_start >= auth_data.len() {
            return (None, None);
        }

        // Minimal self-contained CBOR parser for flat COSE_Key integer-keyed maps (no serde_cbor dependency)
        enum CborItem<'a> {
            Int(i128),
            Bytes(&'a [u8]),
            Other,
        }
        fn read_arg(data: &[u8], pos: &mut usize, add: u8) -> Option<usize> {
            match add {
                0..=23 => Some(add as usize),
                24 => {
                    let b = *data.get(*pos)?;
                    *pos += 1;
                    Some(b as usize)
                }
                25 => {
                    let s = data.get(*pos..*pos + 2)?;
                    *pos += 2;
                    Some(u16::from_be_bytes([s[0], s[1]]) as usize)
                }
                26 => {
                    let s = data.get(*pos..*pos + 4)?;
                    *pos += 4;
                    Some(u32::from_be_bytes([s[0], s[1], s[2], s[3]]) as usize)
                }
                _ => None,
            }
        }
        fn read_item<'a>(data: &'a [u8], pos: &mut usize) -> Option<CborItem<'a>> {
            let head = *data.get(*pos)?;
            *pos += 1;
            let major = head >> 5;
            let add = head & 0x1f;
            let val = read_arg(data, pos, add)?;
            match major {
                0 => Some(CborItem::Int(val as i128)),
                1 => Some(CborItem::Int(-1 - (val as i128))),
                2 => {
                    let slice = data.get(*pos..*pos + val)?;
                    *pos += val;
                    Some(CborItem::Bytes(slice))
                }
                3 => {
                    let _ = data.get(*pos..*pos + val)?;
                    *pos += val;
                    Some(CborItem::Other)
                }
                4 => {
                    for _ in 0..val {
                        read_item(data, pos)?;
                    }
                    Some(CborItem::Other)
                }
                5 => {
                    for _ in 0..val {
                        read_item(data, pos)?;
                        read_item(data, pos)?;
                    }
                    Some(CborItem::Other)
                }
                _ => Some(CborItem::Other),
            }
        }

        let cose = &auth_data[cose_start..];
        let mut pos = 0usize;
        let head = match cose.get(pos) {
            Some(&b) if (b >> 5) == 5 => {
                pos += 1;
                b
            }
            _ => return (None, None),
        };
        let Some(pair_count) = read_arg(cose, &mut pos, head & 0x1f) else {
            return (None, None);
        };

        let mut kty: Option<i128> = None;
        let mut alg: Option<i32> = None;
        let mut param_x: Option<&[u8]> = None;
        let mut param_y: Option<&[u8]> = None;

        for _ in 0..pair_count {
            let Some(k) = read_item(cose, &mut pos) else {
                return (None, None);
            };
            let Some(v) = read_item(cose, &mut pos) else {
                return (None, None);
            };
            if let CborItem::Int(key_id) = k {
                match (key_id, v) {
                    (1, CborItem::Int(n)) => kty = Some(n),
                    (3, CborItem::Int(n)) => alg = Some(n as i32),
                    (-2, CborItem::Bytes(b)) => param_x = Some(b),
                    (-3, CborItem::Bytes(b)) => param_y = Some(b),
                    _ => {}
                }
            }
        }

        // Build DER SubjectPublicKeyInfo for ES256 (P-256) or EdDSA (Ed25519)
        let spki_hex = match (kty, alg) {
            (Some(2), Some(-7)) => {
                // EC2 P-256: -2 = x (32 bytes), -3 = y (32 bytes)
                if let (Some(x), Some(y)) = (param_x, param_y) {
                    if x.len() == 32 && y.len() == 32 {
                        let mut der = vec![
                            0x30, 0x59, // SEQUENCE (89 bytes)
                            0x30, 0x13, // SEQUENCE (19 bytes) AlgorithmIdentifier
                            0x06, 0x07, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01, // id-ecPublicKey
                            0x06, 0x08, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x03, 0x01, 0x07, // prime256v1
                            0x03, 0x42, 0x00, 0x04, // BIT STRING (66 bytes), 0 unused bits, uncompressed 0x04
                        ];
                        der.extend_from_slice(x);
                        der.extend_from_slice(y);
                        Some(hex::encode(der))
                    } else {
                        None
                    }
                } else {
                    None
                }
            }
            (Some(1), Some(-8)) => {
                // OKP Ed25519: -2 = pubkey (32 bytes)
                if let Some(pk) = param_x {
                    if pk.len() == 32 {
                        let mut der = vec![
                            0x30, 0x2A, // SEQUENCE (42 bytes)
                            0x30, 0x05, // SEQUENCE (5 bytes)
                            0x06, 0x03, 0x2B, 0x65, 0x70, // id-Ed25519
                            0x03, 0x21, 0x00, // BIT STRING (33 bytes), 0 unused bits
                        ];
                        der.extend_from_slice(pk);
                        Some(hex::encode(der))
                    } else {
                        None
                    }
                } else {
                    None
                }
            }
            _ => None,
        };

        (alg, spki_hex)
    }

    pub fn webauthn_is_supported() -> bool {
        false
    }

    pub fn webauthn_get_api_version() -> u32 {
        0
    }

    pub fn webauthn_is_uvpaa() -> bool {
        false
    }

    pub fn webauthn_get_assertion(_hwnd_isize: i64, _req: WebAuthnGetRequest) -> WebAuthnGetResponse {
        WebAuthnGetResponse::unsupported("Windows WebAuthn is only supported on Windows.")
    }

    pub fn webauthn_make_credential(
        _hwnd_isize: i64,
        _req: WebAuthnCreateRequest,
    ) -> WebAuthnCreateResponse {
        WebAuthnCreateResponse::unsupported("Windows WebAuthn is only supported on Windows.")
    }
}

pub use platform::{
    webauthn_get_api_version, webauthn_get_assertion, webauthn_is_supported, webauthn_is_uvpaa,
    webauthn_make_credential,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_webauthn_api_version_and_uvpaa() {
        #[cfg(windows)]
        {
            assert!(webauthn_is_supported());
            assert!(webauthn_get_api_version() >= 1);
            let _ = webauthn_is_uvpaa();
        }
        #[cfg(not(windows))]
        {
            assert!(!webauthn_is_supported());
            assert_eq!(webauthn_get_api_version(), 0);
            assert!(!webauthn_is_uvpaa());
        }
    }

    #[cfg(all(windows, target_pointer_width = "64"))]
    #[test]
    fn test_webauthn_win64_struct_offsets() {
        use std::mem::offset_of;
        assert_eq!(offset_of!(platform::WebAuthnAuthenticatorMakeCredentialOptions, dw_flags), 56);
        assert_eq!(offset_of!(platform::WebAuthnAuthenticatorMakeCredentialOptions, p_cancellation_id), 64);
        assert_eq!(offset_of!(platform::WebAuthnAuthenticatorMakeCredentialOptions, p_exclude_credential_list), 72);
        assert_eq!(offset_of!(platform::WebAuthnAuthenticatorMakeCredentialOptions, b_browser_in_private_mode), 92);

        assert_eq!(offset_of!(platform::WebAuthnAuthenticatorGetAssertionOptions, dw_flags), 48);
        assert_eq!(offset_of!(platform::WebAuthnAuthenticatorGetAssertionOptions, p_cancellation_id), 72);
        assert_eq!(offset_of!(platform::WebAuthnAuthenticatorGetAssertionOptions, p_allow_credential_list), 80);
        assert_eq!(offset_of!(platform::WebAuthnAuthenticatorGetAssertionOptions, b_browser_in_private_mode), 112);

        assert_eq!(offset_of!(platform::WebAuthnAssertion, dw_used_transport), 120);
    }
}
