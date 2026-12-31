use rusqlite::{params, Connection};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub struct DbState {
    pub conn: Mutex<Connection>,
    pub db_path: PathBuf,
    pub session_date: String,
}

pub fn hash_password(raw: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn init_db(db_path: &Path) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create db dir: {e}"))?;
    }
    let conn = Connection::open(db_path).map_err(|e| format!("Failed to open sqlite: {e}"))?;

    // Crash/power-off durability: WAL + synchronous=FULL
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = FULL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;",
    )
    .map_err(|e| format!("Failed to set pragmas: {e}"))?;

    conn.execute_batch(SCHEMA_SQL)
        .map_err(|e| format!("Failed to create schema: {e}"))?;

    // Safe additive migrations for existing DBs
    let _ = conn.execute("ALTER TABLE subscriptions ADD COLUMN status TEXT NOT NULL DEFAULT 'active'", []);
    let _ = conn.execute("ALTER TABLE transactions ADD COLUMN card_to_card_account TEXT NOT NULL DEFAULT ''", []);
    let _ = conn.execute("ALTER TABLE checkins ADD COLUMN temp_finger_slot INTEGER", []);
    let _ = conn.execute("ALTER TABLE sans ADD COLUMN thu_start_time TEXT NOT NULL DEFAULT ''", []);
    let _ = conn.execute("ALTER TABLE sans ADD COLUMN thu_end_time TEXT NOT NULL DEFAULT ''", []);
    let _ = conn.execute("ALTER TABLE members ADD COLUMN is_dev INTEGER NOT NULL DEFAULT 0", []);
    let _ = conn.execute("ALTER TABLE members ADD COLUMN father_name TEXT DEFAULT ''", []);

    seed_defaults(&conn)?;
    reconcile_lockers(&conn);
    Ok(conn)
}

fn reconcile_lockers(conn: &Connection) {
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    // Close any stale 'inside' checkins from previous days
    let _ = conn.execute(
        "UPDATE checkins SET status = 'exited', exit_time = COALESCE(exit_time, '23:59:59') WHERE status = 'inside' AND checkin_date < ?1",
        params![today],
    );
    // Free any 'occupied' locker that has no active 'inside' checkin today
    let _ = conn.execute(
        "UPDATE lockers SET status = 'free', current_member_id = NULL, current_guest_name = ''
         WHERE status = 'occupied'
           AND number NOT IN (
             SELECT locker_number FROM checkins
             WHERE status = 'inside' AND checkin_date >= ?1 AND locker_number IS NOT NULL
           )",
        params![today],
    );
    // Ensure any locker held by an active 'inside' checkin today is marked 'occupied'
    let _ = conn.execute(
        "UPDATE lockers SET status = 'occupied'
         WHERE status = 'free'
           AND number IN (
             SELECT locker_number FROM checkins
             WHERE status = 'inside' AND checkin_date >= ?1 AND locker_number IS NOT NULL
           )",
        params![today],
    );
}

