use std::collections::{HashMap, HashSet};
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::webview::{
    DownloadEvent, NewWindowResponse, PageLoadEvent, PermissionKind, PermissionResponse,
};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, Runtime, Url, Webview,
    WebviewBuilder, WebviewUrl, Window,
};

use crate::{db, AppState};

pub const WHATSAPP_WEB_URL: &str = "https://web.whatsapp.com";

// WhatsApp Web rejects bare Linux webview UA strings on initial load; provide
// a standard desktop browser UA unless the user specifies an override. The
// identity follows the host OS so WhatsApp enables the right browser path
// (notably on Windows/WebView2 where calling requires a Windows browser UA).
const CHROME_DESKTOP_VERSION: &str = "131.0.0.0";
const SAFARI_DESKTOP_VERSION: &str = "18.3";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TargetOs {
    Linux,
    Windows,
    MacOs,
}

fn host_os() -> TargetOs {
    if cfg!(target_os = "windows") {
        TargetOs::Windows
    } else if cfg!(target_os = "macos") {
        TargetOs::MacOs
    } else {
        TargetOs::Linux
    }
}

fn device_arch_for_ua() -> &'static str {
    device_arch_for_ua_arch(std::env::consts::ARCH)
}

fn device_arch_for_ua_arch(arch: &str) -> &str {
    match arch {
        "x86_64" => "x86_64",
        "x86" => "i686",
        "aarch64" => "aarch64",
        "arm" => "armv7l",
        other => other,
    }
}

fn platform_for_os(os: TargetOs, arch: &str) -> String {
    match os {
        TargetOs::Linux => format!("Linux {}", device_arch_for_ua_arch(arch)),
        TargetOs::Windows => "Win32".to_string(),
        TargetOs::MacOs => "MacIntel".to_string(),
    }
}

fn desktop_user_agent_for(os: TargetOs, arch: &str) -> String {
    match os {
        TargetOs::Linux => format!(
            "Mozilla/5.0 (X11; Linux {arch}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{CHROME_DESKTOP_VERSION} Safari/537.36",
            arch = device_arch_for_ua_arch(arch),
        ),
        TargetOs::Windows => format!(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{CHROME_DESKTOP_VERSION} Safari/537.36"
        ),
        TargetOs::MacOs => format!(
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/{SAFARI_DESKTOP_VERSION} Safari/605.1.15"
        ),
    }
}

fn device_platform() -> String {
    platform_for_os(host_os(), std::env::consts::ARCH)
}

fn default_desktop_ua() -> String {
    desktop_user_agent_for(host_os(), std::env::consts::ARCH)
}

/// Keep `navigator.platform` consistent with the effective User-Agent,
/// including per-account custom overrides.
fn platform_for_user_agent(ua: &str) -> String {
    let lower = ua.to_ascii_lowercase();
    if lower.contains("windows") {
        return "Win32".to_string();
    }
    if lower.contains("macintosh") || lower.contains("mac os x") {
        return "MacIntel".to_string();
    }
    if lower.contains("linux") || lower.contains("x11") {
        for arch in ["x86_64", "aarch64", "armv7l", "i686", "i386"] {
            if lower.contains(arch) {
                return format!("Linux {arch}");
            }
        }
        return format!("Linux {}", device_arch_for_ua());
    }
    device_platform()
}

fn effective_user_agent(account: &db::Account) -> String {
    account
        .user_agent
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(default_desktop_ua)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StageBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncViewsInput {
    pub active_id: Option<String>,
    pub visible: bool,
    pub bounds: Option<StageBounds>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnreadEventPayload {
    pub id: String,
    pub unread: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadEventPayload {
    pub id: String,
    pub status: &'static str,
    pub url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadEventPayload {
    pub id: String,
    pub status: &'static str,
    pub filename: String,
    pub path: Option<String>,
    pub success: Option<bool>,
}

#[cfg(target_os = "linux")]
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationSoundPayload {
    pub account_id: String,
    pub sound: String,
}

#[derive(Clone)]
struct NotificationPatch {
    enabled: bool,
    hide_names: bool,
    label: String,
    sound_override: bool,
}

impl Default for NotificationPatch {
    fn default() -> Self {
        Self {
            enabled: true,
            hide_names: false,
            label: "Antara".into(),
            sound_override: false,
        }
    }
}

fn notification_patch(
    account: &db::Account,
    settings: &HashMap<String, String>,
) -> NotificationPatch {
    NotificationPatch {
        enabled: parse_setting_bool(settings, "notifications.enabled", true),
        hide_names: parse_setting_bool(settings, "notifications.hideNames", false),
        label: account.name.clone(),
        sound_override: account.notification_sound.is_some(),
    }
}

pub fn webview_label(account_id: &str) -> String {
    format!("wa-{account_id}")
}

/// Accounts whose WhatsApp webview is currently hidden. Kept in a process-wide
/// set so repeated view syncs don't re-run pause scripts on every resize.
fn hidden_accounts() -> &'static Mutex<HashSet<String>> {
    static HIDDEN: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    HIDDEN.get_or_init(|| Mutex::new(HashSet::new()))
}

fn mark_account_hidden(account_id: &str) -> bool {
    hidden_accounts()
        .lock()
        .map(|mut set| set.insert(account_id.to_string()))
        .unwrap_or(false)
}

fn mark_account_visible(account_id: &str) {
    if let Ok(mut set) = hidden_accounts().lock() {
        set.remove(account_id);
    }
}

fn is_account_hidden(account_id: &str) -> bool {
    hidden_accounts()
        .lock()
        .map(|set| set.contains(account_id))
        .unwrap_or(false)
}

/// Tracks the persistent-cookie mode each live account webview was created
/// with so a setting change can recreate just that webview.
fn account_persistent_cookies() -> &'static Mutex<HashMap<String, bool>> {
    static MODES: OnceLock<Mutex<HashMap<String, bool>>> = OnceLock::new();
    MODES.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Last "Save As" directory chosen per account while the app is running.
fn last_save_directories() -> &'static Mutex<HashMap<String, PathBuf>> {
    static DIRS: OnceLock<Mutex<HashMap<String, PathBuf>>> = OnceLock::new();
    DIRS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Downloads that were accepted by the download handler but have not finished
/// yet, keyed by source URL (in memory only; never logged). The value keeps the
/// account id and destination path so shutdown can remove partial files.
fn active_downloads() -> &'static Mutex<HashMap<String, (String, PathBuf)>> {
    static DOWNLOADS: OnceLock<Mutex<HashMap<String, (String, PathBuf)>>> = OnceLock::new();
    DOWNLOADS.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn take_active_downloads() -> Vec<(String, PathBuf)> {
    active_downloads()
        .lock()
        .map(|mut downloads| downloads.drain().map(|(_, value)| value).collect())
        .unwrap_or_default()
}

/// Delete partially written files left behind by downloads interrupted during
/// shutdown. Returns how many files were removed.
pub fn remove_incomplete_downloads(downloads: Vec<(String, PathBuf)>) -> usize {
    let mut removed = 0;
    for (account_id, path) in downloads {
        match std::fs::remove_file(&path) {
            Ok(()) => removed += 1,
            Err(err) if err.kind() == io::ErrorKind::NotFound => {}
            Err(err) => {
                log::warn!("failed to remove incomplete download for account {account_id}: {err}");
            }
        }
    }
    removed
}

pub fn forget_account_runtime(account_id: &str) {
    if let Ok(mut set) = hidden_accounts().lock() {
        set.remove(account_id);
    }
    if let Ok(mut modes) = account_persistent_cookies().lock() {
        modes.remove(account_id);
    }
    if let Ok(mut dirs) = last_save_directories().lock() {
        dirs.remove(account_id);
    }
}

/// Destroy a webview and wait until the runtime has actually removed it on the
/// main thread before returning. Used when an account is evicted while it stays
/// enabled, so the following sync can rebuild it from scratch without racing a
/// half-closed webview (same barrier as `close_webview_and_wait` in lib.rs).
pub(crate) fn close_webview_blocking<R: Runtime>(app: &AppHandle<R>, wv: &Webview<R>) {
    let label = wv.label().to_string();
    let _ = wv.hide();
    if let Err(err) = wv.close() {
        log::warn!("failed to close webview {label}: {err}");
    }
    let (tx, rx) = std::sync::mpsc::channel();
    if app
        .run_on_main_thread(move || {
            let _ = tx.send(());
        })
        .is_ok()
    {
        let _ = rx.recv_timeout(Duration::from_secs(2));
    }
}

/// Media diagnostics are opt-in: they add a per-second JS timer, a lot of
/// document-title churn (one UI-process round trip each time) and GStreamer
/// DEBUG logging that is heavy enough to make video playback stutter. Only
/// enable them when actively debugging media issues.
fn media_diagnostics_enabled() -> bool {
    cfg!(debug_assertions)
        && std::env::var_os("ANTARA_MEDIA_DIAG")
            .map(|value| value != "0")
            .unwrap_or(false)
}

/// TEMP media diagnostics: append host-side events to a file so playback
/// problems can be correlated with WebKit/GStreamer logs.
fn media_debug_log(message: &str) {
    #[cfg(debug_assertions)]
    {
        if !media_diagnostics_enabled() {
            return;
        }
        use std::io::Write;
        let dir = if cfg!(target_os = "linux") {
            std::path::PathBuf::from("/tmp/opencode/antara-media")
        } else {
            std::env::temp_dir().join("antara-media")
        };
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("events.log"))
        {
            let secs = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs_f64())
                .unwrap_or(0.0);
            let _ = writeln!(file, "{secs:.2} {message}");
        }
    }
    #[cfg(not(debug_assertions))]
    {
        let _ = message;
    }
}

fn pause_webview_media<R: Runtime>(wv: &Webview<R>) {
    media_debug_log(&format!("pause media {}", wv.label()));
    let _ = wv.eval(
        "try { if (window.__antaraPauseMedia) { window.__antaraPauseMedia(); } else { document.querySelectorAll('video,audio').forEach(function (m) { try { m.pause(); } catch (e) {} }); } } catch (e) {}",
    );
}

// Note: `webkit_website_data_manager_set_memory_pressure_settings()` only
// configures the *network* process. There is no WebKitGTK API to set the
// memory-pressure thresholds of WebKitGTK's web processes after the web
// context exists, so we intentionally do not pretend to cap WebView memory.

pub fn profile_dir(data_dir: &Path, account_id: &str) -> PathBuf {
    data_dir.join("profiles").join(account_id)
}

const PROFILE_REMOVE_ATTEMPTS: usize = 25;
const PROFILE_REMOVE_RETRY_DELAY: Duration = Duration::from_millis(80);

fn remove_with_retry(
    mut remove: impl FnMut() -> io::Result<()>,
    attempts: usize,
    delay: Duration,
) -> io::Result<()> {
    let mut last_error = None;
    for attempt in 0..attempts.max(1) {
        match remove() {
            Ok(()) => return Ok(()),
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(err) => {
                last_error = Some(err);
                if attempt + 1 < attempts.max(1) {
                    std::thread::sleep(delay);
                }
            }
        }
    }
    Err(last_error.unwrap_or_else(|| io::Error::other("failed to remove profile directory")))
}

fn remove_dir_with_retry(dir: &Path, attempts: usize, delay: Duration) -> io::Result<()> {
    remove_with_retry(|| std::fs::remove_dir_all(dir), attempts, delay)
}

/// Remove an account profile. A closing WebKit web process can briefly keep
/// files in the profile locked or recreate them, so retry instead of failing on
/// the first attempt and leaving an orphaned profile behind.
pub fn remove_profile_dir(data_dir: &Path, account_id: &str) {
    let dir = profile_dir(data_dir, account_id);
    if let Err(err) =
        remove_dir_with_retry(&dir, PROFILE_REMOVE_ATTEMPTS, PROFILE_REMOVE_RETRY_DELAY)
    {
        log::warn!(
            "failed to remove profile dir {} after {} attempts: {err}",
            dir.display(),
            PROFILE_REMOVE_ATTEMPTS
        );
    }
}

/// Reset an account's local data. Closes (and evicts) the running webview so its
/// WebKit files are released, then deletes the profile directory. The account
/// stays in the database; the next sync rebuilds a fresh profile, so the user
/// must link the phone again. Returns bytes reclaimed.
pub fn reset_profile_data<R: Runtime>(
    app: &AppHandle<R>,
    data_dir: &Path,
    account_id: &str,
) -> u64 {
    if let Some(wv) = app.get_webview(&webview_label(account_id)) {
        close_webview_blocking(app, &wv);
    }
    forget_account_runtime(account_id);
    let dir = profile_dir(data_dir, account_id);
    let freed = crate::storage::dir_size(&dir);
    if let Err(err) =
        remove_dir_with_retry(&dir, PROFILE_REMOVE_ATTEMPTS, PROFILE_REMOVE_RETRY_DELAY)
    {
        log::warn!(
            "failed to reset profile dir {} after {} attempts: {err}",
            dir.display(),
            PROFILE_REMOVE_ATTEMPTS
        );
    }
    freed
}

/// Top-level navigation may only stay on WhatsApp HTTPS hosts (default port)
/// or the internal `about:blank` initial document. `data:` and `blob:` URLs
/// are valid subresource/media URLs but must never become top-level pages in
/// the privileged child webview.
pub fn is_allowed_whatsapp_url(url: &Url) -> bool {
    match url.scheme() {
        "about" => url.path() == "blank" && url.host_str().is_none(),
        "https" => {
            if url.port_or_known_default() != Some(443) {
                return false;
            }
            match url.host_str() {
                Some(host) => {
                    let h = host.to_ascii_lowercase();
                    h == "web.whatsapp.com"
                        || h == "whatsapp.com"
                        || h.ends_with(".whatsapp.com")
                        || h.ends_with(".whatsapp.net")
                        || h == "wa.me"
                }
                None => false,
            }
        }
        _ => false,
    }
}

/// Only the primary WhatsApp Web origin may use the camera, microphone,
/// notifications, clipboard or screen capture. Subdomains, non-default ports
/// and `data:`/`blob:` pages are navigation targets, not trusted permission
/// origins.
pub fn is_whatsapp_permission_origin(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port_or_known_default() == Some(443)
        && url
            .host_str()
            .map(|host| host.eq_ignore_ascii_case("web.whatsapp.com"))
            .unwrap_or(false)
}

fn permission_response_for_url(url: Option<&Url>, request: PermissionKind) -> PermissionResponse {
    let Some(url) = url else {
        return PermissionResponse::Deny;
    };
    if !is_whatsapp_permission_origin(url) {
        return PermissionResponse::Deny;
    }
    match request {
        PermissionKind::Notifications
        | PermissionKind::Microphone
        | PermissionKind::Camera
        | PermissionKind::ClipboardRead
        | PermissionKind::DisplayCapture => PermissionResponse::Allow,
        _ => PermissionResponse::Default,
    }
}

pub fn open_external_https(url: &Url) -> Result<(), String> {
    if url.scheme() != "https" {
        return Err("Only HTTPS external links can be opened".into());
    }
    external_open_command(url.as_str())
        .spawn()
        .map_err(|err| format!("Failed to launch browser for link: {err}"))?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn external_open_command(url: &str) -> Command {
    let mut command = Command::new("rundll32");
    command.arg("url.dll,FileProtocolHandler").arg(url);
    command
}

#[cfg(target_os = "macos")]
fn external_open_command(url: &str) -> Command {
    let mut command = Command::new("open");
    command.arg(url);
    command
}

#[cfg(all(unix, not(target_os = "macos")))]
fn external_open_command(url: &str) -> Command {
    let mut command = Command::new("xdg-open");
    command.arg(url);
    command
}

#[cfg(not(any(unix, target_os = "windows")))]
fn external_open_command(url: &str) -> Command {
    let mut command = Command::new("xdg-open");
    command.arg(url);
    command
}

pub fn parse_unread_from_title(title: &str) -> u32 {
    let trimmed = title.trim_start();
    if let Some(rest) = trimmed.strip_prefix('(') {
        if let Some(end) = rest.find(')') {
            let digits = &rest[..end];
            if let Ok(count) = digits.trim().parse::<u32>() {
                return count;
            }
        }
    }
    0
}

fn parse_setting_string(settings: &HashMap<String, String>, key: &str, default: &str) -> String {
    match settings.get(key) {
        Some(raw) => serde_json::from_str::<String>(raw).unwrap_or_else(|_| raw.clone()),
        None => default.to_string(),
    }
}

fn parse_setting_bool(settings: &HashMap<String, String>, key: &str, default: bool) -> bool {
    match settings.get(key) {
        Some(raw) => serde_json::from_str::<bool>(raw).unwrap_or(default),
        None => default,
    }
}

fn home_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        if let Some(profile) = std::env::var_os("USERPROFILE").filter(|value| !value.is_empty()) {
            return Some(PathBuf::from(profile));
        }
        if let (Some(drive), Some(path)) = (
            std::env::var_os("HOMEDRIVE").filter(|value| !value.is_empty()),
            std::env::var_os("HOMEPATH").filter(|value| !value.is_empty()),
        ) {
            let mut home = PathBuf::from(drive);
            home.push(path);
            return Some(home);
        }
    }
    std::env::var_os("HOME")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

pub fn expand_user_dir(raw: &str) -> PathBuf {
    let trimmed = raw.trim();
    if let Some(suffix) = trimmed
        .strip_prefix("~/")
        .or_else(|| trimmed.strip_prefix("~\\"))
    {
        if let Some(home) = home_dir() {
            return home.join(suffix);
        }
    } else if trimmed == "~" {
        if let Some(home) = home_dir() {
            return home;
        }
    }
    if trimmed.is_empty() {
        if let Some(home) = home_dir() {
            return home.join("Downloads").join("Antara");
        }
        return std::env::temp_dir().join("antara-downloads");
    }
    PathBuf::from(trimmed)
}

pub fn sanitize_download_path(dir: &Path, suggested: &Path) -> PathBuf {
    let raw_name = suggested
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("whatsapp-download");

    let cleaned: String = raw_name
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | '\0') && !c.is_control())
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    let safe_name = if trimmed.is_empty() {
        "whatsapp-download"
    } else {
        trimmed
    };

    let candidate = dir.join(safe_name);
    if !candidate.exists() {
        return candidate;
    }

    let path_obj = Path::new(safe_name);
    let stem = path_obj
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("whatsapp-download");
    let ext = path_obj.extension().and_then(|s| s.to_str());

    for n in 1..10_000 {
        let numbered = match ext {
            Some(ext_str) if !ext_str.is_empty() => format!("{stem} ({n}).{ext_str}"),
            _ => format!("{stem} ({n})"),
        };
        let next = dir.join(numbered);
        if !next.exists() {
            return next;
        }
    }
    dir.join(safe_name)
}

