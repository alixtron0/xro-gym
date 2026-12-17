# XRO-GYM — Complete System Specification & Database Schema (`schima.md`)

## 1. Architecture & Stack
- **Desktop App:** Tauri v2 (Windows WebView2, ~50 MB RAM, auto-start via Windows Startup)
- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons + Recharts (Persian RTL, `Vazirmatn` font, calm ocean-blue / slate-blue eye-friendly palette)
- **Backend Core:** Rust (Tokio async runtime + `rusqlite` bundled SQLite)
- **Database Durability (Crash / BSOD / Power-Cut Proof):**
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA synchronous = FULL;` (guarantees committed transactions survive sudden power loss / BSOD)
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA busy_timeout = 5000;`
  - Automatic rolling backup on app exit + periodic snapshot; keeps last `N` backups (default `5`, configurable in Settings) and deletes oldest automatically.
- **Sensor TCP Engine:** Native Rust Tokio TCP Server on `0.0.0.0:12345` (bound to `192.168.1.100:12345`) handling Entrance (`192.168.1.60`) and Locker (`192.168.1.70`) sensors concurrently using the verified `0xAB 0xBA` binary protocol + XOR checksum + Persian LCD encoder.
- **Separate Cloud Sync Web Server (`sync-server/`):** TypeScript + Fastify/Node.js + Dockerfile ready for Dokploy + Cloudflare domain.

---

## 2. Complete SQLite Database Schema (`xro-gym.db`)

### 2.1 `members` (اعضا)
```sql
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  virtual_card_id INTEGER UNIQUE,          -- Auto-generated 900000+ ID for fingerprint-only members
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  national_code TEXT DEFAULT '',
  mobile TEXT DEFAULT '',
  home_phone TEXT DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'male',     -- 'male' | 'female'
  birth_date TEXT DEFAULT '',              -- Jalali YYYY/MM/DD
  photo_base64 TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
```

### 2.2 `cards` (کارت‌های RFID)
```sql
CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_number INTEGER NOT NULL UNIQUE,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
```

### 2.3 `fingerprints` (اثر انگشت‌ها + Smart Cache Sync)
```sql
CREATE TABLE IF NOT EXISTS fingerprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  slot_id INTEGER NOT NULL,                -- Sensor internal FingerId slot
  card_ref INTEGER NOT NULL,               -- Physical card_number or member.virtual_card_id
  template BLOB NOT NULL,                  -- Raw 498-byte optical template
  finger_index INTEGER NOT NULL DEFAULT 1, -- 1=first finger, 2=second finger
  synced_entrance INTEGER NOT NULL DEFAULT 0,
  synced_locker INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
```

### 2.4 `sans` (سانس‌ها)
```sql
CREATE TABLE IF NOT EXISTS sans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  title TEXT NOT NULL,                     -- e.g. مردانه, زنانه صبح, زنانه عصر
  start_time TEXT NOT NULL DEFAULT '06:00',-- HH:MM
  end_time TEXT NOT NULL DEFAULT '23:00',  -- HH:MM
  allowed_gender TEXT NOT NULL DEFAULT 'both', -- 'male' | 'female' | 'both'
  cross_entry_mode TEXT NOT NULL DEFAULT 'same_only', -- 'same_only' | 'all' | 'custom'
  allowed_other_sans_ids TEXT NOT NULL DEFAULT '[]',  -- JSON array of sans IDs when custom
  is_active INTEGER NOT NULL DEFAULT 1
);
```

### 2.5 `plans` (شهریه و تعرفه‌ها)
```sql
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
```

### 2.6 `subscriptions` (ثبت‌نام و اشتراک‌های اعضا)
```sql
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_id INTEGER UNIQUE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  sans_id INTEGER NOT NULL REFERENCES sans(id),
  plan_id INTEGER REFERENCES plans(id),
  plan_title TEXT NOT NULL DEFAULT '',
  sub_type TEXT NOT NULL DEFAULT 'new',    -- 'new' | 'renewal' | 'program_only'
  start_date TEXT NOT NULL,                -- YYYY-MM-DD (Gregorian for exact math)
  end_date TEXT NOT NULL,                  -- YYYY-MM-DD
  total_sessions INTEGER NOT NULL DEFAULT 0,
  remaining_sessions INTEGER NOT NULL DEFAULT 0,
  plan_price INTEGER NOT NULL DEFAULT 0,
  card_fee INTEGER NOT NULL DEFAULT 0,
  program_fee INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  total_price INTEGER NOT NULL DEFAULT 0,
  paid_total INTEGER NOT NULL DEFAULT 0,
  debt_amount INTEGER NOT NULL DEFAULT 0,  -- Remaining unpaid balance
  has_program INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
```

