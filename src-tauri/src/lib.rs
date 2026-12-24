use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::webview::NewWindowResponse;
use tauri::{
    Emitter, LogicalPosition, LogicalSize, Manager, RunEvent, Url, WebviewBuilder, WebviewUrl,
    Window, WindowEvent,
};

mod db;
mod diagnostics;
mod storage;
mod whatsapp;

pub const SCHEMA_VERSION: i64 = 2;

static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);

pub(crate) fn is_shutting_down() -> bool {
    SHUTTING_DOWN.load(Ordering::SeqCst)
}

pub struct AppState {
    pub db: Mutex<Connection>,
    pub data_dir: PathBuf,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub data_dir: String,
    pub schema_version: i64,
    pub platform: String,
    pub webview_engine: String,
}

fn app_platform_name() -> String {
    if cfg!(target_os = "windows") {
        "Windows".into()
    } else if cfg!(target_os = "macos") {
        "macOS".into()
    } else if cfg!(target_os = "linux") {
        "Linux".into()
    } else {
        std::env::consts::OS.to_string()
    }
}

fn app_webview_engine_name() -> String {
    if cfg!(target_os = "windows") {
        "WebView2 (Chromium)".into()
    } else if cfg!(target_os = "macos") {
        "WKWebView".into()
    } else if cfg!(target_os = "linux") {
        "WebKitGTK (system)".into()
    } else {
        "System WebView".into()
    }
}

