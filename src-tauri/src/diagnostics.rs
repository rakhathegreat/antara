use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::panic::{self, PanicHookInfo};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, Once, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use log::{Level, LevelFilter, Log, Metadata, Record};
use serde::{Deserialize, Serialize};

pub const LOG_DIR_NAME: &str = "logs";
pub const LOG_FILE_NAME: &str = "antara.log";
pub const CRASH_MARKER_FILE_NAME: &str = "last-crash.json";
/// Rotate `antara.log` before it grows past 1 MiB and keep three archives.
pub const LOG_MAX_BYTES: u64 = 1024 * 1024;
pub const LOG_BACKUPS: usize = 3;

static LOG_DIR: OnceLock<PathBuf> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CrashRecord {
    pub timestamp: String,
    pub version: String,
    pub location: String,
    pub message: String,
}

pub fn log_dir(data_dir: &Path) -> PathBuf {
    data_dir.join(LOG_DIR_NAME)
}

pub fn log_file_path(log_dir: &Path) -> PathBuf {
    log_dir.join(LOG_FILE_NAME)
}

fn crash_marker_path(log_dir: &Path) -> PathBuf {
    log_dir.join(CRASH_MARKER_FILE_NAME)
}

fn current_level_filter() -> LevelFilter {
    let raw = std::env::var("ANTARA_LOG")
        .ok()
        .or_else(|| std::env::var("RUST_LOG").ok());
    let Some(raw) = raw else {
        return LevelFilter::Info;
    };
    for directive in raw.split(',') {
        let value = directive.rsplit('=').next().unwrap_or(directive).trim();
        match value.to_ascii_lowercase().as_str() {
            "off" => return LevelFilter::Off,
            "error" => return LevelFilter::Error,
            "warn" => return LevelFilter::Warn,
            "info" => return LevelFilter::Info,
            "debug" => return LevelFilter::Debug,
            "trace" => return LevelFilter::Trace,
            _ => {}
        }
    }
    LevelFilter::Info
}

fn backup_path(path: &Path, index: usize) -> PathBuf {
    let mut name = path
        .file_name()
        .map(|name| name.to_os_string())
        .unwrap_or_default();
    name.push(format!(".{index}"));
    path.with_file_name(name)
}

struct RotatingFile {
    path: PathBuf,
    max_bytes: u64,
    backups: usize,
    file: Option<File>,
    size: u64,
}

impl RotatingFile {
    fn new(path: PathBuf, max_bytes: u64, backups: usize) -> Self {
        let mut sink = Self {
            path,
            max_bytes,
            backups,
            file: None,
            size: 0,
        };
        sink.reopen();
        sink
    }

    fn reopen(&mut self) {
        match OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.path)
        {
            Ok(file) => {
                self.size = file.metadata().map(|meta| meta.len()).unwrap_or(0);
                self.file = Some(file);
            }
            Err(_) => {
                self.file = None;
                self.size = 0;
            }
        }
    }

    fn rotate(&mut self) {
        self.file.take();
        for index in (1..=self.backups).rev() {
            let newer = backup_path(&self.path, index);
            let older = if index == 1 {
                self.path.clone()
            } else {
                backup_path(&self.path, index - 1)
            };
            let _ = fs::remove_file(&newer);
            if older.exists() {
                let _ = fs::rename(&older, &newer);
            }
        }
        self.reopen();
    }

    fn write_line(&mut self, line: &str) {
        let line_len = line.len() as u64 + 1;
        if self.max_bytes > 0
            && self.size > 0
            && self.size.saturating_add(line_len) > self.max_bytes
        {
            self.rotate();
        }
        if self.file.is_none() {
            self.reopen();
        }
        let Some(file) = self.file.as_mut() else {
            return;
        };
        let mut payload = Vec::with_capacity(line.len() + 1);
        payload.extend_from_slice(line.as_bytes());
        payload.push(b'\n');
        if file.write_all(&payload).is_ok() {
            self.size = self.size.saturating_add(line_len);
        } else {
            self.file = None;
        }
    }
}