fn resolve_proxy_url(settings: &HashMap<String, String>) -> Option<Url> {
    if !parse_setting_bool(settings, "privacy.proxyEnabled", false) {
        return None;
    }
    let host = parse_setting_string(settings, "privacy.proxyHost", "");
    let host = host.trim();
    if host.is_empty() {
        return None;
    }
    let proto = parse_setting_string(settings, "privacy.proxyProtocol", "socks5");
    let scheme = if proto.eq_ignore_ascii_case("http") {
        "http"
    } else {
        "socks5"
    };
    let port = parse_setting_string(settings, "privacy.proxyPort", "1080");
    let port = port.trim();
    let formatted = if port.is_empty() {
        format!("{scheme}://{host}")
    } else {
        format!("{scheme}://{host}:{port}")
    };
    Url::parse(&formatted).ok()
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct DownloadPreferences {
    mode: String,
    directory: PathBuf,
    remember_save_as_directory: bool,
}

fn download_preferences(settings: &HashMap<String, String>) -> DownloadPreferences {
    let mode = parse_setting_string(settings, "downloads.mode", "auto");
    let mode = if mode.eq_ignore_ascii_case("ask") {
        "ask".to_string()
    } else {
        "auto".to_string()
    };
    let directory = expand_user_dir(&parse_setting_string(
        settings,
        "downloads.directory",
        "~/Downloads/Antara",
    ));
    let remember_save_as_directory =
        parse_setting_bool(settings, "downloads.rememberSaveAsDirectory", true);
    DownloadPreferences {
        mode,
        directory,
        remember_save_as_directory,
    }
}

fn current_download_preferences<R: Runtime>(wv: &Webview<R>) -> DownloadPreferences {
    if let Some(state) = wv.try_state::<AppState>() {
        if let Ok(conn) = state.db.lock() {
            if let Ok(settings) = db::get_settings(&conn) {
                return download_preferences(&settings);
            }
        }
    }
    download_preferences(&HashMap::new())
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct SpellcheckConfig {
    enabled: bool,
    language_tag: String,
    languages: Vec<String>,
}

fn spellcheck_languages_for(language: &str) -> Vec<String> {
    let normalized = language.trim().to_ascii_lowercase().replace('-', "_");
    let languages: &[&str] = match normalized.as_str() {
        "en" | "en_us" | "" => &["en_US", "en_GB"],
        "en_gb" => &["en_GB", "en_US"],
        "id" | "id_id" | "in" => &["id_ID", "id"],
        _ => &[],
    };
    if languages.is_empty() {
        let fallback = language.trim().replace('-', "_");
        if fallback.is_empty() {
            vec!["en_US".to_string()]
        } else {
            vec![fallback]
        }
    } else {
        languages.iter().map(|value| (*value).to_string()).collect()
    }
}

fn spellcheck_config(settings: &HashMap<String, String>) -> SpellcheckConfig {
    let enabled = parse_setting_bool(settings, "spellcheck.enabled", true);
    let raw = parse_setting_string(settings, "spellcheck.language", "en");
    let languages = spellcheck_languages_for(&raw);
    let language_tag = languages
        .first()
        .cloned()
        .unwrap_or_else(|| "en_US".into())
        .replace('_', "-");
    SpellcheckConfig {
        enabled,
        language_tag,
        languages,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct PrivacyConfig {
    proxy_url: Option<String>,
    strict_proxy: bool,
    webrtc_shield: bool,
}

impl PrivacyConfig {
    fn from_settings(settings: &HashMap<String, String>) -> Self {
        let proxy_url = resolve_proxy_url(settings).map(|url| url.to_string());
        let strict_proxy =
            parse_setting_bool(settings, "privacy.strictProxy", false) && proxy_url.is_some();
        let webrtc_shield = parse_setting_bool(settings, "privacy.webrtcShield", true);
        Self {
            proxy_url,
            strict_proxy,
            webrtc_shield,
        }
    }

    /// A WebRTC leak matters when traffic is supposed to go through a proxy.
    /// Without a proxy the browser is already direct, so the shield stays idle.
    fn webrtc_shield_active(&self) -> bool {
        self.proxy_url.is_some() && (self.strict_proxy || self.webrtc_shield)
    }
}

fn build_init_script(
    dnd: bool,
    wa_theme: &str,
    user_agent: &str,
    platform: &str,
    notif: &NotificationPatch,
) -> String {
    let theme_json = serde_json::to_string(wa_theme).unwrap_or_else(|_| "\"system\"".into());
    let ua_json = serde_json::to_string(user_agent).unwrap_or_else(|_| "\"\"".into());
    let platform_json = serde_json::to_string(platform).unwrap_or_else(|_| "\"\"".into());
    let label_json = serde_json::to_string(&notif.label).unwrap_or_else(|_| "\"Antara\"".into());
    format!(
        r#"(function () {{
  window.__ANTARA_DND__ = {dnd};
  window.__ANTARA_THEME__ = {theme_json};
  window.__ANTARA_NOTIFICATIONS_ENABLED__ = {notifications_enabled};
  window.__ANTARA_HIDE_NAMES__ = {hide_names};
  window.__ANTARA_ACCOUNT_LABEL__ = {label_json};
  window.__ANTARA_SOUND_OVERRIDE__ = {sound_override};
  window.__ANTARA_HOST_NOTIFICATIONS__ = {host_notifications};

  // WebKit applies a site-specific quirk for whatsapp.com that forces a
  // macOS Safari user agent in JavaScript even when the webview has a
  // custom UA. Patch the JS-visible navigator values so WhatsApp sees the
  // configured desktop identity for the host OS (or the account override).
  // Also expose a helper the host uses to pause media in hidden accounts.
  var antaraUA = {ua_json};
  var antaraPlatform = {platform_json};
  var antaraAppVersion = antaraUA.indexOf("Mozilla/") === 0 ? antaraUA.slice(8) : antaraUA;
  var antaraVendor = antaraUA.indexOf("Chrome/") !== -1 ? "Google Inc." : "Apple Computer, Inc.";
  var antaraPatchNavigator = function (prop, value) {{
    try {{
      Object.defineProperty(Navigator.prototype, prop, {{
        get: function () {{ return value; }},
        configurable: true,
      }});
      return;
    }} catch (e) {{}}
    try {{
      Object.defineProperty(navigator, prop, {{
        get: function () {{ return value; }},
        configurable: true,
      }});
    }} catch (e) {{}}
  }};
  antaraPatchNavigator("userAgent", antaraUA);
  antaraPatchNavigator("appVersion", antaraAppVersion);
  antaraPatchNavigator("platform", antaraPlatform);
  antaraPatchNavigator("vendor", antaraVendor);

  // WebKitGTK mirrors the GStreamer/PipeWire stream volume back into the
  // media element's `volume`. PipeWire restores per-role stream volume, and
  // WhatsApp's hidden metadata <video> elements deliberately set volume to 0
  // (muted), leaving the shared "video" role stored at 0. A visible video then
  // starts unmuted but gets its volume forced to 0 by the restored stream
  // state, so it plays without sound. Restore the last volume explicitly set
  // by the page whenever that external sync drops it to zero.
  try {{
    var antaraVolumeIntent = new WeakMap();
    var antaraRestoringVolume = new WeakSet();
    var antaraVolumeDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "volume");
    if (antaraVolumeDesc && antaraVolumeDesc.get && antaraVolumeDesc.set) {{
      Object.defineProperty(HTMLMediaElement.prototype, "volume", {{
        configurable: true,
        enumerable: antaraVolumeDesc.enumerable,
        get: antaraVolumeDesc.get,
        set: function (value) {{
          if (!antaraRestoringVolume.has(this)) {{
            antaraVolumeIntent.set(this, value);
          }}
          return antaraVolumeDesc.set.call(this, value);
        }},
      }});
      var antaraRestoreVideoVolume = function (el) {{
        if (!el || el.tagName !== "VIDEO" || el.muted) return;
        var intent = antaraVolumeIntent.get(el);
        if (!(intent > 0) || el.volume !== 0) return;
        antaraRestoringVolume.add(el);
        try {{
          el.volume = intent;
        }} finally {{
          antaraRestoringVolume.delete(el);
        }}
      }};
      ["volumechange", "play", "playing"].forEach(function (ev) {{
        document.addEventListener(ev, function (event) {{
          antaraRestoreVideoVolume(event.target);
        }}, true);
      }});
    }}
  }} catch (e) {{}}

  window.__antaraPauseMedia = function () {{
    try {{
      var media = document.querySelectorAll("video, audio");
      for (var i = 0; i < media.length; i++) {{
        try {{ media[i].pause(); }} catch (e) {{}}
      }}
    }} catch (e) {{}}
  }};

  if (!window.__ANTARA_NOTIFICATION_PATCHED__ && typeof window.Notification === "function") {{
    window.__ANTARA_NOTIFICATION_PATCHED__ = true;
    var NativeNotification = window.Notification;
    var AntaraNotification = function (title, options) {{
      if (!window.__ANTARA_NOTIFICATIONS_ENABLED__ || window.__ANTARA_DND__) {{
        return {{
          title: title,
          close: function () {{}},
          addEventListener: function () {{}},
          removeEventListener: function () {{}},
        }};
      }}
      var notifTitle = title;
      var notifOptions = options ? Object.assign({{}}, options) : {{}};
      if (window.__ANTARA_HIDE_NAMES__) {{
        notifTitle = window.__ANTARA_ACCOUNT_LABEL__ || "Antara";
        notifOptions.body = "New message";
      }}
      if (window.__ANTARA_SOUND_OVERRIDE__) {{
        notifOptions.silent = true;
      }}
      return new NativeNotification(notifTitle, notifOptions);
    }};
    AntaraNotification.prototype = NativeNotification.prototype;
    Object.defineProperty(AntaraNotification, "permission", {{
      get: function () {{
        return NativeNotification.permission;
      }},
    }});
    AntaraNotification.requestPermission = function (cb) {{
      return NativeNotification.requestPermission(cb);
    }};
    window.Notification = AntaraNotification;
  }}

  // WhatsApp Web delivers message alerts through the service worker
  // registration rather than `new Notification(...)`. WebKitGTK does not
  // emit `show-notification` for those service-worker alerts, so mirror the
  // privacy masking and mute gates here. On Linux the host owns the desktop
  // notification and the optional per-account tone; elsewhere keep WebKit's
  // default notification path.
  try {{
    var registrationProto = window.ServiceWorkerRegistration && window.ServiceWorkerRegistration.prototype;
    if (registrationProto && typeof registrationProto.showNotification === "function" && !window.__ANTARA_SW_NOTIFICATION_PATCHED__) {{
      window.__ANTARA_SW_NOTIFICATION_PATCHED__ = true;
      var nativeShowNotification = registrationProto.showNotification;
      var antaraSendNotificationSound = function () {{
        if (!window.__ANTARA_SOUND_OVERRIDE__) return;
        try {{
          if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.antara) {{
            window.webkit.messageHandlers.antara.postMessage("notification-sound");
          }}
        }} catch (e) {{}}
      }};
      var antaraPostHostNotification = function (title, options) {{
        try {{
          if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.antara) {{
            window.webkit.messageHandlers.antara.postMessage(JSON.stringify({{
              type: "notification",
              title: String(title == null ? "" : title),
              body: String(options && options.body != null ? options.body : ""),
            }}));
          }}
        }} catch (e) {{}}
      }};
      registrationProto.showNotification = function (title, options) {{
        if (!window.__ANTARA_NOTIFICATIONS_ENABLED__ || window.__ANTARA_DND__) {{
          return Promise.resolve();
        }}
        var notifTitle = title;
        var notifOptions = options ? Object.assign({{}}, options) : {{}};
        if (window.__ANTARA_HIDE_NAMES__) {{
          notifTitle = window.__ANTARA_ACCOUNT_LABEL__ || "Antara";
          notifOptions.body = "New message";
        }}
        if (window.__ANTARA_SOUND_OVERRIDE__) {{
          notifOptions.silent = true;
        }}
        if (window.__ANTARA_HOST_NOTIFICATIONS__) {{
          antaraPostHostNotification(notifTitle, notifOptions);
          return Promise.resolve();
        }}
        var showResult = nativeShowNotification.call(this, notifTitle, notifOptions);
        try {{
          Promise.resolve(showResult).then(function () {{
            antaraSendNotificationSound();
          }}, function () {{}});
        }} catch (e) {{}}
        return showResult;
      }};
    }}
  }} catch (e) {{}}
}})();"#,
        dnd = if dnd { "true" } else { "false" },
        host_notifications = if cfg!(target_os = "linux") {
            "true"
        } else {
            "false"
        },
        notifications_enabled = if notif.enabled { "true" } else { "false" },
        hide_names = if notif.hide_names { "true" } else { "false" },
        sound_override = if notif.sound_override {
            "true"
        } else {
            "false"
        },
    )
}