/// WebView2 defaults match wry, plus autoplay so incoming call rings and
/// notification tones can play without a fresh user gesture (mirrors the
/// WebKitGTK `media_playback_requires_user_gesture(false)` setting).
#[cfg(target_os = "windows")]
pub(crate) const WINDOWS_WEBVIEW_BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAccountInput {
    pub name: String,
    pub icon: Option<String>,
    pub icon_kind: Option<String>,
    pub user_agent: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAccountInput {
    pub id: String,
    pub name: String,
    pub icon: Option<String>,
    pub icon_kind: String,
    pub enabled: bool,
    pub dnd: bool,
    pub user_agent: Option<String>,
    #[serde(default)]
    pub notification_sound: Option<String>,
}

fn with_db<T>(
    state: &tauri::State<'_, AppState>,
    f: impl FnOnce(&Connection) -> Result<T, db::DbError>,
) -> Result<T, String> {
    let conn = state
        .db
        .lock()
        .map_err(|_| "Database is currently unavailable".to_string())?;
    f(&conn).map_err(|err| err.to_string())
}

#[tauri::command]
fn get_app_info(state: tauri::State<'_, AppState>) -> AppInfo {
    let schema_version = state
        .db
        .lock()
        .ok()
        .and_then(|conn| db::schema_version(&conn).ok())
        .unwrap_or(0);

    AppInfo {
        name: "Antara".into(),
        version: env!("CARGO_PKG_VERSION").into(),
        data_dir: state.data_dir.display().to_string(),
        schema_version,
        platform: app_platform_name(),
        webview_engine: app_webview_engine_name(),
    }
}

#[tauri::command]
fn list_accounts(state: tauri::State<'_, AppState>) -> Result<Vec<db::Account>, String> {
    with_db(&state, db::list_accounts)
}

#[tauri::command]
fn create_account(
    state: tauri::State<'_, AppState>,
    input: CreateAccountInput,
) -> Result<db::Account, String> {
    let icon_kind = input.icon_kind.as_deref().unwrap_or("preset");
    with_db(&state, |conn| {
        db::create_account(
            conn,
            &input.name,
            input.icon.as_deref(),
            icon_kind,
            input.user_agent.as_deref(),
        )
    })
}

#[tauri::command]
fn update_account(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    input: UpdateAccountInput,
) -> Result<db::Account, String> {
    let previous_ua = with_db(&state, |conn| db::get_account(conn, &input.id))?
        .and_then(|account| account.user_agent)
        .map(|ua| ua.trim().to_string())
        .filter(|ua| !ua.is_empty());
    let updated = with_db(&state, |conn| {
        db::update_account(
            conn,
            &input.id,
            &input.name,
            input.icon.as_deref(),
            &input.icon_kind,
            input.enabled,
            input.dnd,
            input.user_agent.as_deref(),
            input.notification_sound.as_deref(),
        )
    })?;
    let updated_ua = updated
        .user_agent
        .as_deref()
        .map(str::trim)
        .filter(|ua| !ua.is_empty())
        .map(str::to_string);

    // The user agent is applied through the webview's initialization script,
    // so recreate the child webview when an account's UA override changes.
    if previous_ua != updated_ua {
        if let Some(wv) = app.get_webview(&whatsapp::webview_label(&input.id)) {
            let _ = wv.hide();
            let _ = wv.close();
        }
    }

    // The notification patch reads the sound override to silence the OS
    // notification sound when Antara plays its own tone.
    whatsapp::refresh_account_runtime(&app, &input.id);

    Ok(updated)
}

/// Close an account webview and wait until the runtime has actually removed
/// it on the main thread before deleting its profile directory.
fn close_webview_and_wait(app: &tauri::AppHandle, label: &str) {
    if let Some(wv) = app.get_webview(label) {
        let _ = wv.hide();
        if let Err(err) = wv.close() {
            log::warn!("failed to close webview {label}: {err}");
        }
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

/// Flush SQLite, close WhatsApp child webviews and remove partial downloads.
/// Safe to call more than once; only the first call performs the work.
fn perform_clean_shutdown(app: &tauri::AppHandle) {
    if SHUTTING_DOWN.swap(true, Ordering::SeqCst) {
        return;
    }
    log::info!("starting clean shutdown");

    let pending_downloads = whatsapp::take_active_downloads();
    let mut closed = 0usize;
    for (label, wv) in app.webviews() {
        if !label.starts_with("wa-") {
            continue;
        }
        let _ = wv.hide();
        match wv.close() {
            Ok(()) => closed += 1,
            Err(err) => log::warn!("failed to close webview {label} during shutdown: {err}"),
        }
    }
    log::info!("closed {closed} WhatsApp webview(s)");

    let removed = whatsapp::remove_incomplete_downloads(pending_downloads);
    if removed > 0 {
        log::info!("removed {removed} incomplete download file(s)");
    }

    if let Some(state) = app.try_state::<AppState>() {
        match state.db.lock() {
            Ok(conn) => match db::flush(&conn) {
                Ok(()) => log::info!("flushed SQLite database"),
                Err(err) => log::warn!("failed to flush SQLite database: {err}"),
            },
            Err(_) => log::warn!("failed to lock database during shutdown"),
        }
    }

    log::info!("clean shutdown complete");
}

#[tauri::command]
async fn delete_account(
    state: tauri::State<'_, AppState>,
    app: tauri::AppHandle,
    id: String,
) -> Result<(), String> {
    let data_dir = state.data_dir.clone();
    close_webview_and_wait(&app, &whatsapp::webview_label(&id));
    with_db(&state, |conn| db::delete_account(conn, &id))?;
    whatsapp::forget_account_runtime(&id);
    tauri::async_runtime::spawn_blocking(move || {
        whatsapp::remove_profile_dir(&data_dir, &id);
    })
    .await
    .map_err(|err| format!("Failed to delete account profile: {err}"))?;
    Ok(())
}

#[tauri::command]
fn get_settings(state: tauri::State<'_, AppState>) -> Result<HashMap<String, String>, String> {
    with_db(&state, db::get_settings)
}

#[tauri::command]
fn set_setting(
    state: tauri::State<'_, AppState>,
    key: String,
    value: String,
) -> Result<(), String> {
    with_db(&state, |conn| db::set_setting(conn, &key, &value))
}

#[tauri::command]
fn hide_main_window(app: tauri::AppHandle) {
    if let Some(win) = app.get_window("main") {
        let _ = win.hide();
    }
}

/// Per-account on-disk profile sizes, keyed by account id, for the storage view.
#[tauri::command]
async fn get_profile_usage(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<storage::ProfileUsage>, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || storage::usage(&data_dir).profiles)
        .await
        .map_err(|err| format!("Failed to read profile usage: {err}"))
}

/// Reset one account's local data (profile directory, IndexedDB, cookies) so it
/// can be re-linked. The account row is kept; the webview is rebuilt on the next
/// sync. Returns bytes reclaimed.
#[tauri::command]
async fn reset_account_profile(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<u64, String> {
    let data_dir = state.data_dir.clone();
    let freed = tauri::async_runtime::spawn_blocking(move || {
        whatsapp::reset_profile_data(&app, &data_dir, &id)
    })
    .await
    .map_err(|err| format!("Failed to reset account profile: {err}"))?;
    Ok(freed)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(&url).map_err(|err| format!("Invalid URL: {err}"))?;
    whatsapp::open_external_https(&parsed)
}

/// Report on-disk usage of the data directory, profile caches, logs, and any
/// leftover pre-rename data so Settings can surface it.
#[tauri::command]
async fn get_storage_usage(
    state: tauri::State<'_, AppState>,
) -> Result<storage::StorageUsage, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || storage::usage(&data_dir))
        .await
        .map_err(|err| format!("Failed to read storage usage: {err}"))
}

/// Delete leftover pre-rename data. Returns bytes reclaimed.
#[tauri::command]
async fn clear_legacy_data(state: tauri::State<'_, AppState>) -> Result<u64, String> {
    let data_dir = state.data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || storage::clear_legacy(&data_dir))
        .await
        .map_err(|err| format!("Failed to clear legacy data: {err}"))?
}