### 2.7 `transactions` (دفتر مدیریت + مالی — با پشتیبانی کامل پرداخت ترکیبی و تسویه بدهی)
```sql
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  member_name TEXT NOT NULL DEFAULT '',
  subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
  tx_type TEXT NOT NULL,                   -- 'register' | 'renewal' | 'program_only' | 'debt_settlement' | 'drop_in'
  tx_date TEXT NOT NULL,                   -- YYYY-MM-DD
  tx_time TEXT NOT NULL,                   -- HH:MM:SS
  sans_title TEXT DEFAULT '',
  plan_title TEXT DEFAULT '',
  plan_price INTEGER NOT NULL DEFAULT 0,
  card_fee INTEGER NOT NULL DEFAULT 0,
  program_fee INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  total_amount INTEGER NOT NULL DEFAULT 0,
  paid_pos INTEGER NOT NULL DEFAULT 0,     -- کارتخوان
  paid_cash INTEGER NOT NULL DEFAULT 0,    -- نقدی
  paid_card_to_card INTEGER NOT NULL DEFAULT 0, -- کارت به کارت
  paid_total INTEGER NOT NULL DEFAULT 0,
  debt_created INTEGER NOT NULL DEFAULT 0, -- بدهکاری ایجادشده در این تراکنش
  settled_debt_origin_date TEXT DEFAULT '',-- تاریخ بدهی اصلی هنگام تسویه
  note TEXT DEFAULT '',
  operator_name TEXT DEFAULT 'اپراتور',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
```

### 2.8 `lockers` (کمدها)
```sql
CREATE TABLE IF NOT EXISTS lockers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number INTEGER NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'free',     -- 'free' | 'occupied' | 'broken' | 'disabled'
  current_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  current_guest_name TEXT DEFAULT '',      -- For drop-in (سانس آزاد) without profile
  assigned_at TEXT,
  last_released_at TEXT,
  note TEXT DEFAULT ''
);
```

### 2.9 `checkins` (ورود و خروج)
```sql
CREATE TABLE IF NOT EXISTS checkins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  guest_name TEXT DEFAULT '',              -- For سانس آزاد
  subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
  sans_id INTEGER REFERENCES sans(id) ON DELETE SET NULL,
  locker_number INTEGER,
  device_id INTEGER,
  auth_type TEXT NOT NULL DEFAULT 'card',  -- 'card' | 'finger' | 'manual' | 'drop_in'
  card_number INTEGER,
  checkin_date TEXT NOT NULL,              -- YYYY-MM-DD
  enter_time TEXT NOT NULL,                -- HH:MM:SS
  exit_time TEXT,                          -- HH:MM:SS (NULL = currently inside)
  sessions_left_after INTEGER,
  status TEXT NOT NULL DEFAULT 'inside'    -- 'inside' | 'exited'
);
```

### 2.10 `audit_logs` (ثبت تمام تغییرات برای جلوگیری از تقلب — قابل نمایش در دفتر مدیریت حالت جزئیات کامل)
```sql
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_date TEXT NOT NULL,                  -- YYYY-MM-DD
  log_time TEXT NOT NULL,                  -- HH:MM:SS
  action_type TEXT NOT NULL,               -- 'edit_sub_days' | 'edit_sub_sessions' | 'manual_locker' | 'delete_tx' | 'settings_change'
  member_id INTEGER,
  member_name TEXT DEFAULT '',
  description TEXT NOT NULL,               -- Human-readable Persian sentence
  operator_name TEXT DEFAULT 'اپراتور',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
```

### 2.11 `devices` (سنسورها)
```sql
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY,                  -- 9 = Entrance, 4 = Locker
  title TEXT NOT NULL,
  ip TEXT NOT NULL,
  port INTEGER NOT NULL DEFAULT 1500,
  role TEXT NOT NULL DEFAULT 'entrance',   -- 'entrance' | 'locker'
  is_enabled INTEGER NOT NULL DEFAULT 1
);
```