// TEMP media diagnostics: reports playback state through document.title so the
// host can append it to /tmp/opencode/antara-media/events.log. Debug builds only.
const MEDIA_DIAG_JS: &str = r#"
(function () {
  if (window.__ANTARA_MEDIA_DIAG__) return;
  window.__ANTARA_MEDIA_DIAG__ = true;
  var lastSent = 0;
  var send = function (msg) {
    var now = Date.now();
    if (now - lastSent < 200) return;
    lastSent = now;
    try { document.title = "ANTARA-DIAG " + msg; } catch (e) {}
  };
  var describe = function (v) {
    var b = "";
    try {
      if (v.buffered && v.buffered.length) {
        b = v.buffered.start(0).toFixed(1) + "-" + v.buffered.end(v.buffered.length - 1).toFixed(1);
      }
    } catch (e) {}
    var q = null;
    try { q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null; } catch (e) {}
    return "t=" + (v.currentTime || 0).toFixed(2) + " rs=" + v.readyState + " ns=" + v.networkState +
      " p=" + (v.paused ? 1 : 0) + " e=" + (v.error ? v.error.code : 0) +
      " b=" + b + " drop=" + (q ? q.droppedVideoFrames : -1) +
      " size=" + v.videoWidth + "x" + v.videoHeight +
      " app=" + (window.__ANTARA_MSE_APPENDS__ || 0) +
      " sb=" + (window.__ANTARA_MSE_STREAMS__ || 0) +
      " clip=" + (document.documentElement.classList.contains("antara-video-active") ? 1 : 0) +
      " src=" + (v.currentSrc ? String(v.currentSrc).slice(0, 14) : "-");
  };
  ["play", "playing", "pause", "waiting", "stalled", "error", "ended", "emptied",
   "loadedmetadata", "canplay", "seeking", "seeked", "suspend", "abort", "durationchange",
   "progress", "timeupdate"].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var v = e.target;
      if (!v || !v.tagName || (v.tagName !== "VIDEO" && v.tagName !== "AUDIO")) return;
      if (ev === "timeupdate" || ev === "progress") return;
      send("ev:" + ev + " " + (v.tagName === "VIDEO" ? "V" : "A") + " " + describe(v));
    }, true);
  });
  setInterval(function () {
    var vs = document.querySelectorAll("video");
    for (var i = 0; i < vs.length; i++) {
      if (!vs[i].paused) { send("tick V " + describe(vs[i])); break; }
    }
  }, 1000);
  try {
    var origPause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () {
      try {
        var stack = String((new Error()).stack || "").split("\n").slice(1, 4).join(" | ");
        send("pauseCall " + this.tagName + " " + stack.slice(0, 150));
      } catch (e) {}
      return origPause.apply(this, arguments);
    };
  } catch (e) {}
  try {
    var origAdd = MediaSource.prototype.addSourceBuffer;
    MediaSource.prototype.addSourceBuffer = function () {
      var sb = origAdd.apply(this, arguments);
      try {
        window.__ANTARA_MSE_STREAMS__ = (window.__ANTARA_MSE_STREAMS__ || 0) + 1;
        var id = window.__ANTARA_MSE_STREAMS__;
        sb.addEventListener("error", function () { send("sbError id=" + id); });
        sb.addEventListener("abort", function () { send("sbAbort id=" + id); });
        sb.addEventListener("updateend", function () {
          window.__ANTARA_MSE_APPENDS__ = (window.__ANTARA_MSE_APPENDS__ || 0) + 1;
        });
      } catch (e) {}
      return sb;
    };
  } catch (e) {}
})();
"#;

struct RuntimePatchInput<'a> {
    dnd: bool,
    wa_theme: &'a str,
    custom_enabled: bool,
    custom_css: &'a str,
    custom_js: &'a str,
    media_diag: bool,
    notif: &'a NotificationPatch,
    spellcheck: &'a SpellcheckConfig,
    webrtc_shield_active: bool,
}