/// Remove WebKit asset caches for every profile, then reload the live account
/// webviews so they rebuild the cache. Session (cookies/IndexedDB) is preserved.
/// Returns bytes reclaimed.
#[tauri::command]
async fn clear_webview_cache(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<u64, String> {
    let data_dir = state.data_dir.clone();
    let freed =
        tauri::async_runtime::spawn_blocking(move || storage::clear_webview_cache(&data_dir))
            .await
            .map_err(|err| format!("Failed to clear webview cache: {err}"))??;
    for (label, wv) in app.webviews() {
        if label.starts_with("wa-") {
            let _ = wv.reload();
        }
    }
    Ok(freed)
}

fn init_db(data_dir: &Path) -> Result<Connection, db::DbError> {
    std::fs::create_dir_all(data_dir)?;
    db::open(&data_dir.join("accounts.db"))
}

/// The shell only ever renders Antara's bundled assets (or the local Vite dev
/// server while developing). Any attempt to navigate the privileged shell
/// webview to an external origin is rejected.
fn is_allowed_shell_url_with_dev(url: &Url, dev: bool) -> bool {
    match (url.scheme(), url.host_str()) {
        ("tauri", Some("localhost")) => url.port().is_none(),
        ("http", Some("tauri.localhost")) | ("https", Some("tauri.localhost")) => {
            url.port().is_none()
        }
        ("http", Some("localhost")) | ("http", Some("127.0.0.1")) if dev => {
            url.port() == Some(1420)
        }
        _ => false,
    }
}

pub(crate) fn is_allowed_shell_url(url: &Url) -> bool {
    is_allowed_shell_url_with_dev(url, tauri::is_dev())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Media diagnostics are opt-in (ANTARA_MEDIA_DIAG=1). Per-frame GStreamer
    // debug logging is expensive enough to cause video stutter on its own.
    #[cfg(debug_assertions)]
    {
        if std::env::var_os("ANTARA_MEDIA_DIAG")
            .map(|value| value != "0")
            .unwrap_or(false)
        {
            let dir = if cfg!(target_os = "linux") {
                Path::new("/tmp/opencode/antara-media").to_path_buf()
            } else {
                std::env::temp_dir().join("antara-media")
            };
            let _ = std::fs::create_dir_all(&dir);
            #[cfg(target_os = "linux")]
            if std::env::var_os("GST_DEBUG").is_none() {
                std::env::set_var("GST_DEBUG", "3,webkit*:5");
                std::env::set_var("GST_DEBUG_NO_COLOR", "1");
                std::env::set_var("GST_DEBUG_FILE", dir.join("gst.log"));
            }
        }
    }
    diagnostics::install_panic_hook();

    tauri::Builder::default()
        // Must be the first plugin: a second launch forwards its arguments
        // to the running instance and exits before setup can open the same
        // accounts.db or per-account webview profiles.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            log::info!("second instance request received; focusing main window");
            if let Some(window) = app.get_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let log_dir = diagnostics::init(&data_dir).unwrap_or_else(|err| {
                eprintln!("{err}");
                diagnostics::log_dir(&data_dir)
            });
            let conn = init_db(&data_dir).map_err(|err| {
                log::error!("failed to initialise database: {err}");
                Box::<dyn std::error::Error>::from(err)
            })?;

            if let Some(crash) = diagnostics::take_crash_record(&log_dir) {
                log::warn!(
                    "recovered from previous crash at {} ({}) at {}: {}",
                    crash.timestamp,
                    crash.version,
                    crash.location,
                    crash.message
                );
                let message = format!(
                    "Antara closed unexpectedly last time.\n\nDiagnostic details were saved to:\n{}\n\nThe app has recovered and you can continue normally. If this keeps happening, please include the log file when reporting the issue.",
                    diagnostics::log_file_path(&log_dir).display()
                );
                let _ = rfd::MessageDialog::new()
                    .set_title("Antara recovered from a crash")
                    .set_description(message)
                    .set_level(rfd::MessageLevel::Warning)
                    .show();
            }

            let close_to_tray_conn = conn;
            let minimize_on_start = db::get_settings(&close_to_tray_conn)
                .ok()
                .and_then(|s| s.get("appearance.startMinimized").cloned())
                .and_then(|raw| serde_json::from_str::<bool>(&raw).ok())
                .unwrap_or(false);

            app.manage(AppState {
                db: Mutex::new(close_to_tray_conn),
                data_dir,
            });

            // Build parent window without a root webview so shell + isolated WhatsApp
            // Web child webviews can share the window safely via Window::add_child.
            let main_window = Window::builder(app, "main")
                .title("Antara")
                .inner_size(1100.0, 720.0)
                .min_inner_size(800.0, 560.0)
                .resizable(true)
                .decorations(false)
                .visible(!minimize_on_start)
                .build()?;

            let shell_builder = WebviewBuilder::new("shell", WebviewUrl::App("index.html".into()))
                .devtools(false)
                .auto_resize()
                .on_navigation(|url| {
                    let allowed = is_allowed_shell_url(url);
                    if !allowed {
                        log::warn!(
                            "blocked shell navigation to disallowed URL: {}",
                            diagnostics::sanitized_url(url)
                        );
                    }
                    allowed
                })
                .on_new_window(|url, _features| {
                    log::warn!(
                        "blocked shell new-window request: {}",
                        diagnostics::sanitized_url(&url)
                    );
                    NewWindowResponse::Deny
                });
            #[cfg(target_os = "windows")]
            let shell_builder =
                shell_builder.additional_browser_args(WINDOWS_WEBVIEW_BROWSER_ARGS);
            let shell = main_window.add_child(
                shell_builder,
                LogicalPosition::new(0.0, 0.0),
                LogicalSize::new(1100.0, 720.0),
            )?;

            // Per-account notification tones play from the shell webview. Allow
            // playback without a fresh user gesture so a message arriving while
            // the window is hidden to the tray is still audible.
            #[cfg(target_os = "linux")]
            {
                use webkit2gtk::{SettingsExt, WebViewExt};
                let _ = shell.with_webview(|platform| {
                    let webview = platform.inner();
                    if let Some(settings) = webview.settings() {
                        settings.set_media_playback_requires_user_gesture(false);
                    }
                });
            }
            #[cfg(not(target_os = "linux"))]
            let _ = &shell;

            // System tray menu (TRY-01 / TRY-02)
            let show_item = MenuItem::with_id(app, "tray-show", "Show Antara", true, None::<&str>)?;
            let settings_item =
                MenuItem::with_id(app, "tray-settings", "Settings", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "tray-quit", "Quit Antara", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&show_item, &settings_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("antara-tray")
                .menu(&tray_menu)
                .tooltip("Antara");
            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            tray_builder
                .on_menu_event(|app_handle, event| match event.id.as_ref() {
                    "tray-show" => {
                        if let Some(win) = app_handle.get_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "tray-settings" => {
                        if let Some(win) = app_handle.get_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                        let _ = app_handle.emit_to("shell", "antara://open-settings", ());
                    }
                    "tray-quit" => {
                        perform_clean_shutdown(app_handle);
                        app_handle.exit(0);
                    }
                    _ => {}
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                if is_shutting_down() {
                    return;
                }
                let hide_to_tray = if let Some(state) = window.try_state::<AppState>() {
                    state
                        .db
                        .lock()
                        .ok()
                        .and_then(|conn| db::get_settings(&conn).ok())
                        .and_then(|s| s.get("appearance.closeToTray").cloned())
                        .and_then(|raw| serde_json::from_str::<bool>(&raw).ok())
                        .unwrap_or(true)
                } else {
                    true
                };
                if hide_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    perform_clean_shutdown(window.app_handle());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            list_accounts,
            create_account,
            update_account,
            delete_account,
            get_settings,
            set_setting,
            hide_main_window,
            open_external_url,
            get_storage_usage,
            clear_legacy_data,
            clear_webview_cache,
            get_profile_usage,
            reset_account_profile,
            whatsapp::sync_whatsapp_views,
            whatsapp::reload_whatsapp_account,
            whatsapp::open_whatsapp_chat,
            whatsapp::apply_whatsapp_customization,
        ])
        .build(tauri::generate_context!())
        .expect("error while running Antara")
        .run(|app_handle, event| {
            if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
                perform_clean_shutdown(app_handle);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_navigation_is_limited_to_local_app_origins() {
        for allowed in [
            "tauri://localhost/index.html",
            "http://tauri.localhost/index.html",
            "https://tauri.localhost/index.html",
        ] {
            let url = Url::parse(allowed).unwrap();
            assert!(
                is_allowed_shell_url_with_dev(&url, false),
                "{allowed} should be allowed in production"
            );
        }

        let dev_url = Url::parse("http://localhost:1420/").unwrap();
        assert!(is_allowed_shell_url_with_dev(&dev_url, true));
        assert!(!is_allowed_shell_url_with_dev(&dev_url, false));
        assert!(!is_allowed_shell_url_with_dev(
            &Url::parse("http://localhost:1421/").unwrap(),
            true
        ));

        for blocked in [
            "https://web.whatsapp.com/",
            "https://evil.example.com/",
            "http://tauri.localhost.evil.example/",
            "https://tauri.localhost.evil.example/",
            "tauri://evil.example/",
            "data:text/html,<script>alert(1)</script>",
            "blob:tauri://localhost/abc",
            "javascript:alert(1)",
            "file:///etc/passwd",
        ] {
            let url = Url::parse(blocked).unwrap();
            assert!(
                !is_allowed_shell_url_with_dev(&url, true),
                "{blocked} must never be allowed in the shell webview"
            );
        }
    }

    #[test]
    fn bundled_csp_is_strict_and_blocks_external_scripts() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let csp = config["app"]["security"]["csp"]
            .as_str()
            .expect("production CSP must be configured");
        assert!(csp.contains("default-src 'self'"));
        assert!(csp.contains("script-src 'self'"));
        assert!(csp.contains("object-src 'none'"));
        assert!(csp.contains("frame-src 'none'"));
        assert!(!csp.contains("script-src 'self' 'unsafe-inline'"));
        assert!(!csp.contains("script-src 'self' 'unsafe-eval'"));

        let dev_csp = config["app"]["security"]["devCsp"]
            .as_str()
            .expect("development CSP must be configured");
        assert!(dev_csp.contains("ws://localhost:1420"));
    }
}
