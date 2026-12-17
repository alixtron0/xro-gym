<div align="center">

<a href="https://github.com/alixtron0/xro-gym">
  <img src="https://readme-typing-svg.demolab.com?font=Vazirmatn&weight=800&size=34&duration=3000&pause=1200&color=38BDF8&center=true&vCenter=true&width=720&height=70&lines=XRO-GYM+%E2%80%94+Smart+Gym+Management;Ultra-Light+Tauri+v2+%2B+Rust+%2B+React+19;Direct+LAN+Biometric+%26+RFID+Sensor+Control" alt="XRO-GYM Animated Header" />
</a>

<p align="center">
  <strong>Ultra-fast (~25 MB RAM), crash-proof, Persian RTL desktop gym management suite with native TCP biometric/RFID sensor control, locker automation, financial analytics, and Dokploy cloud sync.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-Tokio_Async-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=060D18" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/SQLite-WAL_+_Full_Sync-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite WAL" />
  <img src="https://img.shields.io/badge/Release-v1.0.0-0EA5E9?style=for-the-badge" alt="v1.0.0" />
</p>

</div>

---

## Highlights

- **Featherweight Native Desktop App:** Built with **Tauri v2 + Rust**, running at **~23–34 MB RAM** even on older gym reception PCs, with native Windows Startup auto-launch.
- **Zero-SDK Hardware Control (`0xAB 0xBA` TCP Protocol):** Built-in async Tokio TCP server on port `12345` talks directly to **USR-IOT Ethernet-to-UART** biometric/RFID terminals (Entrance + Locker controllers) with sub-5ms response times.
- **Crash & Power-Cut Proof Database:** Embedded **SQLite** with `PRAGMA journal_mode = WAL` and `PRAGMA synchronous = FULL`, plus automatic rolling backups on exit (keeps last `N` snapshots, auto-prunes oldest).
- **Persian RTL Midnight-Blue UI:** Clean dark ocean-blue interface with custom animated switches, checkboxes, dropdowns, and a built-in **Persian Jalali Calendar** picker.
- **Mom-Friendly Daily Notebook (`دفتر مدیریت`):** Lined notebook view with plain Persian transaction sentences, Today / Yesterday / 2-Days-Ago tabs, Sans & Debtor filters, and optional Full Detail audit mode.
- **Smart Fingerprint Management:** Supports fingerprint-only registration (no physical card required), temporary auto-expiring fingerprints for drop-in guests (`سانس آزاد`), and 1-click Smart Cache Sync to keep sensor flash fast.
- **Reserved Subscription Queue & Split Payments:** Renewing an active member queues the new plan as `reserved` until the current one expires (or manually activated), with split POS / Cash / Card-to-Card (with destination bank card picker) / Discount / Debt tracking.
- **SQL Server Migration & Cloud Sync:** Includes a read-only PowerShell exporter for legacy `Gym3` (SQL Server) databases and a standalone TypeScript Fastify sync server (`sync-server/`) ready for **Dokploy + Cloudflare**.

---

## System Architecture

```mermaid
flowchart LR
  subgraph GymLAN["Gym LAN (192.168.1.0/24)"]
    S1["Entrance Sensor\n192.168.1.60:1500"] -->|TCP 0xAB 0xBA| PC["XRO-GYM Desktop\n192.168.1.100:12345\n(Tauri v2 + Rust + SQLite WAL)"]
    S2["Locker Sensor\n192.168.1.70:1500"] -->|TCP 0xAB 0xBA| PC
  end
  PC -->|HTTPS JSON Push| Cloud["sync-server\n(TypeScript + Fastify\nDokploy + Cloudflare)"]
```

---

## Hardware Protocol Summary (`0xAB 0xBA`)

| Command | Direction | Description |
| :---: | :---: | :--- |
| `01 00` | Sensor -> PC | 28-byte RFID Card (`AuthType=1`) or Fingerprint (`AuthType=2`) scan event |
| `05 01` | PC -> Sensor | Allow entry + custom 16-byte Persian LCD name, locker number & remaining sessions |
| `05 02` | PC -> Sensor | Confirm exit + display name on LCD |
| `06 05` | PC -> Sensor | Trigger / open locker (`Commod`) |
| `07 05` | PC -> Sensor | Display status/error code (`10=GotoOperator`, `5=Expired`, `6=NoSessions`, `8=InvalidSans`) |
| `0A 01` | PC -> Sensor | Start fingerprint enrollment on sensor |
| `0A 04` | PC -> Sensor | Delete single fingerprint slot (`Smart Cache` & drop-in guest cleanup) |
| `0A 05` | PC -> Sensor | Upload 498-byte fingerprint template from SQLite to sensor flash |

Full protocol & database documentation is available in [`docs/`](docs/) and [`schima.md`](schima.md).

---

## Quick Start

### Prerequisites
- **Node.js 20+**
- **Rust toolchain (`cargo` / `rustc`)**
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 10/11)

### Run in Development
```bash
npm install
npm run tauri dev
```

### Build Standalone Production Executable
```bash
npx tauri build --no-bundle
```
The compiled binary and `WebView2Loader.dll` are generated in `src-tauri/target/release/`.

### Run Cloud Sync Server (`sync-server/`)
```bash
cd sync-server
npm install
API_KEY=your-secret-key npm run dev
```
Or deploy `sync-server/Dockerfile` directly on **Dokploy** behind **Cloudflare**.

---

## Project Structure

```text
xro-gym/
├── src/                    # React 19 + TypeScript + Tailwind CSS v4 frontend
│   ├── components/         # Modals, Apple-style Switch/Checkbox/Select, JalaliDatePicker
│   ├── pages/              # Desk, Members, Lockers, Notebook, Mali Charts, Settings
│   └── lib/                # Tauri IPC wrapper & Persian formatting utilities
├── src-tauri/              # Rust backend (Tokio TCP server, SQLite WAL, Backup, Commands)
├── sync-server/            # Standalone TypeScript Fastify server + Dockerfile (Dokploy)
├── scripts/                # Read-only legacy SQL Server exporter
├── docs/                   # Hardware reverse-engineering & schema docs
└── schima.md               # Complete schema & business rules blueprint
```

---

<div align="center">
  <sub>Built with Rust, Tauri v2, React 19 & SQLite WAL</sub>
</div>