fn build_runtime_patch_js(input: &RuntimePatchInput<'_>) -> String {
    let theme_json = serde_json::to_string(input.wa_theme).unwrap_or_else(|_| "\"system\"".into());
    let css_json = serde_json::to_string(input.custom_css).unwrap_or_else(|_| "\"\"".into());
    let js_json = serde_json::to_string(input.custom_js).unwrap_or_else(|_| "\"\"".into());
    let label_json =
        serde_json::to_string(&input.notif.label).unwrap_or_else(|_| "\"Antara\"".into());
    let spellcheck_lang_json = serde_json::to_string(&input.spellcheck.language_tag)
        .unwrap_or_else(|_| "\"en-US\"".into());

    format!(
        r#"(function () {{
  window.__ANTARA_DND__ = {dnd};
  window.__ANTARA_NOTIFICATIONS_ENABLED__ = {notifications_enabled};
  window.__ANTARA_HIDE_NAMES__ = {hide_names};
  window.__ANTARA_ACCOUNT_LABEL__ = {label_json};
  window.__ANTARA_SOUND_OVERRIDE__ = {sound_override};
  window.__ANTARA_SPELLCHECK__ = {spellcheck_enabled};
  window.__ANTARA_SPELLCHECK_LANGUAGE__ = {spellcheck_lang_json};
  window.__ANTARA_WEBRTC_SHIELD__ = {webrtc_shield_active};
  try {{
    document.documentElement.spellcheck = {spellcheck_enabled};
    if ({spellcheck_enabled}) {{
      document.documentElement.lang = {spellcheck_lang_json};
    }}
  }} catch (e) {{}}

  // When a proxy is configured, force WebRTC connections to relay-only so
  // host/srflx candidates cannot reveal or use direct UDP paths. This is a
  // best-effort cross-platform shield layered on top of native WebKit hints.
  try {{
    if (!window.__ANTARA_RTC_SHIELD_PATCHED__ && typeof window.RTCPeerConnection === "function") {{
      window.__ANTARA_RTC_SHIELD_PATCHED__ = true;
      var AntaraNativeRTCPeerConnection = window.RTCPeerConnection;
      var AntaraRTCPeerConnection = function (config, constraints) {{
        var nextConfig = config ? Object.assign({{}}, config) : {{}};
        if (window.__ANTARA_WEBRTC_SHIELD__) {{
          nextConfig.iceTransportPolicy = "relay";
        }}
        return new AntaraNativeRTCPeerConnection(nextConfig, constraints);
      }};
      AntaraRTCPeerConnection.prototype = AntaraNativeRTCPeerConnection.prototype;
      try {{ Object.setPrototypeOf(AntaraRTCPeerConnection, AntaraNativeRTCPeerConnection); }} catch (e) {{}}
      try {{ window.RTCPeerConnection = AntaraRTCPeerConnection; }} catch (e) {{}}
    }}
  }} catch (e) {{}}
  var pref = {theme_json};
  window.__ANTARA_THEME__ = pref;

  try {{
    var isDark = pref === "dark" || (pref === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
    if (document.body) {{
      document.body.classList.toggle("dark", isDark);
    }}
  }} catch (e) {{}}

  // Match the shell canvas: transparent outside the clip so the rounded
  // backdrop shows through, and clip the page itself to the canvas radius.
  // While a video is playing the rounded clip is temporarily dropped: clipping
  // an ancestor forces the whole subtree through an offscreen mask every frame
  // and makes video playback stutter on WebKitGTK.
  var frameStyleId = "antara-frame-css";
  var frameCss = "html, html body {{ background: transparent !important; }} html body {{ clip-path: inset(0 round 10px) !important; }} html.antara-video-active body {{ clip-path: none !important; }}";
  var frameStyle = document.getElementById(frameStyleId);
  if (!frameStyle) {{
    frameStyle = document.createElement("style");
    frameStyle.id = frameStyleId;
    (document.head || document.documentElement).appendChild(frameStyle);
  }}
  if (frameStyle.textContent !== frameCss) {{
    frameStyle.textContent = frameCss;
  }}

  try {{
    if (!window.__ANTARA_MEDIA_FRAME_PATCHED__) {{
      window.__ANTARA_MEDIA_FRAME_PATCHED__ = true;
      var antaraSyncVideoClip = function () {{
        var playing = false;
        var videos = document.querySelectorAll("video");
        for (var i = 0; i < videos.length; i++) {{
          if (!videos[i].paused && !videos[i].ended) {{
            playing = true;
            break;
          }}
        }}
        document.documentElement.classList.toggle("antara-video-active", playing);
      }};
      ["play", "playing", "pause", "ended", "emptied"].forEach(function (ev) {{
        document.addEventListener(ev, function () {{
          window.setTimeout(antaraSyncVideoClip, 0);
        }}, true);
      }});
      window.setTimeout(antaraSyncVideoClip, 0);
    }}
  }} catch (e) {{}}

  var styleId = "antara-custom-css";
  var existing = document.getElementById(styleId);
  if ({custom_enabled}) {{
    var cssText = {css_json};
    if (!existing) {{
      existing = document.createElement("style");
      existing.id = styleId;
      (document.head || document.documentElement).appendChild(existing);
    }}
    if (existing.textContent !== cssText) {{
      existing.textContent = cssText;
    }}
    var userJs = {js_json};
    if (userJs && userJs.trim() && window.__ANTARA_LAST_JS__ !== userJs) {{
      window.__ANTARA_LAST_JS__ = userJs;
      try {{
        (0, eval)(userJs);
      }} catch (err) {{
        console.warn("[Antara custom JS]", err);
      }}
    }}
  }} else if (existing) {{
    existing.remove();
  }}
  {media_diag_js}
}})();"#,
        dnd = if input.dnd { "true" } else { "false" },
        custom_enabled = if input.custom_enabled {
            "true"
        } else {
            "false"
        },
        notifications_enabled = if input.notif.enabled { "true" } else { "false" },
        hide_names = if input.notif.hide_names {
            "true"
        } else {
            "false"
        },
        sound_override = if input.notif.sound_override {
            "true"
        } else {
            "false"
        },
        spellcheck_enabled = if input.spellcheck.enabled {
            "true"
        } else {
            "false"
        },
        webrtc_shield_active = if input.webrtc_shield_active {
            "true"
        } else {
            "false"
        },
        media_diag_js = if input.media_diag { MEDIA_DIAG_JS } else { "" },
    )
}

/// An account webview is torn down when the user has opted out of keeping
/// inactive accounts loaded and this account is not the one on screen.
fn should_evict_account(keep_loaded: bool, should_show: bool) -> bool {
    !keep_loaded && !should_show
}

fn ensure_account_webview<R: Runtime>(
    app: &AppHandle<R>,
    main_window: &Window<R>,
    account: &db::Account,
    settings: &HashMap<String, String>,
    data_dir: &Path,
) -> Result<Webview<R>, String> {
    let label = webview_label(&account.id);
    let persistent_cookies = parse_setting_bool(settings, "performance.persistentCookies", true);
    if let Some(existing) = app.get_webview(&label) {
        let previous_mode = account_persistent_cookies()
            .lock()
            .ok()
            .and_then(|modes| modes.get(&account.id).copied());
        if previous_mode == Some(persistent_cookies) {
            return Ok(existing);
        }
        // Switching between persistent and ephemeral session storage requires a
        // fresh web context; close this account's webview so the caller builds
        // it again with the new storage mode below.
        let _ = existing.hide();
        let _ = existing.close();
        if let Ok(mut modes) = account_persistent_cookies().lock() {
            modes.remove(&account.id);
        }
    }

    let profile = profile_dir(data_dir, &account.id);
    if persistent_cookies {
        std::fs::create_dir_all(&profile)
            .map_err(|err| format!("Failed to create profile directory: {err}"))?;
    }

    #[cfg(target_os = "linux")]
    let initial_url = Url::parse("about:blank").map_err(|err| format!("Invalid URL: {err}"))?;
    #[cfg(not(target_os = "linux"))]
    let initial_url =
        Url::parse(WHATSAPP_WEB_URL).map_err(|err| format!("Invalid WhatsApp URL: {err}"))?;
    let wa_theme = parse_setting_string(settings, "appearance.whatsappTheme", "system");
    let custom_enabled = parse_setting_bool(settings, "custom.enabled", false);
    let custom_css = parse_setting_string(settings, "custom.css", "");
    let custom_js = parse_setting_string(settings, "custom.js", "");

    let ua = effective_user_agent(account);
    let platform = platform_for_user_agent(&ua);

    let account_id_nav = account.id.clone();
    let account_id_title = account.id.clone();
    let account_id_load = account.id.clone();
    let account_id_dl = account.id.clone();

    let app_for_title = app.clone();
    let app_for_load = app.clone();
    let app_for_dl = app.clone();

    let notif_patch = notification_patch(account, settings);
    let spellcheck = spellcheck_config(settings);
    let privacy = PrivacyConfig::from_settings(settings);
    let init_script = format!(
        "{}\n{}",
        build_init_script(account.dnd, &wa_theme, &ua, &platform, &notif_patch),
        build_runtime_patch_js(&RuntimePatchInput {
            dnd: account.dnd,
            wa_theme: &wa_theme,
            custom_enabled,
            custom_css: &custom_css,
            custom_js: &custom_js,
            media_diag: media_diagnostics_enabled(),
            notif: &notif_patch,
            spellcheck: &spellcheck,
            webrtc_shield_active: privacy.webrtc_shield_active(),
        })
    );

    let mut builder = WebviewBuilder::new(&label, WebviewUrl::External(initial_url))
        .devtools(false)
        .user_agent(&ua)
        .initialization_script(&init_script)
        .enable_clipboard_access()
        // Let the rounded shell canvas show through the webview corners.
        .transparent(true);
    if persistent_cookies {
        builder = builder.data_directory(profile);
    } else {
        builder = builder.incognito(true);
    }

    #[cfg(target_os = "windows")]
    {
        builder = builder.additional_browser_args(crate::WINDOWS_WEBVIEW_BROWSER_ARGS);
    }

    if let Some(proxy) = resolve_proxy_url(settings) {
        builder = builder.proxy_url(proxy);
    }

    builder = builder
        .on_navigation(move |url| {
            if is_allowed_whatsapp_url(url) {
                true
            } else {
                let _ = open_external_https(url);
                log::debug!(
                    "blocked navigation outside WhatsApp host for account {account_id_nav}: {}",
                    crate::diagnostics::sanitized_url(url)
                );
                false
            }
        })
        .on_new_window(move |url, _features| {
            if !is_allowed_whatsapp_url(&url) {
                let _ = open_external_https(&url);
            }
            NewWindowResponse::Deny
        })
        .on_permission_request(move |wv, request| {
            let url = wv.url().ok();
            let response = permission_response_for_url(url.as_ref(), request);
            if media_diagnostics_enabled() {
                media_debug_log(&format!(
                    "permission {} {} -> {:?}",
                    request,
                    url.as_ref()
                        .map(crate::diagnostics::sanitized_url)
                        .unwrap_or_else(|| "-".into()),
                    response
                ));
            }
            response
        })
        .on_document_title_changed(move |_wv, title| {
            if let Some(diag) = title.strip_prefix("ANTARA-DIAG ") {
                media_debug_log(&format!("diag {} {diag}", _wv.label()));
                return;
            }
            let unread = parse_unread_from_title(&title);
            let _ = app_for_title.emit_to(
                "shell",
                "wa://unread",
                UnreadEventPayload {
                    id: account_id_title.clone(),
                    unread,
                },
            );
        })
        .on_page_load(move |wv, payload| {
            let status = match payload.event() {
                PageLoadEvent::Started => {
                    media_debug_log(&format!("page loading {}", wv.label()));
                    "loading"
                }
                PageLoadEvent::Finished => {
                    media_debug_log(&format!("page ready {}", wv.label()));
                    if let Some(state) = wv.try_state::<AppState>() {
                        if let Ok(conn) = state.db.lock() {
                            if let (Ok(Some(acc)), Ok(s)) = (
                                db::get_account(&conn, &account_id_load),
                                db::get_settings(&conn),
                            ) {
                                let _ = apply_runtime_to_webview(&wv, &acc, &s);
                            }
                        }
                    }
                    if is_account_hidden(&account_id_load) {
                        pause_webview_media(&wv);
                    }
                    "ready"
                }
            };
            let _ = app_for_load.emit_to(
                "shell",
                "wa://load",
                LoadEventPayload {
                    id: account_id_load.clone(),
                    status,
                    url: payload.url().to_string(),
                },
            );
        })
        .on_download(move |wv, event| {
            match event {
                DownloadEvent::Requested { url, destination } => {
                    if crate::is_shutting_down() {
                        log::info!(
                            "denied download request for account {account_id_dl} during shutdown"
                        );
                        return false;
                    }
                    let prefs = current_download_preferences(&wv);
                    let sanitized = sanitize_download_path(&prefs.directory, destination);
                    let suggested_name = sanitized
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("download")
                        .to_string();

                    let target = if prefs.mode == "ask" {
                        let remembered = if prefs.remember_save_as_directory {
                            last_save_directories()
                                .lock()
                                .ok()
                                .and_then(|dirs| dirs.get(&account_id_dl).cloned())
                        } else {
                            None
                        };
                        let start_dir = remembered
                            .filter(|dir| dir.is_dir())
                            .unwrap_or_else(|| prefs.directory.clone());
                        let _ = std::fs::create_dir_all(&start_dir);
                        let mut dialog = rfd::FileDialog::new()
                            .set_title("Save file from WhatsApp")
                            .set_file_name(&suggested_name);
                        if start_dir.is_dir() {
                            dialog = dialog.set_directory(&start_dir);
                        }
                        let Some(chosen) = dialog.save_file() else {
                            return false;
                        };
                        if prefs.remember_save_as_directory {
                            if let Some(parent) = chosen.parent() {
                                if let Ok(mut dirs) = last_save_directories().lock() {
                                    dirs.insert(account_id_dl.clone(), parent.to_path_buf());
                                }
                            }
                        } else if let Ok(mut dirs) = last_save_directories().lock() {
                            dirs.remove(&account_id_dl);
                        }
                        chosen
                    } else {
                        if let Err(err) = std::fs::create_dir_all(&prefs.directory) {
                            log::warn!(
                                "failed to create download dir {}: {err}",
                                prefs.directory.display()
                            );
                            return false;
                        }
                        sanitized
                    };

                    if let Some(parent) = target.parent() {
                        if let Err(err) = std::fs::create_dir_all(parent) {
                            log::warn!(
                                "failed to create download directory {}: {err}",
                                parent.display()
                            );
                            return false;
                        }
                    }
                    let filename = target
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("download")
                        .to_string();
                    *destination = target.clone();
                    if let Ok(mut downloads) = active_downloads().lock() {
                        downloads.insert(url.to_string(), (account_id_dl.clone(), target));
                    }
                    let _ = app_for_dl.emit_to(
                        "shell",
                        "wa://download",
                        DownloadEventPayload {
                            id: account_id_dl.clone(),
                            status: "started",
                            filename,
                            path: None,
                            success: None,
                        },
                    );
                }
                DownloadEvent::Finished { url, path, success } => {
                    if let Ok(mut downloads) = active_downloads().lock() {
                        downloads.remove(url.as_str());
                    }
                    let filename = path
                        .as_ref()
                        .and_then(|p| p.file_name())
                        .and_then(|s| s.to_str())
                        .unwrap_or("download")
                        .to_string();
                    let _ = app_for_dl.emit_to(
                        "shell",
                        "wa://download",
                        DownloadEventPayload {
                            id: account_id_dl.clone(),
                            status: "finished",
                            filename,
                            path: path.as_ref().map(|p| p.display().to_string()),
                            success: Some(success),
                        },
                    );
                }
                _ => {}
            }
            true
        });

    let webview = main_window
        .add_child(
            builder,
            LogicalPosition::new(0., 0.),
            LogicalSize::new(1., 1.),
        )
        .map_err(|err| {
            format!(
                "Failed to attach WhatsApp webview for {}: {err}",
                account.name
            )
        })?;
    if let Ok(mut modes) = account_persistent_cookies().lock() {
        modes.insert(account.id.clone(), persistent_cookies);
    }
    apply_performance_settings(&webview, settings);
    apply_spellcheck_to_webview(&webview, settings);
    apply_privacy_to_webview(&webview, settings);
    #[cfg(target_os = "linux")]
    {
        // Tauri skips loading an `about:blank` webview. Use that window to
        // configure WebKit's notification permissions and handlers on this
        // account's WebContext before any web process exists, then navigate.
        configure_linux_notifications_and_navigate(&webview, app, &account.id, WHATSAPP_WEB_URL);
    }
    #[cfg(not(target_os = "linux"))]
    {
        attach_notification_sound_handler(&webview, app, &account.id);
    }
    let _ = webview.hide();
    Ok(webview)
}

