# `xro-gym` — Recommended Tech Stack, UX & Database Schema

## 1. Recommended Tech Stack

| Layer | Recommended Choice | Why |
| :--- | :--- | :--- |
| **Desktop Shell** | **Tauri v2** | Uses Windows native Edge WebView2 (Chromium) -> **100% identical modern UI to Electron**, but uses ~50 MB RAM instead of ~400 MB, ~10 MB installer, instant startup on the old gym PC. |
| **Frontend UI** | **React 19 + TypeScript + Tailwind CSS v4** | Fast, crisp Persian RTL UI (`Vazirmatn` font), dark/light theme, zero-clutter reception workflow. |
| **Backend & Sensor Engine** | **Rust (built into Tauri)** *(Alt: Node.js/TS sidecar)* | Single native executable, handles TCP server on `192.168.1.100:12345` for both sensors simultaneously with async Tokio (< 5ms response time even with 20 rapid check-ins). |
| **Database** | **SQLite (WAL mode)** | Embedded single file (`xro-gym.db`), **zero external services** (unlike MongoDB/SQL Server), < 1ms lookups for 4,500–100,000+ members, full ACID transactions (prevents double locker assignment), 1-file auto-backup. |
| **Windows Startup** | **`tauri-plugin-autostart`** | Launches automatically when Windows boots, starts TCP sensor server immediately, zero staff setup needed. |

### Why SQLite (WAL) over MongoDB for this Gym PC?
1. **Zero-ops reliability:** MongoDB runs as a separate Windows service (`mongod`) consuming 300–600 MB RAM; SQLite is embedded inside the app binary so it can never fail to start on boot.
2. **Speed under burst load:** When 10–20 members tap in at the start of a session, SQLite WAL mode serves concurrent reads/writes in **< 1ms**.
3. **Strict relational & financial integrity:** Prevents race conditions (e.g. assigning Locker #7 to two members at the same millisecond) and keeps payments/subscriptions consistent.
4. **Effortless backups:** Automatic daily backup is a single atomic file copy (`xro-gym-YYYY-MM-DD.db`).

---

## 2. Simplified Reception-First UI (4 Core Screens)

Designed for zero-tech reception staff:
1. **Live Desk (داشبورد زنده — Default Home):**
   - Instant live card/fingerprint check-in banner (photo, full name, remaining sessions/days, assigned locker, color-coded green/yellow/red status).
   - **Currently Inside** list with 1-click manual checkout.
   - **Visual 42-Locker Grid** (green = free, red = occupied, 1-click open/release locker).
2. **Members (اعضا):**
   - Instant search by name, mobile, or card tap.
   - 1-screen quick registration: Name, Mobile, Plan -> tap new RFID card (auto-fills card number!) -> guided 2-finger enrollment.
3. **Subscriptions & Cash Desk (اشتراک‌ها و صندوق):**
   - 2-click renewal, daily/monthly revenue summary, expiring-soon & debtors list.
4. **Devices & Settings (دستگاه‌ها و تنظیمات):**
   - Live green/red connection indicator for Entrance (`192.168.1.60`) and Locker (`192.168.1.70`) sensors.
   - Plans, Sessions (سانس‌ها), Auto-Backup folder, and **Smart Fingerprint Cache Sync** status.

---

## 3. Proposed SQLite Database Schema (`xro-gym.db`)

```sql
-- 1. Gym Members (migrated from Gym.dbo.People)
CREATE TABLE members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  mobile TEXT,
  national_code TEXT,
  gender INTEGER NOT NULL DEFAULT 1, -- 1=Male, 2=Female
  photo BLOB,
  credit INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'athlete', -- athlete, coach, staff
  is_active INTEGER NOT NULL DEFAULT 1,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. RFID Cards (migrated from Card + CardToPeople)
CREATE TABLE cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_number INTEGER NOT NULL UNIQUE,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Fingerprint Templates + Smart Cache Tracking (migrated from PeopleFinger)
CREATE TABLE fingerprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  slot_id INTEGER NOT NULL,           -- Sensor internal FingerId slot
  template BLOB NOT NULL,             -- Raw 498-byte template
  finger_index INTEGER NOT NULL DEFAULT 1,
  synced_entrance INTEGER NOT NULL DEFAULT 0,
  synced_locker INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Sessions / Shifts (سانس‌ها) & Weekly Schedules
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  title TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE session_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL,       -- 0..6
  start_time TEXT NOT NULL,           -- 'HH:MM'
  end_time TEXT NOT NULL              -- 'HH:MM'
);

-- 5. Membership Plans (تعرفه‌ها)
CREATE TABLE plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  title TEXT NOT NULL,
  price INTEGER NOT NULL,
  session_count INTEGER NOT NULL,
  duration_days INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

-- 6. Member Subscriptions (ثبت‌نام‌ها)
CREATE TABLE subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES plans(id),
  session_id INTEGER NOT NULL REFERENCES sessions(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  total_sessions INTEGER NOT NULL,
  remaining_sessions INTEGER NOT NULL,
  total_price INTEGER NOT NULL,
  paid_amount INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. Physical Lockers (۴۲ کمد)
CREATE TABLE lockers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number INTEGER NOT NULL UNIQUE,     -- 1..42
  type TEXT NOT NULL DEFAULT 'normal', -- normal, vip
  is_enabled INTEGER NOT NULL DEFAULT 1,
  current_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  assigned_at TEXT
);

-- 8. Check-in / Check-out Logs (ترددها)
CREATE TABLE checkins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id),
  subscription_id INTEGER REFERENCES subscriptions(id),
  locker_id INTEGER REFERENCES lockers(id),
  device_id INTEGER,
  auth_type TEXT NOT NULL,            -- 'card', 'finger', 'manual'
  card_number INTEGER,
  enter_at TEXT NOT NULL DEFAULT (datetime('now')),
  exit_at TEXT
);

-- 9. Payments & Daily Cash Ledger (مالی و صندوق)
CREATE TABLE payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER REFERENCES members(id),
  subscription_id INTEGER REFERENCES subscriptions(id),
  amount INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'pos', -- cash, pos, transfer
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 10. Hardware Sensors (دستگاه‌ها)
CREATE TABLE devices (
  id INTEGER PRIMARY KEY,             -- Matches hardware DeviceId (9=Entrance, 4=Locker)
  title TEXT NOT NULL,
  ip TEXT NOT NULL,
  port INTEGER NOT NULL DEFAULT 1500,
  role TEXT NOT NULL,                 -- 'entrance', 'locker'
  is_enabled INTEGER NOT NULL DEFAULT 1
);
```

## 4. Migration Plan (SQL Server -> SQLite)
A one-time migration script reads directly from `Server=.;Database=Gym;Integrated Security=True;` and imports:
- All **4,512 `People`** -> `members` (preserving `legacy_id`)
- All **4,541 `Card` + `CardToPeople`** -> `cards`
- All **3,602 `PeopleFinger`** -> `fingerprints` (converting comma-separated decimal `FingerDate` into raw 498-byte `BLOB`)
- All **42 `Commod`** -> `lockers`
- All **6 `Sance`**, **32 `SanceTime`**, **14 `Tariff`**, and active/recent **`Register`** -> `sessions`, `session_schedules`, `plans`, `subscriptions`
- Both active **`Device`** rows (`9` and `4`) -> `devices`