### 2.12 `settings` (تنظیمات کلیدی — Key/Value JSON)
Keys stored in `settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)`:
- `prices`: `{ drop_in_price, card_price, program_price }`
- `behavior`: `{ show_profile_on_scan: false, locker_algorithm: "circular" | "lowest" | "manual", total_lockers: 42, tcp_port: 12345 }`
- `form_fields`: `{ national_code: "optional", mobile: "required", home_phone: "optional", birth_date: "hidden", photo: "optional", notes: "optional" }`
- `security`: `{ lock_mali: true, lock_notebook: true, lock_settings: true, lock_drop_in: false, password_hash: "..." }` (default PIN: `1234`, changeable in Settings)
- `backup`: `{ folder: "", max_backups: 5, auto_backup_on_close: true }`
- `sync`: `{ enabled: false, server_url: "", api_key: "", interval_minutes: 5, last_sync_at: "" }`

---

## 3. UI Pages & Exact Behavior
1. **صفحه اصلی (تردد زنده):**
   - Header: Live sensor connection pills (ورودی `192.168.1.60` + کمد `192.168.1.70`), Quick buttons (`ثبت عضو جدید`, `سانس آزاد`, `شبیه‌سازی کارت` for testing without hardware).
   - Live check-in/out table for today: نام، ساعت ورود، ساعت خروج، جلسات باقی‌مانده، شماره کمد، نوع تردد، دکمه خروج دستی و مشاهده پروفایل.
   - Bottom bar toggle under table: **«نمایش پروفایل هنگام تردد»**.
   - Auto-popup logic on sensor scan:
     - Raw card -> opens **Register Member** modal with card pre-filled.
     - Registered member with error (out of sessions / expired / wrong sans / blocked) -> **always opens Profile Modal** with clear top alert banner explaining exact reason!
     - Registered member OK + `show_profile_on_scan = true` -> opens Profile Modal.
     - Registered member OK + `show_profile_on_scan = false` -> auto check-in/out + locker assign/release + toast + sensor LCD response!
2. **اعضا (Users Tab):**
   - Instant search across name, mobile, home phone, national code, card number, ID.
   - Filter pills (همه، فعال، منقضی، بدهکار، بدون کارت).
   - Click any member -> opens **Multi-Tab Member Profile Modal**:
     - Tab 1: **اطلاعات فردی + کارت و اثر انگشت** (dynamic required/optional/hidden fields from Settings).
     - Tab 2: **جلسات و ثبت‌نام** (auto-opens after registering a new member! Choose sans filtered by gender, plan, add card fee / program fee or program-only, split payment POS + Cash + Card-to-Card + Discount -> auto Debt, edit days/sessions with audit log, settle previous debts!).
     - Tab 3: **ترددها** (full entry/exit history & sessions used).
     - Tab 4: **تراکنش‌ها** (full financial ledger for this member).
3. **دفتر مدیریت (Mom's Notebook):**
   - Password-gated (if enabled in Settings).
   - Quick date tabs: **امروز / دیروز / پریروز / انتخاب تاریخ**.
   - Clean, big-font, lined-notebook cards describing every single transaction in natural Persian (new reg vs renewal, split payments, card fee, program fee, debt, debt settlement with original debt date!).
   - Daily summary strip at top (کل دریافتی، کارتخوان، نقدی، کارت‌به‌کارت، بدهی جدید، تسویه بدهی).
   - Toggle **«حالت جزئیات کامل (ضد تقلب)»**: displays all `audit_logs` (operator day/session edits, manual locker actions) right inline!
4. **کمدها (Lockers):**
   - Visual grid of all `N` lockers (editable total count!).
   - Status badges: آزاد (سبز)، پر (آبی/قرمز + نام عضو و ساعت)، خراب (نارنجی)، غیرفعال (خاکستری).
   - Click any locker -> Open Locker (`06 05`), Release, Mark Broken, Disable, or Assign to Guest.
5. **مالی (Mali):**
   - Password-gated (if enabled in Settings).
   - KPI summary cards + Interactive Charts (Recharts): Daily/Monthly revenue trend, Payment method breakdown (POS / Cash / Card-to-Card), Revenue by category (Plans / Drop-in / Cards / Programs), Debtors list with 1-click settle.
6. **تنظیمات (Settings — Password-gated):**
   - 6 Tabs: `سنسورها` · `وب‌سرور همگام‌سازی` · `سانس‌ها` · `شهریه و قیمت‌ها` · `کمدها و فرم ثبت‌نام` · `امنیت و بکاپ`.