#[cfg(target_os = "linux")]
fn notification_policy_for_account<R: Runtime>(
    app: &AppHandle<R>,
    account_id: &str,
) -> Option<(bool, Option<String>)> {
    let state = app.try_state::<AppState>()?;
    let conn = state.db.lock().ok()?;
    let settings = db::get_settings(&conn).ok()?;
    if !parse_setting_bool(&settings, "notifications.enabled", true) {
        return Some((false, None));
    }
    let account = db::get_account(&conn, account_id).ok().flatten()?;
    if !account.enabled || account.dnd {
        return Some((false, None));
    }
    Some((true, account.notification_sound))
}

#[cfg(target_os = "linux")]
fn grant_whatsapp_notification_permissions(context: &webkit2gtk::WebContext) {
    use webkit2gtk::{SecurityOrigin, WebContextExt};
    let Ok(url) = Url::parse(WHATSAPP_WEB_URL) else {
        return;
    };
    let Some(host) = url.host_str() else {
        return;
    };
    let origin = SecurityOrigin::new(
        url.scheme(),
        host,
        url.port_or_known_default().unwrap_or(443),
    );
    context.initialize_notification_permissions(&[&origin], &[]);
}

#[cfg(any(target_os = "linux", test))]
#[derive(Debug, Deserialize)]
struct HostNotificationPayload {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    body: String,
}

#[cfg(any(target_os = "linux", test))]
fn parse_host_notification(raw: &str) -> Option<(String, String)> {
    let payload: HostNotificationPayload = serde_json::from_str(raw).ok()?;
    if payload.kind != "notification" {
        return None;
    }
    let title = if payload.title.trim().is_empty() {
        "Antara".to_string()
    } else {
        payload.title
    };
    Some((title, payload.body))
}

#[cfg(target_os = "linux")]
fn show_desktop_notification(title: &str, body: &str) {
    use webkit2gtk::glib::prelude::ToVariant;
    use webkit2gtk::{gio, glib};

    let title = title.to_string();
    let body = body.to_string();
    // The notification service may be slow to answer; never block the GTK
    // main thread (and with it the webview callback that triggered this).
    std::thread::spawn(move || {
        let result = (|| -> Result<(), String> {
            let connection = gio::bus_get_sync(gio::BusType::Session, None::<&gio::Cancellable>)
                .map_err(|err| format!("no session bus: {err}"))?;
            // No `resident` hint: let alerts expire instead of accumulating.
            // Use a HashMap directly rather than a Variant, so the D-Bus
            // signature stays `a{sv}` instead of wrapping the dictionary in
            // an extra variant.
            let hints = HashMap::<String, glib::Variant>::new();
            // An explicit timeout is required: COSMIC's notification server
            // treats -1 as persistent and can stop presenting later toasts,
            // while other servers cap overly long timeouts to their default.
            let expire_timeout_ms = 5000i32;
            let params = (
                "Antara",
                0u32,
                "",
                title.as_str(),
                body.as_str(),
                Vec::<String>::new(),
                hints,
                expire_timeout_ms,
            )
                .to_variant();
            connection
                .call_sync(
                    Some("org.freedesktop.Notifications"),
                    "/org/freedesktop/Notifications",
                    "org.freedesktop.Notifications",
                    "Notify",
                    Some(&params),
                    None,
                    gio::DBusCallFlags::NONE,
                    5000,
                    None::<&gio::Cancellable>,
                )
                .map_err(|err| format!("Notify failed: {err}"))?;
            Ok(())
        })();
        if let Err(err) = result {
            log::warn!("failed to show desktop notification: {err}");
        }
    });
}

/// Applies the account's notification policy and, when allowed, displays the
/// desktop notification through the host notification service and emits the
/// per-account tone event. Returns true when the notification was handled
/// (shown or deliberately suppressed).
#[cfg(target_os = "linux")]
fn handle_host_notification<R: Runtime>(
    app: &AppHandle<R>,
    account_id: &str,
    title: &str,
    body: &str,
) -> bool {
    match notification_policy_for_account(app, account_id) {
        Some((true, sound)) => {
            #[cfg(target_os = "linux")]
            show_desktop_notification(title, body);
            #[cfg(not(target_os = "linux"))]
            let _ = (title, body);
            if let Some(sound) = sound {
                let _ = app.emit_to(
                    "shell",
                    "antara://notification-sound",
                    NotificationSoundPayload {
                        account_id: account_id.to_string(),
                        sound,
                    },
                );
            }
            true
        }
        // Even if the account could not be looked up, keep WebKitGTK's own
        // notification path suppressed on Linux so notifications never bypass
        // Antara's masking/policy.
        Some((false, _)) | None => true,
    }
}

#[cfg(target_os = "linux")]
fn configure_linux_notifications_and_navigate<R: Runtime>(
    webview: &Webview<R>,
    app: &AppHandle<R>,
    account_id: &str,
    start_url: &str,
) {
    use webkit2gtk::{UserContentManagerExt, WebContextExt, WebViewExt};

    let sound_app = app.clone();
    let sound_account_id = account_id.to_string();
    let url = start_url.to_string();
    let result = webview.with_webview(move |platform| {
        let wk = platform.inner();
        if let Some(context) = wk.context() {
            context.connect_initialize_notification_permissions(|context| {
                grant_whatsapp_notification_permissions(context);
            });
            grant_whatsapp_notification_permissions(&context);
        }

        // Service-worker notifications don't trigger WebKitGTK's
        // `show-notification` signal, so the injected ServiceWorkerRegistration
        // wrapper reports them through this private script bridge instead.
        if let Some(contents) = wk.user_content_manager() {
            if !contents.register_script_message_handler("antara") {
                log::warn!("failed to register Antara script message handler");
            }
            let app = sound_app.clone();
            let account_id = sound_account_id.clone();
            contents.connect_script_message_received(Some("antara"), move |_contents, result| {
                let Some(value) = result.js_value() else {
                    return;
                };
                let raw = value.to_string();
                if let Some((title, body)) = parse_host_notification(&raw) {
                    let _ = handle_host_notification(&app, &account_id, &title, &body);
                }
            });
        }

        let app = sound_app.clone();
        let account_id = sound_account_id.clone();
        wk.connect_show_notification(move |_wk, notification| {
            use webkit2gtk::NotificationExt;
            let title = notification
                .title()
                .map(|value| value.to_string())
                .unwrap_or_else(|| "Antara".into());
            let body = notification
                .body()
                .map(|value| value.to_string())
                .unwrap_or_default();
            // Always suppress WebKitGTK's own notification path on Linux: the
            // host applies policy/masking and shows the notification directly.
            handle_host_notification(&app, &account_id, &title, &body)
        });
        wk.load_uri(&url);
    });
    if let Err(err) = result {
        log::warn!("failed to configure notification handler: {err}");
        if let Ok(url) = Url::parse(start_url) {
            let _ = webview.navigate(url);
        }
    }
}

#[cfg(not(target_os = "linux"))]
fn attach_notification_sound_handler<R: Runtime>(
    _webview: &Webview<R>,
    _app: &AppHandle<R>,
    _account_id: &str,
) {
}

/// Re-evaluate the runtime patch for one account after its settings changed.
pub fn refresh_account_runtime<R: Runtime>(app: &AppHandle<R>, account_id: &str) {
    let Some(webview) = app.get_webview(&webview_label(account_id)) else {
        return;
    };
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let (account, settings) = {
        let Ok(conn) = state.db.lock() else {
            return;
        };
        let account = db::get_account(&conn, account_id).ok().flatten();
        let settings = db::get_settings(&conn).ok();
        (account, settings)
    };
    let (Some(account), Some(settings)) = (account, settings) else {
        return;
    };
    if let Err(err) = apply_runtime_to_webview(&webview, &account, &settings) {
        log::warn!("failed to refresh runtime for account {account_id}: {err}");
    }
}

