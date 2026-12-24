use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

/// Legacy application identifier used before the product was renamed to
/// Antara. Its data directory is never read by this build and can be removed to
/// reclaim disk space.
const LEGACY_IDENTIFIER: &str = "com.ditto.app";

/// Per-profile WebKit directories that only hold re-downloadable asset caches.
/// Removing them never touches the WhatsApp session (cookies, localStorage and
/// IndexedDB live elsewhere), so a page reload rebuilds them.
const CACHE_DIR_NAMES: [&str; 2] = ["WebKitCache", "CacheStorage"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileUsage {
    pub id: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageUsage {
    pub data_dir: String,
    pub total_bytes: u64,
    pub cache_bytes: u64,
    pub log_bytes: u64,
    /// Size of the leftover data directory from the pre-rename build, or 0.
    pub legacy_bytes: u64,
    pub profiles: Vec<ProfileUsage>,
}

/// Sum the on-disk size of every regular file under `path`. Missing paths and
/// unreadable entries count as zero so a partial directory never fails the call.
pub fn dir_size(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_dir() {
            total = total.saturating_add(dir_size(&entry.path()));
        } else {
            total = total.saturating_add(meta.len());
        }
    }
    total
}

fn profiles_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("profiles")
}

/// Locate the leftover `<data root>/com.ditto.app` directory next to the active
/// app data directory. Returns it only if it exists and is not the current dir.
pub fn legacy_data_dir(data_dir: &Path) -> Option<PathBuf> {
    let parent = data_dir.parent()?;
    let legacy = parent.join(LEGACY_IDENTIFIER);
    if legacy.is_dir() && legacy != data_dir {
        Some(legacy)
    } else {
        None
    }
}

fn cache_bytes(data_dir: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(profiles_dir(data_dir)) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        for name in CACHE_DIR_NAMES {
            total = total.saturating_add(dir_size(&entry.path().join(name)));
        }
    }
    total
}

pub fn usage(data_dir: &Path) -> StorageUsage {
    let mut profiles = Vec::new();
    if let Ok(entries) = fs::read_dir(profiles_dir(data_dir)) {
        for entry in entries.flatten() {
            if !entry.path().is_dir() {
                continue;
            }
            let id = entry.file_name().to_string_lossy().into_owned();
            profiles.push(ProfileUsage {
                id,
                bytes: dir_size(&entry.path()),
            });
        }
    }
    profiles.sort_by_key(|profile| std::cmp::Reverse(profile.bytes));

    StorageUsage {
        data_dir: data_dir.display().to_string(),
        total_bytes: dir_size(data_dir),
        cache_bytes: cache_bytes(data_dir),
        log_bytes: dir_size(&data_dir.join("logs")),
        legacy_bytes: legacy_data_dir(data_dir)
            .map(|dir| dir_size(&dir))
            .unwrap_or(0),
        profiles,
    }
}

/// Remove the leftover pre-rename data directory. Returns bytes reclaimed.
pub fn clear_legacy(data_dir: &Path) -> Result<u64, String> {
    let Some(legacy) = legacy_data_dir(data_dir) else {
        return Ok(0);
    };
    let freed = dir_size(&legacy);
    fs::remove_dir_all(&legacy)
        .map_err(|err| format!("failed to remove {}: {err}", legacy.display()))?;
    Ok(freed)
}

/// Remove the per-profile WebKit asset caches. Returns bytes reclaimed. Callers
/// should reload the affected webviews so they rebuild the cache cleanly.
pub fn clear_webview_cache(data_dir: &Path) -> Result<u64, String> {
    let Ok(entries) = fs::read_dir(profiles_dir(data_dir)) else {
        return Ok(0);
    };
    let mut freed = 0u64;
    for entry in entries.flatten() {
        for name in CACHE_DIR_NAMES {
            let dir = entry.path().join(name);
            if !dir.exists() {
                continue;
            }
            freed = freed.saturating_add(dir_size(&dir));
            if let Err(err) = fs::remove_dir_all(&dir) {
                return Err(format!("failed to clear {}: {err}", dir.display()));
            }
        }
    }
    Ok(freed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_dir(label: &str) -> PathBuf {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "antara-storage-{label}-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sums_nested_directory_sizes() {
        let root = temp_dir("size");
        fs::create_dir_all(root.join("a/b")).unwrap();
        fs::write(root.join("a/one.bin"), b"12345").unwrap();
        fs::write(root.join("a/b/two.bin"), b"123").unwrap();
        assert_eq!(dir_size(&root), 8);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn finds_and_clears_legacy_directory_only_next_to_data_dir() {
        let root = temp_dir("legacy");
        let data_dir = root.join("com.antara.app");
        fs::create_dir_all(&data_dir).unwrap();
        fs::create_dir_all(root.join(LEGACY_IDENTIFIER)).unwrap();
        fs::write(root.join(LEGACY_IDENTIFIER).join("x"), b"1234").unwrap();

        let legacy = legacy_data_dir(&data_dir).expect("legacy dir detected");
        assert_eq!(dir_size(&legacy), 4);
        assert_eq!(clear_legacy(&data_dir).unwrap(), 4);
        assert!(!root.join(LEGACY_IDENTIFIER).exists());
        // Second call is a no-op.
        assert_eq!(clear_legacy(&data_dir).unwrap(), 0);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn clears_only_cache_dirs_and_preserves_session_storage() {
        let root = temp_dir("cache");
        let data_dir = root.join("com.antara.app");
        let profile = data_dir.join("profiles/1");
        fs::create_dir_all(profile.join("WebKitCache")).unwrap();
        fs::create_dir_all(profile.join("CacheStorage")).unwrap();
        fs::create_dir_all(profile.join("indexeddb")).unwrap();
        fs::write(profile.join("WebKitCache/asset"), b"12345").unwrap();
        fs::write(profile.join("CacheStorage/sw"), b"123").unwrap();
        fs::write(profile.join("indexeddb/messages"), b"keep-me").unwrap();

        let before = usage(&data_dir);
        assert_eq!(before.cache_bytes, 8);
        assert_eq!(clear_webview_cache(&data_dir).unwrap(), 8);

        assert!(!profile.join("WebKitCache").exists());
        assert!(!profile.join("CacheStorage").exists());
        // Session data must survive a cache clear.
        assert!(profile.join("indexeddb/messages").exists());
        let _ = fs::remove_dir_all(&root);
    }
}