fn seed_defaults(conn: &Connection) -> Result<(), String> {
    let locker_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM lockers", [], |r| r.get(0))
        .unwrap_or(0);
    if locker_count == 0 {
        for n in 1..=42 {
            let _ = conn.execute(
                "INSERT OR IGNORE INTO lockers (number, status) VALUES (?1, 'free')",
                params![n],
            );
        }
    }

    let device_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM devices", [], |r| r.get(0))
        .unwrap_or(0);
    if device_count == 0 {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO devices (id, title, ip, port, role, is_enabled) VALUES (9, 'سنسور ورودی و ثبت‌نام', '192.168.1.60', 1500, 'entrance', 1)",
            [],
        );
        let _ = conn.execute(
            "INSERT OR IGNORE INTO devices (id, title, ip, port, role, is_enabled) VALUES (4, 'سنسور کمدها', '192.168.1.70', 1500, 'locker', 1)",
            [],
        );
    }

    let sans_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM sans", [], |r| r.get(0))
        .unwrap_or(0);
    if sans_count == 0 {
        let _ = conn.execute(
            "INSERT INTO sans (title, start_time, end_time, allowed_gender, cross_entry_mode) VALUES ('بانوان صبح', '07:00', '13:30', 'female', 'same_only')",
            [],
        );
        let _ = conn.execute(
            "INSERT INTO sans (title, start_time, end_time, allowed_gender, cross_entry_mode) VALUES ('آقایان عصر', '14:00', '23:00', 'male', 'same_only')",
            [],
        );
        let _ = conn.execute(
            "INSERT INTO sans (title, start_time, end_time, allowed_gender, cross_entry_mode) VALUES ('آزاد (VIP)', '06:00', '23:30', 'both', 'all')",
            [],
        );
    }

    let plan_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM plans", [], |r| r.get(0))
        .unwrap_or(0);
    if plan_count == 0 {
        if let Ok(first_sans) = conn.query_row("SELECT id FROM sans ORDER BY id LIMIT 1", [], |r| r.get::<_, i64>(0)) {
            let _ = conn.execute(
                "INSERT INTO plans (title, sans_id, session_count, duration_days, price) VALUES ('۱۲ جلسه ماهانه', ?1, 12, 30, 800000)",
                params![first_sans],
            );
            let _ = conn.execute(
                "INSERT INTO plans (title, sans_id, session_count, duration_days, price) VALUES ('۲۶ جلسه هر روز', ?1, 26, 30, 1200000)",
                params![first_sans],
            );
        }
    }

    let default_pin_hash = hash_password("1234");
    let defaults = [
        (
            "prices",
            r#"{"drop_in_price":120000,"card_price":80000,"program_price":250000}"#.to_string(),
        ),
        (
            "behavior",
            r#"{"show_profile_on_scan":false,"locker_algorithm":"circular","total_lockers":42,"tcp_port":12345}"#.to_string(),
        ),
        (
            "form_fields",
            r#"{"father_name":"optional","national_code":"optional","mobile":"required","home_phone":"optional","birth_date":"hidden","photo":"optional","notes":"optional"}"#.to_string(),
        ),
        (
            "security",
            format!(
                r#"{{"lock_mali":true,"lock_notebook":true,"lock_settings":true,"lock_drop_in":false,"lock_desk_sans_filter":false,"password_hash":"{}"}}"#,
                default_pin_hash
            ),
        ),
        (
            "gym",
            r#"{"gym_name":"باشگاه XRO"}"#.to_string(),
        ),
        (
            "backup",
            r#"{"folder":"","max_backups":5,"auto_backup_on_close":true}"#.to_string(),
        ),
        (
            "sync",
            r#"{"enabled":false,"server_url":"","api_key":"","interval_minutes":5,"last_sync_at":""}"#.to_string(),
        ),
    ];

    for (k, v) in defaults {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
            params![k, v],
        );
    }

    let buffet_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM buffet_items", [], |r| r.get(0))
        .unwrap_or(0);
    if buffet_count == 0 {
        for (name, price) in [
            ("قهوه", 60_000i64),
            ("آب کوچک", 15_000i64),
            ("آب بزرگ", 25_000i64),
        ] {
            let _ = conn.execute(
                "INSERT INTO buffet_items (name, price, is_active) VALUES (?1, ?2, 1)",
                params![name, price],
            );
        }
    }
    Ok(())
}

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  virtual_card_id INTEGER UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  national_code TEXT DEFAULT '',
  mobile TEXT DEFAULT '',
  home_phone TEXT DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'male',
  birth_date TEXT DEFAULT '',
  photo_base64 TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_members_name ON members(first_name, last_name);
CREATE INDEX IF NOT EXISTS idx_members_mobile ON members(mobile);

CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_number INTEGER NOT NULL UNIQUE,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_cards_member ON cards(member_id);

CREATE TABLE IF NOT EXISTS fingerprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  slot_id INTEGER NOT NULL,
  card_ref INTEGER NOT NULL,
  template BLOB NOT NULL,
  finger_index INTEGER NOT NULL DEFAULT 1,
  synced_entrance INTEGER NOT NULL DEFAULT 0,
  synced_locker INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_fp_member ON fingerprints(member_id);
CREATE INDEX IF NOT EXISTS idx_fp_slot ON fingerprints(slot_id);