fn apply_zoom_to_webview<R: Runtime>(wv: &Webview<R>, settings: &HashMap<String, String>) {
    let zoom_pct: f64 = parse_setting_string(settings, "appearance.zoom", "100")
        .parse()
        .unwrap_or(100.0);
    let scale = (zoom_pct / 100.0).clamp(0.5, 2.0);
    let _ = wv.set_zoom(scale);
}

fn apply_performance_settings<R: Runtime>(wv: &Webview<R>, settings: &HashMap<String, String>) {
    #[cfg(target_os = "linux")]
    {
        use webkit2gtk::{
            CacheModel, HardwareAccelerationPolicy, SettingsExt, WebContextExt, WebViewExt,
        };

        let preset = parse_setting_string(settings, "performance.preset", "default");
        let hardware = !preset.eq_ignore_ascii_case("compatibility")
            && parse_setting_bool(settings, "performance.hardwareAcceleration", true);
        let cache_model = parse_setting_string(settings, "performance.cacheModel", "browser");
        let use_document_cache = cache_model.eq_ignore_ascii_case("document");
        media_debug_log(&format!(
            "performance settings hardware={hardware} cache={cache_model}"
        ));

        if let Err(err) = wv.with_webview(move |platform| {
            let webview = platform.inner();
            if let Some(web_settings) = webview.settings() {
                // OnDemand is WebKit's default: accelerate video/canvas/WebGL
                // while leaving idle UI on the cheaper software path. Always
                // keeps an accelerated compositor (and GPU surfaces) alive for
                // every hidden account too.
                web_settings.set_hardware_acceleration_policy(if hardware {
                    HardwareAccelerationPolicy::OnDemand
                } else {
                    HardwareAccelerationPolicy::Never
                });

                // WebKitGTK disables media-stream capture by default, which
                // also hides `navigator.mediaDevices` and makes WhatsApp Web
                // treat the browser as unable to place calls. Enable
                // getUserMedia/getDisplayMedia and WebRTC explicitly before
                // the first navigation. Also let incoming call rings/audio
                // play without a fresh user gesture.
                web_settings.set_enable_media_stream(true);
                web_settings.set_enable_webrtc(true);
                web_settings.set_media_playback_requires_user_gesture(false);
                media_debug_log(&format!(
                    "webkit media stream={} webrtc={}",
                    web_settings.enables_media_stream(),
                    web_settings.enables_webrtc(),
                ));
            }
            if let Some(context) = webview.context() {
                context.set_cache_model(if use_document_cache {
                    CacheModel::DocumentViewer
                } else {
                    CacheModel::WebBrowser
                });
            }
        }) {
            log::warn!("failed to apply WebKit performance settings: {err}");
        }
    }

    #[cfg(not(target_os = "linux"))]
    {
        let _ = (wv, settings);
    }
}

fn apply_spellcheck_to_webview<R: Runtime>(wv: &Webview<R>, settings: &HashMap<String, String>) {
    let config = spellcheck_config(settings);

    #[cfg(target_os = "linux")]
    {
        use webkit2gtk::{WebContextExt, WebViewExt};
        let _ = wv.with_webview(move |platform| {
            if let Some(context) = platform.inner().context() {
                context.set_spell_checking_enabled(config.enabled);
                if config.enabled {
                    let languages: Vec<&str> =
                        config.languages.iter().map(String::as_str).collect();
                    context.set_spell_checking_languages(&languages);
                }
            }
        });
    }

    #[cfg(not(target_os = "linux"))]
    {
        let _ = (wv, config);
    }
}

fn apply_privacy_to_webview<R: Runtime>(wv: &Webview<R>, settings: &HashMap<String, String>) {
    let config = PrivacyConfig::from_settings(settings);

    #[cfg(target_os = "linux")]
    {
        use webkit2gtk::{
            NetworkProxyMode, NetworkProxySettings, SettingsExt, WebViewExt, WebsiteDataManagerExt,
        };
        let proxy_uri = config.proxy_url.clone();
        let strict = config.strict_proxy;
        let shield_active = config.webrtc_shield_active();

        if let Err(err) = wv.with_webview(move |platform| {
            let webview = platform.inner();
            if let Some(web_settings) = webview.settings() {
                // The WebRTC shield (and strict proxy) disable native WebRTC on
                // Linux so no UDP path can bypass the configured proxy. Without
                // them keep WebRTC enabled for platforms that compile it in.
                web_settings.set_enable_webrtc(!shield_active);
            }
            if let Some(data_manager) = webview.website_data_manager() {
                match proxy_uri.as_deref() {
                    Some(proxy_uri) => {
                        let mut proxy_settings = NetworkProxySettings::new(Some(proxy_uri), &[]);
                        if strict {
                            for scheme in ["http", "https", "ws", "wss"] {
                                proxy_settings.add_proxy_for_scheme(scheme, proxy_uri);
                            }
                        }
                        data_manager.set_network_proxy_settings(
                            NetworkProxyMode::Custom,
                            Some(&mut proxy_settings),
                        );
                    }
                    None => {
                        data_manager.set_network_proxy_settings(NetworkProxyMode::Default, None);
                    }
                }
            }
        }) {
            log::warn!("failed to apply WebKit privacy settings: {err}");
        }
        media_debug_log(&format!(
            "privacy proxy={} strict={} webrtc_shield={}",
            config.proxy_url.is_some(),
            config.strict_proxy,
            config.webrtc_shield_active()
        ));
    }

    #[cfg(not(target_os = "linux"))]
    {
        let _ = (wv, config);
    }
}

fn apply_runtime_to_webview<R: Runtime>(
    wv: &Webview<R>,
    account: &db::Account,
    settings: &HashMap<String, String>,
) -> Result<(), String> {
    if !parse_setting_bool(settings, "downloads.rememberSaveAsDirectory", true) {
        if let Ok(mut dirs) = last_save_directories().lock() {
            dirs.remove(&account.id);
        }
    }
    apply_zoom_to_webview(wv, settings);
    apply_performance_settings(wv, settings);
    apply_spellcheck_to_webview(wv, settings);
    apply_privacy_to_webview(wv, settings);

    let wa_theme = parse_setting_string(settings, "appearance.whatsappTheme", "system");
    let custom_enabled = parse_setting_bool(settings, "custom.enabled", false);
    let custom_css = parse_setting_string(settings, "custom.css", "");
    let custom_js = parse_setting_string(settings, "custom.js", "");
    let spellcheck = spellcheck_config(settings);
    let privacy = PrivacyConfig::from_settings(settings);

    let notif_patch = notification_patch(account, settings);
    let js = build_runtime_patch_js(&RuntimePatchInput {
        dnd: account.dnd,
        wa_theme: &wa_theme,
        custom_enabled,
        custom_css: &custom_css,
        custom_js: &custom_js,
        media_diag: media_diagnostics_enabled(),
        notif: &notif_patch,
        spellcheck: &spellcheck,
        webrtc_shield_active: privacy.webrtc_shield_active(),
    });
    wv.eval(&js)
        .map_err(|err| format!("Failed to update WhatsApp webview script: {err}"))?;
    Ok(())
}

#[tauri::command]
pub fn sync_whatsapp_views<R: Runtime>(
    app: AppHandle<R>,
    state: tauri::State<'_, AppState>,
    input: SyncViewsInput,
) -> Result<(), String> {
    let (accounts, settings) = {
        let conn = state
            .db
            .lock()
            .map_err(|_| "Database is currently unavailable".to_string())?;
        let accounts = db::list_accounts(&conn).map_err(|e| e.to_string())?;
        let settings = db::get_settings(&conn).map_err(|e| e.to_string())?;
        (accounts, settings)
    };

    let Some(main_window) = app.get_window("main") else {
        return Ok(());
    };

    let enabled_ids: HashSet<String> = accounts
        .iter()
        .filter(|a| a.enabled)
        .map(|a| a.id.clone())
        .collect();

    // Destroy child webviews for deleted or disabled accounts (ACC-03)
    for (label, wv) in app.webviews() {
        if let Some(acc_id) = label.strip_prefix("wa-") {
            if !enabled_ids.contains(acc_id) {
                mark_account_visible(acc_id);
                let _ = wv.hide();
                let _ = wv.close();
            }
        }
    }

    let valid_bounds = input
        .bounds
        .as_ref()
        .filter(|b| b.width > 40.0 && b.height > 40.0);

    // Keep inactive accounts fully loaded (instant switch, background
    // notifications) unless the user opts into memory savings. WebKitGTK has no
    // per-view memory cap, so the only way to hand RAM back is to destroy the
    // web process. When "keep accounts loaded" is off we evict every non-active
    // account after a short grace period; it is rebuilt from its persistent
    // profile on the next switch.
    let keep_loaded = parse_setting_bool(&settings, "performance.keepAccountsLoaded", true);

    for account in accounts.iter().filter(|a| a.enabled) {
        let should_show = input.visible
            && input.active_id.as_deref() == Some(account.id.as_str())
            && valid_bounds.is_some();

        if should_evict_account(keep_loaded, should_show) {
            if let Some(wv) = app.get_webview(&webview_label(&account.id)) {
                if mark_account_hidden(&account.id) {
                    media_debug_log(&format!("account {} evicted to free memory", account.id));
                }
                close_webview_blocking(&app, &wv);
            }
            continue;
        }

        let wv = ensure_account_webview(&app, &main_window, account, &settings, &state.data_dir)?;
        // View sync runs on every resize/dialog change: only adjust zoom here.
        // Scripts are applied at creation, after each page load, and by
        // apply_whatsapp_customization when runtime settings or DND change.
        apply_zoom_to_webview(&wv, &settings);

        if should_show {
            let was_hidden = is_account_hidden(&account.id);
            mark_account_visible(&account.id);
            if was_hidden {
                media_debug_log(&format!("account {} visible", account.id));
            }
            if let Some(b) = valid_bounds {
                let _ = wv.set_bounds(Rect {
                    position: LogicalPosition::new(b.x, b.y).into(),
                    size: LogicalSize::new(b.width, b.height).into(),
                });
                let _ = wv.show();
            }
        } else {
            // Keep the webview connected for notifications, but stop any
            // background video/audio decoding while the account is hidden.
            if mark_account_hidden(&account.id) {
                media_debug_log(&format!(
                    "account {} hidden (visible={} active={:?} bounds={})",
                    account.id,
                    input.visible,
                    input.active_id,
                    valid_bounds.is_some()
                ));
                pause_webview_media(&wv);
            }
            let _ = wv.hide();
        }
    }

    Ok(())
}

#[tauri::command]
pub fn reload_whatsapp_account<R: Runtime>(app: AppHandle<R>, id: String) -> Result<(), String> {
    let label = webview_label(&id);
    if let Some(wv) = app.get_webview(&label) {
        wv.reload()
            .map_err(|err| format!("Failed to reload WhatsApp webview: {err}"))?;
    }
    Ok(())
}

/// Build the WhatsApp Web deep link used to open a direct chat. The message is
/// optional and passed as the `text` query parameter so WhatsApp opens the
/// composer with it prefilled.
fn build_chat_url(phone: &str, message: Option<&str>) -> Result<Url, String> {
    let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() < 7 {
        return Err("Enter a valid phone number including country code.".into());
    }
    let mut url = Url::parse(&format!("{WHATSAPP_WEB_URL}/send"))
        .map_err(|err| format!("Invalid phone chat URL: {err}"))?;
    {
        let mut pairs = url.query_pairs_mut();
        pairs.append_pair("phone", &digits);
        if let Some(text) = message.map(str::trim).filter(|text| !text.is_empty()) {
            pairs.append_pair("text", text);
        }
    }
    Ok(url)
}

