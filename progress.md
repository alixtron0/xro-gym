# XRO-GYM — Implementation Progress Tracker (`progress.md`)

## Phase 1: Architecture & Planning
- [x] Remote SSH & dual-IP setup on legacy PC (`192.168.100.40` + `192.168.1.100`)
- [x] Legacy SQL Server `Gym` database inspected (`4,512` members, `4,541` cards, `3,602` fingerprints, `42` lockers)
- [x] Sensor `192.168.1.60` discovered, live TCP connection verified, full `0xAB 0xBA` protocol decoded & live-tested
- [x] `schima.md` written with full DB schema, business rules & UI spec
- [x] `progress.md` created

## Phase 2: Project Scaffolding (Tauri v2 + React + TypeScript + Tailwind)
- [x] Initialize React 19 + TypeScript + Vite + Tailwind CSS v4 frontend
- [x] Initialize Tauri v2 (`src-tauri/`) with Rust dependencies (`tokio`, `rusqlite`, `serde`, `chrono`, `tauri-plugin-autostart`)
- [x] Configure Persian RTL (`dir="rtl"`), `Vazirmatn` font, and calm ocean-blue color system

## Phase 3: Rust Core Backend
- [x] `db.rs`: SQLite WAL + `synchronous=FULL` initialization, all 12 tables, default seeds (42 lockers, default settings, default devices 9 & 4)
- [x] `backup.rs`: Crash-safe SQLite backup API on close + rolling retention (keep last N, delete oldest)
- [x] `protocol.rs`: Complete `0xAB 0xBA` binary packet parser/builder, XOR checksum, Persian LCD glyph encoder
- [x] `sensor.rs`: Tokio async TCP server on port `12345` handling Entrance (`192.168.1.60`) & Locker (`192.168.1.70`) sensors, emitting live events to React UI
- [x] `commands/`: Full Tauri IPC command suite (Members, Subscriptions, Split Payment, Debt Settlement, Edit Days/Sessions + Audit Logs, Check-ins, Drop-in, Lockers, Mom's Notebook, Mali Charts, Settings, Password Lock, Backup, Cloud Sync)

## Phase 4: Modern Blue RTL React UI
- [x] App shell: Calm ocean-blue sidebar, live sensor status indicators, Windows Autostart, password lock modal
- [x] Main Page (`تردد زنده`): Today's check-in/out table, Show Profile toggle, Drop-in modal, live scan listener
- [x] Members Page (`اعضا`) & Multi-Tab Member Profile Modal (Info + Card/Finger, Subscriptions + Split Pay + Debt Settle + Edit Days/Sessions, Check-ins, Transactions)
- [x] Mom's Notebook Page (`دفتر مدیریت`): Today/Yesterday/2-days-ago/Date picker, plain Persian notebook entries, Full Detail anti-cheat toggle
- [x] Lockers Page (`کمدها`): Interactive visual grid, resize count, open/release/broken/disabled controls
- [x] Mali Page (`مالی`): KPI cards, Recharts revenue & payment-method charts, debtors list
- [x] Settings Page (`تنظیمات`): All 6 tabs (Sensors, Web Sync, Sans, Plans & Prices, Lockers & Form Fields, Security & Backup)

## Phase 5: Migration & Cloud Sync Web Server
- [x] `scripts/migrate_from_sqlserver.ps1`: Full export script from legacy SQL Server `Gym`
- [x] `sync-server/`: Separate TypeScript Fastify sync web server + `Dockerfile` ready for Dokploy + Cloudflare

## Phase 6: Verification
- [x] `npm run build` (TypeScript + Vite production build passes with 0 errors)
- [x] `npx tauri build --no-bundle` (Standalone release `xro-gym.exe` + `WebView2Loader.dll` with embedded assets)
- [x] Style (`استایل`) template + password `8787` + Thursday schedules + Jalali Calendar Picker + SQL Pagination & Pro Filters
- [x] Live migration (`4,511` members, `4,449` cards, `248` fingerprints, `253` active migrated plans, fresh Mali) deployed & verified on BOTH local PC and old PC (`192.168.100.40`) with live sensor connected (`192.168.1.60:1500`)