struct FileLogger {
    sink: Mutex<RotatingFile>,
}

impl Log for FileLogger {
    fn enabled(&self, _metadata: &Metadata<'_>) -> bool {
        true
    }

    fn log(&self, record: &Record<'_>) {
        let line = format_log_line(record);
        if let Ok(mut sink) = self.sink.lock() {
            sink.write_line(&line);
        }
        let stderr = io::stderr();
        let mut handle = stderr.lock();
        let _ = writeln!(handle, "{line}");
    }

    fn flush(&self) {
        if let Ok(mut sink) = self.sink.lock() {
            if let Some(file) = sink.file.as_mut() {
                let _ = file.flush();
            }
        }
    }
}

fn format_log_line(record: &Record<'_>) -> String {
    let level = match record.level() {
        Level::Error => "ERROR",
        Level::Warn => "WARN",
        Level::Info => "INFO",
        Level::Debug => "DEBUG",
        Level::Trace => "TRACE",
    };
    format!(
        "{} {level:<5} {}: {}",
        utc_timestamp(),
        record.target(),
        record.args()
    )
}

fn utc_timestamp() -> String {
    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let total_secs = duration.as_secs();
    let days = (total_secs / 86_400) as i64;
    let seconds_of_day = total_secs % 86_400;
    let (year, month, day) = civil_from_days(days);
    let hour = seconds_of_day / 3600;
    let minute = (seconds_of_day % 3600) / 60;
    let second = seconds_of_day % 60;
    let millis = duration.subsec_millis();
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{millis:03}Z")
}

/// Convert days since the Unix epoch to a UTC civil date (Howard Hinnant's
/// `civil_from_days`, valid for all timestamps we can encounter).
fn civil_from_days(days_since_epoch: i64) -> (i64, u32, u32) {
    let z = days_since_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let month = (if mp < 10 { mp + 3 } else { mp - 9 }) as u32;
    let year = if month <= 2 { y + 1 } else { y };
    (year, month, day)
}

/// Initialise file logging with size-based rotation, install the panic hook and
/// return the logs directory. Calls are safe to ignore on failure: diagnostics
/// must never prevent the app from starting.
pub fn init(data_dir: &Path) -> Result<PathBuf, String> {
    let dir = log_dir(data_dir);
    let _ = LOG_DIR.set(dir.clone());
    install_panic_hook();

    fs::create_dir_all(&dir)
        .map_err(|err| format!("failed to create log directory {}: {err}", dir.display()))?;

    let sink = RotatingFile::new(log_file_path(&dir), LOG_MAX_BYTES, LOG_BACKUPS);
    let logger: &'static FileLogger = Box::leak(Box::new(FileLogger {
        sink: Mutex::new(sink),
    }));
    let filter = current_level_filter();
    if log::set_logger(logger).is_ok() {
        log::set_max_level(filter);
    }
    Ok(dir)
}

pub fn install_panic_hook() {
    static HOOK: Once = Once::new();
    HOOK.call_once(|| {
        let default_hook = panic::take_hook();
        panic::set_hook(Box::new(move |info| {
            if let Some(dir) = LOG_DIR.get() {
                record_panic(dir, info);
            }
            default_hook(info);
        }));
    });
}

fn record_panic(log_dir: &Path, info: &PanicHookInfo<'_>) {
    let location = info
        .location()
        .map(|location| {
            format!(
                "{}:{}:{}",
                location.file(),
                location.line(),
                location.column()
            )
        })
        .unwrap_or_else(|| "unknown".into());
    let message = if let Some(message) = info.payload().downcast_ref::<&str>() {
        (*message).to_string()
    } else if let Some(message) = info.payload().downcast_ref::<String>() {
        message.clone()
    } else {
        "non-string panic payload".into()
    };
    record_panic_details(log_dir, &location, &message);
}