/// Build the script that opens a direct chat inside the already-running
/// WhatsApp Web SPA. Navigating to `/send?...` forces a full reload, which
/// makes the chat appear late (or only after a manual reload). Using the
/// internal chat store opens it immediately. If WhatsApp's modules are not
/// available (logged out, still booting, or renamed upstream) the script
/// falls back to navigating to the deep link.
fn build_open_chat_script(digits: &str, message: Option<&str>, url: &Url) -> String {
    let text = message.map(str::trim).filter(|text| !text.is_empty());
    let args = serde_json::json!({
        "digits": digits,
        "text": text,
        "fallbackUrl": url.as_str(),
    });
    let template = r#"(function () {
  var args = __ANTARA_OPEN_CHAT_ARGS__;
  var digits = args.digits;
  var text = args.text;
  var fallbackUrl = args.fallbackUrl;
  var sleep = function (ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  };
  var req = function (name) {
    try { return window.require ? window.require(name) : null; } catch (e) { return null; }
  };
  var fail = function () {
    try { window.location.assign(fallbackUrl); } catch (e) {}
  };
  (async function () {
    try {
      var findChat = null;
      for (var i = 0; i < 40; i++) {
        if (typeof window.require === "function") {
          findChat = req("WAWebFindChatAction");
          if (findChat && findChat.findOrCreateLatestChat) break;
        }
        await sleep(250);
      }
      if (!findChat || !findChat.findOrCreateLatestChat) { fail(); return; }
      var widFactory = req("WAWebWidFactory");
      var cmdModule = req("WAWebCmd");
      var cmd = cmdModule && cmdModule.Cmd;
      if (!widFactory || !widFactory.createUserWidOrThrow || !cmd || !cmd.openChatBottom) {
        fail();
        return;
      }
      var wid = widFactory.createUserWidOrThrow(digits, "c.us");
      var result = await findChat.findOrCreateLatestChat(wid, "newChatFlow");
      if (!result || !result.chat) { fail(); return; }
      var chat = result.chat;
      var storeModule = req("WAWebChatCollection");
      var store = storeModule && (storeModule.ChatCollection || storeModule.ChatCollectionImpl);
      try {
        if (store && typeof store.get === "function" && chat.id) {
          chat = store.get(chat.id) || chat;
        }
      } catch (e) {}
      var openLegacy = function () {
        try {
          var legacy = cmd.openChatBottom(chat);
          if (legacy && typeof legacy.catch === "function") {
            legacy.catch(function () { fail(); });
          }
        } catch (e) { fail(); }
      };
      try {
        var opened = cmd.openChatBottom({ chat: chat });
        if (opened && typeof opened.catch === "function") {
          opened.catch(openLegacy);
        }
      } catch (e) {
        openLegacy();
      }
      if (!text) return;
      var applyText = function () {
        var applied = false;
        var composeModule = req("WAWebComposeBoxActions");
        var compose = composeModule && (composeModule.ComposeBoxActions || composeModule.ComposeBoxActionsClass);
        try {
          if (typeof chat.setComposeContents === "function") {
            chat.setComposeContents({ text: text, timestamp: Math.floor(Date.now() / 1000) });
            applied = true;
          }
        } catch (e) {}
        try {
          if (compose && typeof compose.setTextContent === "function") {
            compose.setTextContent(chat, text);
            applied = true;
          }
        } catch (e) {}
        if (applied) return true;
        try {
          var box = document.querySelector('footer div[contenteditable="true"]');
          if (box) {
            box.focus();
            document.execCommand("insertText", false, text);
            return true;
          }
        } catch (e) {}
        return false;
      };
      var applied = applyText();
      for (var j = 0; !applied && j < 20; j++) {
        await sleep(250);
        applied = applyText();
      }
    } catch (e) {
      fail();
    }
  })();
})();"#;
    template.replacen("__ANTARA_OPEN_CHAT_ARGS__", &args.to_string(), 1)
}

#[tauri::command]
pub fn open_whatsapp_chat<R: Runtime>(
    app: AppHandle<R>,
    id: String,
    phone: String,
    message: Option<String>,
) -> Result<(), String> {
    let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
    let url = build_chat_url(&phone, message.as_deref())?;
    let label = webview_label(&id);
    if let Some(wv) = app.get_webview(&label) {
        let script = build_open_chat_script(&digits, message.as_deref(), &url);
        if wv.eval(&script).is_err() {
            wv.navigate(url)
                .map_err(|err| format!("Failed to open chat for +{digits}: {err}"))?;
        }
    } else {
        return Err("Account webview is not active".into());
    }
    Ok(())
}