CREATE TABLE IF NOT EXISTS sans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  title TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '06:00',
  end_time TEXT NOT NULL DEFAULT '23:00',
  allowed_gender TEXT NOT NULL DEFAULT 'both',
  cross_entry_mode TEXT NOT NULL DEFAULT 'same_only',
  allowed_other_sans_ids TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  title TEXT NOT NULL,
  sans_id INTEGER NOT NULL REFERENCES sans(id),
  session_count INTEGER NOT NULL DEFAULT 12,
  duration_days INTEGER NOT NULL DEFAULT 30,
  price INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  sans_id INTEGER NOT NULL REFERENCES sans(id),
  plan_id INTEGER REFERENCES plans(id),
  plan_title TEXT NOT NULL DEFAULT '',
  sub_type TEXT NOT NULL DEFAULT 'new',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  total_sessions INTEGER NOT NULL DEFAULT 0,
  remaining_sessions INTEGER NOT NULL DEFAULT 0,
  plan_price INTEGER NOT NULL DEFAULT 0,
  card_fee INTEGER NOT NULL DEFAULT 0,
  program_fee INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  total_price INTEGER NOT NULL DEFAULT 0,
  paid_total INTEGER NOT NULL DEFAULT 0,
  debt_amount INTEGER NOT NULL DEFAULT 0,
  has_program INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_subs_member ON subscriptions(member_id);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  member_name TEXT NOT NULL DEFAULT '',
  subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
  tx_type TEXT NOT NULL,
  tx_date TEXT NOT NULL,
  tx_time TEXT NOT NULL,
  sans_title TEXT DEFAULT '',
  plan_title TEXT DEFAULT '',
  plan_price INTEGER NOT NULL DEFAULT 0,
  card_fee INTEGER NOT NULL DEFAULT 0,
  program_fee INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  total_amount INTEGER NOT NULL DEFAULT 0,
  paid_pos INTEGER NOT NULL DEFAULT 0,
  paid_cash INTEGER NOT NULL DEFAULT 0,
  paid_card_to_card INTEGER NOT NULL DEFAULT 0,
  paid_total INTEGER NOT NULL DEFAULT 0,
  debt_created INTEGER NOT NULL DEFAULT 0,
  settled_debt_origin_date TEXT DEFAULT '',
  note TEXT DEFAULT '',
  operator_name TEXT DEFAULT 'اپراتور',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(tx_date);

CREATE TABLE IF NOT EXISTS lockers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number INTEGER NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'free',
  current_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  current_guest_name TEXT DEFAULT '',
  assigned_at TEXT,
  last_released_at TEXT,
  note TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS checkins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  guest_name TEXT DEFAULT '',
  subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
  sans_id INTEGER REFERENCES sans(id) ON DELETE SET NULL,
  locker_number INTEGER,
  device_id INTEGER,
  auth_type TEXT NOT NULL DEFAULT 'card',
  card_number INTEGER,
  checkin_date TEXT NOT NULL,
  enter_time TEXT NOT NULL,
  exit_time TEXT,
  sessions_left_after INTEGER,
  status TEXT NOT NULL DEFAULT 'inside'
);
CREATE INDEX IF NOT EXISTS idx_checkins_date ON checkins(checkin_date);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_date TEXT NOT NULL,
  log_time TEXT NOT NULL,
  action_type TEXT NOT NULL,
  member_id INTEGER,
  member_name TEXT DEFAULT '',
  description TEXT NOT NULL,
  operator_name TEXT DEFAULT 'اپراتور',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_logs(log_date);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  ip TEXT NOT NULL,
  port INTEGER NOT NULL DEFAULT 1500,
  role TEXT NOT NULL DEFAULT 'entrance',
  is_enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bank_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS buffet_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS buffet_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER,
  member_name TEXT NOT NULL DEFAULT '',
  checkin_id INTEGER,
  items_json TEXT NOT NULL DEFAULT '[]',
  items_summary TEXT NOT NULL DEFAULT '',
  total_amount INTEGER NOT NULL DEFAULT 0,
  paid_pos INTEGER NOT NULL DEFAULT 0,
  paid_cash INTEGER NOT NULL DEFAULT 0,
  paid_card_to_card INTEGER NOT NULL DEFAULT 0,
  card_to_card_account TEXT NOT NULL DEFAULT '',
  paid_total INTEGER NOT NULL DEFAULT 0,
  debt_amount INTEGER NOT NULL DEFAULT 0,
  order_date TEXT NOT NULL,
  order_time TEXT NOT NULL,
  is_settled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS idx_buffet_member ON buffet_orders(member_id);
"#;