fn record_panic_details(log_dir: &Path, location: &str, message: &str) {
    let record = CrashRecord {
        timestamp: utc_timestamp(),
        version: env!("CARGO_PKG_VERSION").into(),
        location: location.to_string(),
        message: message.to_string(),
    };
    let line = format!(
        "{} ERROR antara::panic: panic at {location}: {message}",
        record.timestamp
    );
    append_raw_line(log_dir, &line);
    write_crash_marker(log_dir, &record);
}

fn append_raw_line(log_dir: &Path, line: &str) {
    let _ = fs::create_dir_all(log_dir);
    let path = log_file_path(log_dir);
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(line.as_bytes());
        let _ = file.write_all(b"\n");
    }
}

fn write_crash_marker(log_dir: &Path, record: &CrashRecord) {
    let _ = fs::create_dir_all(log_dir);
    let Ok(json) = serde_json::to_vec(record) else {
        return;
    };
    let temp = log_dir.join("last-crash.json.tmp");
    let marker = crash_marker_path(log_dir);
    if fs::write(&temp, json).is_ok() {
        let _ = fs::rename(&temp, &marker);
    }
}

/// Read and clear the crash marker written by the panic hook so the recovery
/// dialog is shown once on the next launch.
pub fn take_crash_record(log_dir: &Path) -> Option<CrashRecord> {
    let marker = crash_marker_path(log_dir);
    let raw = fs::read_to_string(&marker).ok()?;
    let _ = fs::remove_file(&marker);
    serde_json::from_str(&raw).ok()
}

/// Strip query and fragment before writing a URL to logs. WhatsApp deep links
/// carry prefilled message text and phone numbers in the query string.
pub fn sanitized_url(url: &tauri::Url) -> String {
    let mut clean = url.clone();
    clean.set_query(None);
    clean.set_fragment(None);
    clean.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_dir(label: &str) -> PathBuf {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "antara-diag-{label}-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn rotates_log_files_by_size_and_keeps_newest_in_base() {
        let dir = temp_dir("rotate");
        let path = dir.join(LOG_FILE_NAME);
        let mut sink = RotatingFile::new(path.clone(), 80, 2);
        for index in 0..20 {
            sink.write_line(&format!(
                "line-{index:02}-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            ));
        }

        assert!(path.exists());
        assert!(backup_path(&path, 1).exists());
        assert!(backup_path(&path, 2).exists());
        assert!(!backup_path(&path, 3).exists());
        assert!(fs::metadata(&path).unwrap().len() <= 80);
        let newest = fs::read_to_string(&path).unwrap();
        assert!(newest.contains("line-19"));
        assert!(!newest.contains("line-00"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn crash_marker_is_written_logged_and_consumed_once() {
        let dir = temp_dir("crash");
        record_panic_details(&dir, "src-tauri/src/lib.rs:10:5", "boom");

        let log = fs::read_to_string(log_file_path(&dir)).unwrap();
        assert!(log.contains("panic at src-tauri/src/lib.rs:10:5: boom"));
        assert!(crash_marker_path(&dir).exists());

        let record = take_crash_record(&dir).unwrap();
        assert_eq!(record.location, "src-tauri/src/lib.rs:10:5");
        assert_eq!(record.message, "boom");
        assert!(!crash_marker_path(&dir).exists());
        assert!(take_crash_record(&dir).is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sanitizes_urls_before_logging() {
        let url = tauri::Url::parse(
            "https://web.whatsapp.com/send?phone=62812&text=secret-message#fragment",
        )
        .unwrap();
        let sanitized = sanitized_url(&url);
        assert_eq!(sanitized, "https://web.whatsapp.com/send");
        assert!(!sanitized.contains("secret-message"));
        assert!(!sanitized.contains("62812"));
    }
}