#[tauri::command]
pub fn apply_whatsapp_customization<R: Runtime>(
    app: AppHandle<R>,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    let (accounts, settings) = {
        let conn = state
            .db
            .lock()
            .map_err(|_| "Database is currently unavailable".to_string())?;
        let accounts = db::list_accounts(&conn).map_err(|e| e.to_string())?;
        let settings = db::get_settings(&conn).map_err(|e| e.to_string())?;
        (accounts, settings)
    };

    for account in accounts.iter().filter(|a| a.enabled) {
        if let Some(wv) = app.get_webview(&webview_label(&account.id)) {
            let _ = apply_runtime_to_webview(&wv, account, &settings);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_spellcheck() -> SpellcheckConfig {
        SpellcheckConfig {
            enabled: true,
            language_tag: "en-US".into(),
            languages: vec!["en_US".into()],
        }
    }

    fn test_patch<'a>(
        notif: &'a NotificationPatch,
        spellcheck: &'a SpellcheckConfig,
        media_diag: bool,
        webrtc_shield_active: bool,
    ) -> RuntimePatchInput<'a> {
        RuntimePatchInput {
            dnd: false,
            wa_theme: "system",
            custom_enabled: false,
            custom_css: "",
            custom_js: "",
            media_diag,
            notif,
            spellcheck,
            webrtc_shield_active,
        }
    }

    #[test]
    fn only_inactive_accounts_are_evicted_when_keep_loaded_is_off() {
        // Default: keep everything loaded for instant switch + notifications.
        assert!(!should_evict_account(true, false));
        assert!(!should_evict_account(true, true));
        // Memory-saving: tear down only the account that is not on screen.
        assert!(should_evict_account(false, false));
        assert!(!should_evict_account(false, true));
    }

    #[test]
    fn parses_whatsapp_unread_title() {
        assert_eq!(parse_unread_from_title("WhatsApp"), 0);
        assert_eq!(parse_unread_from_title("(3) WhatsApp"), 3);
        assert_eq!(parse_unread_from_title("  (12) WhatsApp Web"), 12);
        assert_eq!(parse_unread_from_title("(abc) WhatsApp"), 0);
    }

    #[test]
    fn allows_only_whatsapp_hosts() {
        for allowed in [
            "https://web.whatsapp.com/send?phone=62812",
            "https://whatsapp.com/",
            "https://chat.whatsapp.com/invite/abc",
            "https://media.whatsapp.net/file",
            "https://wa.me/62812",
            "about:blank",
        ] {
            assert!(
                is_allowed_whatsapp_url(&Url::parse(allowed).unwrap()),
                "{allowed} should be allowed as a WhatsApp navigation target"
            );
        }
        for blocked in [
            "https://evil.example.com",
            "https://web.whatsapp.com.evil.example",
            "https://web.whatsapp.com:8443/",
            "http://web.whatsapp.com/",
            "ftp://web.whatsapp.com/",
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "blob:https://web.whatsapp.com/1234",
            "about:srcdoc",
            "file:///etc/passwd",
        ] {
            assert!(
                !is_allowed_whatsapp_url(&Url::parse(blocked).unwrap()),
                "{blocked} must not be an allowed top-level navigation"
            );
        }
    }

    #[test]
    fn media_permissions_are_limited_to_primary_whatsapp_origin() {
        let primary = Url::parse("https://web.whatsapp.com/").unwrap();
        assert!(is_whatsapp_permission_origin(&primary));
        assert_eq!(
            permission_response_for_url(Some(&primary), PermissionKind::Microphone),
            PermissionResponse::Allow
        );
        assert_eq!(
            permission_response_for_url(Some(&primary), PermissionKind::Camera),
            PermissionResponse::Allow
        );
        assert_eq!(
            permission_response_for_url(Some(&primary), PermissionKind::DisplayCapture),
            PermissionResponse::Allow
        );

        for untrusted in [
            "https://evil.example.com/",
            "https://chat.whatsapp.com/",
            "https://web.whatsapp.com.evil.example/",
            "https://web.whatsapp.com:8443/",
            "http://web.whatsapp.com/",
            "data:text/html,<script>getUserMedia()</script>",
            "blob:https://web.whatsapp.com/not-an-origin",
        ] {
            let url = Url::parse(untrusted).unwrap();
            assert!(
                !is_whatsapp_permission_origin(&url),
                "{untrusted} must not receive media permissions"
            );
            assert_eq!(
                permission_response_for_url(Some(&url), PermissionKind::Camera),
                PermissionResponse::Deny
            );
            assert_eq!(
                permission_response_for_url(Some(&url), PermissionKind::Microphone),
                PermissionResponse::Deny
            );
        }
        assert_eq!(
            permission_response_for_url(None, PermissionKind::Microphone),
            PermissionResponse::Deny
        );

        // Other permission kinds are never auto-granted, even on the primary origin.
        for kind in [PermissionKind::Geolocation, PermissionKind::Other] {
            assert_ne!(
                permission_response_for_url(Some(&primary), kind),
                PermissionResponse::Allow
            );
        }
        for kind in [PermissionKind::Notifications, PermissionKind::ClipboardRead] {
            assert_eq!(
                permission_response_for_url(Some(&primary), kind),
                PermissionResponse::Allow
            );
            assert_eq!(
                permission_response_for_url(
                    Some(&Url::parse("https://chat.whatsapp.com/").unwrap()),
                    kind
                ),
                PermissionResponse::Deny
            );
        }
    }

    #[test]
    fn builds_chat_url_with_optional_message() {
        let plain = build_chat_url("+62 812-3456-7890", None).unwrap();
        assert_eq!(
            plain.as_str(),
            "https://web.whatsapp.com/send?phone=6281234567890"
        );

        let with_text = build_chat_url("+62 812 3456 7890", Some("Hello world\nline 2")).unwrap();
        let pairs: HashMap<_, _> = with_text.query_pairs().into_owned().collect();
        assert_eq!(
            pairs.get("phone").map(String::as_str),
            Some("6281234567890")
        );
        assert_eq!(
            pairs.get("text").map(String::as_str),
            Some("Hello world\nline 2")
        );

        let blank = build_chat_url("+62 812 3456 7890", Some("   ")).unwrap();
        assert!(blank.query_pairs().all(|(key, _)| key != "text"));

        assert!(build_chat_url("123", Some("hi")).is_err());
    }

    #[test]
    fn open_chat_script_escapes_message() {
        let message = "Hi \"there\"\n\\ bye";
        let url = build_chat_url("+62 812 3456 7890", Some(message)).unwrap();
        let script = build_open_chat_script("6281234567890", Some(message), &url);
        assert!(script.contains("findOrCreateLatestChat"));
        assert!(script.contains(r#""digits":"6281234567890""#));
        assert!(!script.contains("__ANTARA_OPEN_CHAT_ARGS__"));
        assert!(script.contains(r#""text":"Hi \"there\"\n\\ bye""#));
    }

    #[test]
    fn desktop_user_agents_follow_platform() {
        let linux = desktop_user_agent_for(TargetOs::Linux, "x86_64");
        assert!(linux.contains("(X11; Linux x86_64)"));
        assert!(linux.contains("Chrome/"));
        assert!(!linux.contains("Macintosh"));

        let windows = desktop_user_agent_for(TargetOs::Windows, "x86_64");
        assert!(windows.contains("(Windows NT 10.0; Win64; x64)"));
        assert!(windows.contains("Chrome/"));
        assert!(!windows.contains("Linux"));
        assert_eq!(platform_for_os(TargetOs::Windows, "x86_64"), "Win32");

        let macos = desktop_user_agent_for(TargetOs::MacOs, "aarch64");
        assert!(macos.contains("(Macintosh; Intel Mac OS X 10_15_7)"));
        assert!(macos.contains("Safari/"));
        assert!(!macos.contains("Chrome/"));
        assert_eq!(platform_for_os(TargetOs::MacOs, "aarch64"), "MacIntel");
    }

    #[test]
    fn default_desktop_user_agent_matches_host_os() {
        let ua = default_desktop_ua();
        let platform = device_platform();
        match host_os() {
            TargetOs::Linux => {
                assert!(ua.contains(&format!("(X11; {platform})")));
                assert!(ua.contains("Chrome/"));
                assert_eq!(platform, format!("Linux {}", device_arch_for_ua()));
            }
            TargetOs::Windows => {
                assert!(ua.contains("(Windows NT 10.0; Win64; x64)"));
                assert!(ua.contains("Chrome/"));
                assert_eq!(platform, "Win32");
            }
            TargetOs::MacOs => {
                assert!(ua.contains("(Macintosh; Intel Mac OS X"));
                assert!(ua.contains("Safari/"));
                assert_eq!(platform, "MacIntel");
            }
        }
    }

    #[test]
    fn navigator_platform_tracks_custom_user_agent() {
        assert_eq!(
            platform_for_user_agent(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
            ),
            "Win32"
        );
        assert_eq!(
            platform_for_user_agent(
                "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
            ),
            "Linux aarch64"
        );
        assert_eq!(
            platform_for_user_agent(
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.3 Safari/605.1.15"
            ),
            "MacIntel"
        );
        assert_eq!(platform_for_user_agent("Custom"), device_platform());
    }

    #[test]
    fn init_script_overrides_navigator_identity() {
        let ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
        let script = build_init_script(
            false,
            "dark",
            ua,
            "Linux x86_64",
            &NotificationPatch::default(),
        );
        assert!(script.contains("antaraPatchNavigator(\"userAgent\", antaraUA)"));
        assert!(script.contains("antaraPatchNavigator(\"platform\", antaraPlatform)"));
        assert!(script.contains("Chrome/131.0.0.0"));
        assert!(script.contains("Linux x86_64"));
    }

    #[test]
    fn escapes_user_agent_in_init_script() {
        let ua = "Custom \"UA\" \\ test";
        let script = build_init_script(
            false,
            "system",
            ua,
            "Linux x86_64",
            &NotificationPatch::default(),
        );
        assert!(script.contains(r#"var antaraUA = "Custom \"UA\" \\ test";"#));
    }

    #[test]
    fn init_script_restores_video_volume_overwritten_by_system() {
        let ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
        let script = build_init_script(
            false,
            "system",
            ua,
            "Linux x86_64",
            &NotificationPatch::default(),
        );
        assert!(script.contains("antaraRestoreVideoVolume"));
        assert!(script.contains("volumechange"));
        assert!(script.contains("HTMLMediaElement.prototype"));
    }

    #[test]
    fn init_script_exposes_media_pause_helper() {
        let ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
        let script = build_init_script(
            false,
            "system",
            ua,
            "Linux x86_64",
            &NotificationPatch::default(),
        );
        assert!(script.contains("__antaraPauseMedia"));
        assert!(script.contains("video, audio"));
    }

    #[test]
    fn runtime_patch_drops_rounded_clip_while_video_plays() {
        let script = build_runtime_patch_js(&test_patch(
            &NotificationPatch::default(),
            &test_spellcheck(),
            false,
            false,
        ));
        assert!(script.contains("antara-video-active"));
        assert!(script.contains("clip-path: none"));
        assert!(script.contains("__ANTARA_MEDIA_FRAME_PATCHED__"));
    }

    #[test]
    fn init_script_gates_notifications_and_masks_names() {
        let ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
        let patch = NotificationPatch {
            enabled: false,
            hide_names: true,
            label: "Kantor \"A\"".into(),
            sound_override: true,
        };
        let script = build_init_script(false, "system", ua, "Linux x86_64", &patch);
        assert!(script.contains("window.__ANTARA_NOTIFICATIONS_ENABLED__ = false;"));
        assert!(script.contains("window.__ANTARA_HIDE_NAMES__ = true;"));
        assert!(script.contains("window.__ANTARA_SOUND_OVERRIDE__ = true;"));
        assert!(script.contains("ServiceWorkerRegistration"));
        assert!(script.contains("showNotification"));
        assert!(script.contains("window.__ANTARA_SW_NOTIFICATION_PATCHED__"));
        assert!(script.contains("window.webkit.messageHandlers.antara"));
        assert!(script.contains("notification-sound"));
        assert!(script.contains(r#"window.__ANTARA_ACCOUNT_LABEL__ = "Kantor \"A\"";"#));
        assert!(script.contains("notifOptions.silent = true"));
        assert!(script.contains(r#"notifOptions.body = "New message""#));
        if cfg!(target_os = "linux") {
            assert!(script.contains("window.__ANTARA_HOST_NOTIFICATIONS__ = true;"));
            assert!(script.contains("antaraPostHostNotification"));
        }

        let runtime = build_runtime_patch_js(&test_patch(&patch, &test_spellcheck(), false, false));
        assert!(runtime.contains("window.__ANTARA_NOTIFICATIONS_ENABLED__ = false;"));
        assert!(runtime.contains("window.__ANTARA_HIDE_NAMES__ = true;"));
        assert!(runtime.contains("window.__ANTARA_SOUND_OVERRIDE__ = true;"));
    }

    #[test]
    fn parses_service_worker_host_notification_payload() {
        assert_eq!(
            parse_host_notification(
                r#"{"type":"notification","title":"Personal","body":"New message"}"#
            ),
            Some(("Personal".into(), "New message".into()))
        );
        assert_eq!(
            parse_host_notification(r#"{"type":"notification","title":"","body":"Halo"}"#),
            Some(("Antara".into(), "Halo".into()))
        );
        assert_eq!(parse_host_notification("notification-sound"), None);
        assert_eq!(
            parse_host_notification(r#"{"type":"other","title":"Ignore"}"#),
            None
        );
    }

    #[test]
    fn media_diagnostics_are_opt_in() {
        let without = build_runtime_patch_js(&test_patch(
            &NotificationPatch::default(),
            &test_spellcheck(),
            false,
            false,
        ));
        assert!(!without.contains("__ANTARA_MEDIA_DIAG__"));
        assert!(!without.contains("ANTARA-DIAG"));

        let with = build_runtime_patch_js(&test_patch(
            &NotificationPatch::default(),
            &test_spellcheck(),
            true,
            false,
        ));
        assert!(with.contains("__ANTARA_MEDIA_DIAG__"));
    }

    #[test]
    fn maps_spellcheck_languages_to_system_dictionaries() {
        let mut settings = HashMap::new();
        settings.insert("spellcheck.enabled".into(), "false".into());
        settings.insert("spellcheck.language".into(), "\"id\"".into());
        let config = spellcheck_config(&settings);
        assert!(!config.enabled);
        assert_eq!(config.languages[0], "id_ID");
        assert_eq!(config.language_tag, "id-ID");

        let fallback = spellcheck_languages_for("pt-BR");
        assert_eq!(fallback, vec!["pt_BR".to_string()]);
        assert_eq!(spellcheck_languages_for("")[0], "en_US");
    }

    #[test]
    fn webrtc_shield_only_applies_when_proxy_is_configured() {
        let mut settings = HashMap::new();
        settings.insert("privacy.proxyEnabled".into(), "true".into());
        settings.insert("privacy.proxyHost".into(), "\"127.0.0.1\"".into());
        settings.insert("privacy.proxyPort".into(), "\"1080\"".into());
        settings.insert("privacy.webrtcShield".into(), "true".into());
        let proxied = PrivacyConfig::from_settings(&settings);
        assert!(proxied.proxy_url.is_some());
        assert!(!proxied.strict_proxy);
        assert!(proxied.webrtc_shield_active());

        settings.insert("privacy.webrtcShield".into(), "false".into());
        assert!(!PrivacyConfig::from_settings(&settings).webrtc_shield_active());

        settings.insert("privacy.strictProxy".into(), "true".into());
        let strict = PrivacyConfig::from_settings(&settings);
        assert!(strict.strict_proxy);
        assert!(strict.webrtc_shield_active());

        settings.insert("privacy.proxyEnabled".into(), "false".into());
        assert!(!PrivacyConfig::from_settings(&settings).webrtc_shield_active());
    }

    #[test]
    fn runtime_patch_exposes_shield_and_spellcheck_state() {
        let mut settings = HashMap::new();
        settings.insert("spellcheck.enabled".into(), "false".into());
        settings.insert("spellcheck.language".into(), "\"id\"".into());
        let spellcheck = spellcheck_config(&settings);
        let script = build_runtime_patch_js(&test_patch(
            &NotificationPatch::default(),
            &spellcheck,
            false,
            true,
        ));
        assert!(script.contains("window.__ANTARA_SPELLCHECK__ = false;"));
        assert!(script.contains("window.__ANTARA_SPELLCHECK_LANGUAGE__ = \"id-ID\";"));
        assert!(script.contains("window.__ANTARA_WEBRTC_SHIELD__ = true;"));
        assert!(script.contains("iceTransportPolicy = \"relay\""));
        assert!(script.contains("AntaraRTCPeerConnection"));
    }

    #[test]
    fn download_preferences_honor_mode_directory_and_memory() {
        let mut settings = HashMap::new();
        settings.insert("downloads.mode".into(), "\"ask\"".into());
        settings.insert(
            "downloads.directory".into(),
            "\"/tmp/antara-downloads\"".into(),
        );
        settings.insert("downloads.rememberSaveAsDirectory".into(), "false".into());
        let prefs = download_preferences(&settings);
        assert_eq!(prefs.mode, "ask");
        assert_eq!(prefs.directory, PathBuf::from("/tmp/antara-downloads"));
        assert!(!prefs.remember_save_as_directory);

        settings.insert("downloads.mode".into(), "\"unexpected\"".into());
        assert_eq!(download_preferences(&settings).mode, "auto");
    }

    #[test]
    fn sanitizes_download_filenames() {
        let dir = Path::new("/tmp/antara-dl-test");
        assert_eq!(
            sanitize_download_path(dir, Path::new("../../etc/passwd")),
            dir.join("passwd")
        );
        assert_eq!(
            sanitize_download_path(dir, Path::new("report\0.pdf")),
            dir.join("report.pdf")
        );
    }

    #[test]
    fn retries_transient_profile_removal_failures() {
        let mut calls = 0;
        let result = remove_with_retry(
            || {
                calls += 1;
                if calls < 3 {
                    Err(io::Error::new(
                        io::ErrorKind::PermissionDenied,
                        "still in use",
                    ))
                } else {
                    Ok(())
                }
            },
            5,
            Duration::from_millis(1),
        );
        assert!(result.is_ok());
        assert_eq!(calls, 3);

        let mut failed_calls = 0;
        let result = remove_with_retry(
            || {
                failed_calls += 1;
                Err(io::Error::new(io::ErrorKind::PermissionDenied, "locked"))
            },
            3,
            Duration::from_millis(1),
        );
        assert!(result.is_err());
        assert_eq!(failed_calls, 3);
    }

    #[test]
    fn removes_incomplete_downloads_and_ignores_missing_files() {
        let dir =
            std::env::temp_dir().join(format!("antara-download-cleanup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let partial = dir.join("partial.bin");
        std::fs::write(&partial, b"partial").unwrap();
        let missing = dir.join("missing.bin");

        let removed =
            remove_incomplete_downloads(vec![("1".into(), partial.clone()), ("2".into(), missing)]);
        assert_eq!(removed, 1);
        assert!(!partial.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn remove_profile_dir_retries_while_profile_is_still_locked() {
        use std::os::unix::fs::PermissionsExt;

        let root = std::env::temp_dir().join(format!("antara-profile-race-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let data_dir = root.join("data");
        let dir = profile_dir(&data_dir, "7");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("Cookies"), b"session").unwrap();

        let profiles = dir.parent().unwrap().to_path_buf();
        std::fs::set_permissions(&profiles, std::fs::Permissions::from_mode(0o555)).unwrap();
        let unlock = profiles.clone();
        let restorer = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(60));
            std::fs::set_permissions(&unlock, std::fs::Permissions::from_mode(0o755)).unwrap();
        });

        remove_profile_dir(&data_dir, "7");
        restorer.join().unwrap();

        assert!(!dir.exists(), "profile dir should be removed after retry");
        let _ = std::fs::remove_dir_all(&root);
    }
}
