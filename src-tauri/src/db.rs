use std::collections::HashMap;
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Debug, thiserror::Error)]
pub enum DbError {
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("sqlite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("{0}")]
    InvalidInput(String),
    #[error("{0}")]
    NotFound(String),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub name: String,
    pub icon: Option<String>,
    pub icon_kind: String,
    pub enabled: bool,
    pub dnd: bool,
    pub user_agent: Option<String>,
    pub notification_sound: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

pub const NOTIFICATION_SOUNDS: [&str; 3] = ["chime", "ping", "drop"];

const ACCOUNT_COLUMNS: &str = "id, name, icon, icon_kind, enabled, dnd, user_agent, notification_sound, sort_order, created_at, updated_at";

fn account_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Account> {
    Ok(Account {
        id: row.get(0)?,
        name: row.get(1)?,
        icon: row.get(2)?,
        icon_kind: row.get(3)?,
        enabled: row.get(4)?,
        dnd: row.get(5)?,
        user_agent: row.get(6)?,
        notification_sound: row.get(7)?,
        sort_order: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

fn validate_name(name: &str) -> Result<&str, DbError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(DbError::InvalidInput(
            "Account name can't be empty".into(),
        ));
    }
    if trimmed.chars().count() > 80 {
        return Err(DbError::InvalidInput(
            "Account name can be at most 80 characters".into(),
        ));
    }
    Ok(trimmed)
}

fn validate_notification_sound(sound: Option<&str>) -> Result<Option<&str>, DbError> {
    match sound.map(str::trim).filter(|value| !value.is_empty()) {
        None => Ok(None),
        Some(value) if NOTIFICATION_SOUNDS.contains(&value) => Ok(Some(value)),
        Some(value) => Err(DbError::InvalidInput(format!(
            "Unknown notification sound: {value}"
        ))),
    }
}

fn column_exists(conn: &Connection, table: &str, column: &str) -> Result<bool, DbError> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let name: String = row.get(1)?;
        if name == column {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Creates the schema for a fresh database or upgrades an existing one.
///
/// Versioning uses SQLite's `PRAGMA user_version`. Future migrations are
/// appended as incremental steps keyed on the current version.
pub fn init_schema(conn: &Connection) -> Result<(), DbError> {
    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS accounts (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            icon        TEXT,
            icon_kind   TEXT NOT NULL DEFAULT 'svg',
            enabled     INTEGER NOT NULL DEFAULT 1,
            dnd         INTEGER NOT NULL DEFAULT 0,
            user_agent  TEXT,
            sort_order  INTEGER NOT NULL DEFAULT 0,
            created_at  TEXT NOT NULL,
            updated_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        ",
    )?;

    let current = schema_version(conn)?;
    if current < 2 && !column_exists(conn, "accounts", "notification_sound")? {
        // v1 -> v2: per-account notification sound override (NULL = WhatsApp default).
        conn.execute(
            "ALTER TABLE accounts ADD COLUMN notification_sound TEXT",
            [],
        )?;
    }
    if current < super::SCHEMA_VERSION {
        conn.pragma_update(None, "user_version", super::SCHEMA_VERSION)?;
    }

    Ok(())
}

pub fn schema_version(conn: &Connection) -> Result<i64, rusqlite::Error> {
    conn.query_row("PRAGMA user_version", [], |row| row.get(0))
}

pub fn open(path: &Path) -> Result<Connection, DbError> {
    let conn = Connection::open(path)?;
    init_schema(&conn)?;
    Ok(conn)
}

/// Flush pending WAL frames into the main database file before shutdown.
pub fn flush(conn: &Connection) -> Result<(), DbError> {
    conn.execute_batch("PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);")?;
    Ok(())
}

pub fn list_accounts(conn: &Connection) -> Result<Vec<Account>, DbError> {
    let sql = format!(
        "SELECT {ACCOUNT_COLUMNS} FROM accounts ORDER BY sort_order ASC, CAST(id AS INTEGER) ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], account_from_row)?;
    let mut accounts = Vec::new();
    for row in rows {
        accounts.push(row?);
    }
    Ok(accounts)
}

pub fn get_account(conn: &Connection, id: &str) -> Result<Option<Account>, DbError> {
    let sql = format!("SELECT {ACCOUNT_COLUMNS} FROM accounts WHERE id = ?1");
    Ok(conn
        .query_row(&sql, params![id], account_from_row)
        .optional()?)
}

pub fn create_account(
    conn: &Connection,
    name: &str,
    icon: Option<&str>,
    icon_kind: &str,
    user_agent: Option<&str>,
) -> Result<Account, DbError> {
    let name = validate_name(name)?;
    let icon_kind = if icon_kind.trim().is_empty() {
        "preset"
    } else {
        icon_kind.trim()
    };

    let tx = conn.unchecked_transaction()?;
    let next_id: i64 = tx.query_row(
        "SELECT COALESCE(MAX(CAST(id AS INTEGER)), 0) + 1 FROM accounts",
        [],
        |row| row.get(0),
    )?;
    let sort_order: i64 = tx.query_row(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM accounts",
        [],
        |row| row.get(0),
    )?;
    let id = next_id.to_string();

    tx.execute(
        "INSERT INTO accounts
            (id, name, icon, icon_kind, enabled, dnd, user_agent, sort_order, created_at, updated_at)
         VALUES
            (?1, ?2, ?3, ?4, 1, 0, ?5, ?6, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
        params![id, name, icon, icon_kind, user_agent, sort_order],
    )?;

    let account = get_account(&tx, &id)?
        .ok_or_else(|| DbError::NotFound("Created account was not found".into()))?;
    tx.commit()?;
    Ok(account)
}

#[allow(clippy::too_many_arguments)]
pub fn update_account(
    conn: &Connection,
    id: &str,
    name: &str,
    icon: Option<&str>,
    icon_kind: &str,
    enabled: bool,
    dnd: bool,
    user_agent: Option<&str>,
    notification_sound: Option<&str>,
) -> Result<Account, DbError> {
    let name = validate_name(name)?;
    let icon_kind = if icon_kind.trim().is_empty() {
        "preset"
    } else {
        icon_kind.trim()
    };
    let notification_sound = validate_notification_sound(notification_sound)?;

    let changed = conn.execute(
        "UPDATE accounts SET
            name = ?2,
            icon = ?3,
            icon_kind = ?4,
            enabled = ?5,
            dnd = ?6,
            user_agent = ?7,
            notification_sound = ?8,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?1",
        params![
            id,
            name,
            icon,
            icon_kind,
            enabled,
            dnd,
            user_agent,
            notification_sound
        ],
    )?;

    if changed == 0 {
        return Err(DbError::NotFound(format!("Account {id} not found")));
    }

    get_account(conn, id)?
        .ok_or_else(|| DbError::NotFound(format!("Account {id} not found")))
}

pub fn delete_account(conn: &Connection, id: &str) -> Result<(), DbError> {
    let changed = conn.execute("DELETE FROM accounts WHERE id = ?1", params![id])?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("Account {id} not found")));
    }
    Ok(())
}

pub fn get_settings(conn: &Connection) -> Result<HashMap<String, String>, DbError> {
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let mut settings = HashMap::new();
    for row in rows {
        let (key, value) = row?;
        settings.insert(key, value);
    }
    Ok(settings)
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<(), DbError> {
    let key = key.trim();
    if key.is_empty() {
        return Err(DbError::InvalidInput("Kunci setelan kosong".into()));
    }
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        init_schema(&conn).unwrap();
        conn
    }

    #[test]
    fn fresh_database_has_expected_tables_and_version() {
        let conn = memory_db();

        assert_eq!(
            schema_version(&conn).unwrap(),
            super::super::SCHEMA_VERSION
        );

        let mut stmt = conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
            .unwrap();
        let tables: Vec<String> = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .unwrap()
            .map(|r| r.unwrap())
            .filter(|name| !name.starts_with("sqlite_"))
            .collect();

        assert_eq!(tables, vec!["accounts", "settings"]);
    }

    #[test]
    fn init_schema_is_idempotent() {
        let conn = memory_db();
        init_schema(&conn).unwrap();
        assert_eq!(
            schema_version(&conn).unwrap(),
            super::super::SCHEMA_VERSION
        );
    }

    #[test]
    fn account_crud_roundtrip() {
        let conn = memory_db();

        let first = create_account(&conn, "Pribadi", Some("sprout"), "preset", None).unwrap();
        let second = create_account(&conn, "Kantor", Some("briefcase"), "preset", Some("UA/1")).unwrap();
        assert_eq!(first.id, "1");
        assert_eq!(second.id, "2");
        assert!(first.enabled);
        assert!(!first.dnd);
        assert_eq!(second.sort_order, 2);

        let updated = update_account(
            &conn,
            &first.id,
            "Pribadi Baru",
            Some("leaf"),
            "preset",
            false,
            true,
            Some("Custom/1.0"),
            Some("chime"),
        )
        .unwrap();
        assert_eq!(updated.name, "Pribadi Baru");
        assert_eq!(updated.icon.as_deref(), Some("leaf"));
        assert!(!updated.enabled);
        assert!(updated.dnd);
        assert_eq!(updated.user_agent.as_deref(), Some("Custom/1.0"));
        assert_eq!(updated.notification_sound.as_deref(), Some("chime"));

        let listed = list_accounts(&conn).unwrap();
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].name, "Pribadi Baru");

        delete_account(&conn, &first.id).unwrap();
        assert_eq!(list_accounts(&conn).unwrap().len(), 1);
        assert!(matches!(
            delete_account(&conn, &first.id),
            Err(DbError::NotFound(_))
        ));
    }

    #[test]
    fn rejects_blank_account_name() {
        let conn = memory_db();
        assert!(matches!(
            create_account(&conn, "   ", None, "preset", None),
            Err(DbError::InvalidInput(_))
        ));
    }

    #[test]
    fn updates_missing_account_returns_not_found() {
        let conn = memory_db();
        assert!(matches!(
            update_account(
                &conn,
                "99",
                "Hantu",
                None,
                "preset",
                true,
                false,
                None,
                None
            ),
            Err(DbError::NotFound(_))
        ));
    }

    #[test]
    fn rejects_unknown_notification_sound() {
        let conn = memory_db();
        let account = create_account(&conn, "Pribadi", Some("sprout"), "preset", None).unwrap();
        assert!(account.notification_sound.is_none());
        assert!(matches!(
            update_account(
                &conn,
                &account.id,
                "Pribadi",
                None,
                "preset",
                true,
                false,
                None,
                Some("airhorn")
            ),
            Err(DbError::InvalidInput(_))
        ));
    }

    #[test]
    fn migrates_v1_database_preserving_accounts() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "
            CREATE TABLE accounts (
                id          TEXT PRIMARY KEY,
                name        TEXT NOT NULL,
                icon        TEXT,
                icon_kind   TEXT NOT NULL DEFAULT 'svg',
                enabled     INTEGER NOT NULL DEFAULT 1,
                dnd         INTEGER NOT NULL DEFAULT 0,
                user_agent  TEXT,
                sort_order  INTEGER NOT NULL DEFAULT 0,
                created_at  TEXT NOT NULL,
                updated_at  TEXT NOT NULL
            );
            CREATE TABLE settings (
                key   TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            INSERT INTO accounts (id, name, icon_kind, sort_order, created_at, updated_at)
                VALUES ('1', 'Lama', 'preset', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
            PRAGMA user_version = 1;
            ",
        )
        .unwrap();

        init_schema(&conn).unwrap();

        assert_eq!(schema_version(&conn).unwrap(), super::super::SCHEMA_VERSION);
        let account = get_account(&conn, "1").unwrap().unwrap();
        assert_eq!(account.name, "Lama");
        assert!(account.notification_sound.is_none());
    }

    #[test]
    fn settings_are_upserted_and_listed() {
        let conn = memory_db();
        assert!(get_settings(&conn).unwrap().is_empty());

        set_setting(&conn, "notifications.enabled", "true").unwrap();
        set_setting(&conn, "appearance.zoom", "100").unwrap();
        set_setting(&conn, "appearance.zoom", "110").unwrap();

        let settings = get_settings(&conn).unwrap();
        assert_eq!(settings.len(), 2);
        assert_eq!(settings.get("appearance.zoom").unwrap(), "110");
        assert_eq!(settings.get("notifications.enabled").unwrap(), "true");
        assert!(matches!(
            set_setting(&conn, "  ", "1"),
            Err(DbError::InvalidInput(_))
        ));
    }

    #[test]
    fn flush_checkpoints_wal_to_disk() {
        let dir = std::env::temp_dir().join(format!("antara-db-flush-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("accounts.db");
        let conn = open(&path).unwrap();
        set_setting(&conn, "appearance.theme", "\"dark\"").unwrap();
        flush(&conn).unwrap();

        let wal = dir.join("accounts.db-wal");
        assert!(!wal.exists() || std::fs::metadata(&wal).unwrap().len() == 0);
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
