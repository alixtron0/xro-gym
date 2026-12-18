# XRO-GYM — Laptop & Gym On-Site Handoff Guide (for AI Agent)

Read this file first when continuing work on **XRO-GYM** from the user's laptop at the gym.

## 1. Project Summary
- **App:** `XRO-GYM` — Tauri v2 (Rust backend + React 19 / TypeScript / Tailwind CSS v4 frontend + SQLite WAL/FULL) desktop app replacing legacy `Gym3` (Nafis Gym, .NET 4.5 + SQL Server 2014).
- **Repo:** `https://github.com/alixtron0/xro-gym` (commits must be authored by `alixtron0 <106485382+alixtron0@users.noreply.github.com>`, NO AI attribution).
- **Language:** Always speak **Farsi (Persian)** with the user unless asked otherwise.
- **Gym Name / Template:** `استایل` (Style Gym), admin password `8787`, Dev Mode shortcut: hold `Ctrl + X + Z` and type `8787`.

## 2. Gym Hardware & Network Topology
At the gym, the PC and both sensors are plugged into a LAN switch on **`192.168.1.0/24`**:

| Device | Role | IP | Port | DeviceId | Hardware Type |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **Gym PC (`DESKTOP-952OUNJ`)** | TCP Server | `192.168.1.100` (home alias: `192.168.100.40`) | `12345` (listen) | — | Windows 10 Enterprise, 8 GB RAM, Dahua C800 256GB SSD |
| **Entrance Sensor** | `entrance` (Entry/Exit/Enroll) | `192.168.1.60` | `1500` -> `12345` | `9` | Jinan USR-IOT (`9C:A5:25:C7:A3:00`), `DeviceType=1 (Register)` |
| **Locker Sensor** | `locker` (Open Lockers) | `192.168.1.70` | `1500` -> `12345` | `4` | Jinan USR-IOT (`9C:A5:25:B4:CB:85`), `DeviceType=6 (SimpleCabinet)` |

## 3. How to Connect Laptop & SSH into the Old Gym PC
1. Plug the laptop via Ethernet into the same gym LAN switch (or connect to the same LAN).
2. Give the laptop a static IP in `192.168.1.0/24` (e.g. `192.168.1.200`, subnet `255.255.255.0`) if DHCP is not present on the switch.
3. OpenSSH Server is already running on the old PC on port `22`.
   - **Username (note the space!):** `orzhans pc`
   - **Host IP at gym:** `192.168.1.100` (at home WiFi: `192.168.100.40`)
   - Use a small SSH config file (`oldpc_ssh.cfg`) so `scp` handles the space in the username cleanly:
     ```text
     Host oldpc
       HostName 192.168.1.100
       User "orzhans pc"
     ```
   - Test connection: `ssh -F oldpc_ssh.cfg oldpc "hostname & netstat -ano | findstr 12345"`
   - If the laptop's SSH public key is not yet authorized on the old PC, copy the laptop's `~/.ssh/id_ed25519.pub` into `C:\ProgramData\ssh\administrators_authorized_keys` on the old PC (Windows OpenSSH uses that file for Admin users).

## 4. Paths on the Old Gym PC
- **XRO-GYM binary folder:** `C:\XRO-GYM\xro-gym.exe` + `C:\XRO-GYM\WebView2Loader.dll`
- **SQLite Database (NEVER overwrite/delete!):** `C:\Users\orzhans pc\AppData\Roaming\com.xrogym.desktop\xro-gym.db` (contains 4,511+ migrated members, 4,449 cards, 248+ fingerprints, Style template & live data).
- **Replacing ONLY `xro-gym.exe` is 100% safe** — it preserves the database and `WebView2Loader.dll`.
- **Legacy Backup (do NOT break):** `C:\Program Files (x86)\Gym3\Gym.exe` + SQL Server 2014 (`MSSQLSERVER`, currently stopped/Manual).
- **Emergency Fallback on Desktop:** `C:\Users\orzhans pc\Desktop\emergency.bat` (stops `xro-gym.exe`, starts `MSSQLSERVER`, launches `Gym3`).

## 5. Build & Deploy Workflow from Laptop
```powershell
# 1. Build standalone release binary (includes custom-protocol + embedded frontend)
npx tsc --noEmit
npx tauri build --no-bundle

# 2. Deploy ONLY xro-gym.exe to old PC and relaunch interactively
ssh -F oldpc_ssh.cfg oldpc "taskkill /IM xro-gym.exe /F 2>nul & exit /b 0"
scp -F oldpc_ssh.cfg "src-tauri\target\release\xro-gym.exe" "oldpc:C:/XRO-GYM/xro-gym.exe"
ssh -F oldpc_ssh.cfg oldpc "schtasks /run /tn XRO-GYM-Run"

# 3. Verify BOTH sensors are ESTABLISHED on port 12345
ssh -F oldpc_ssh.cfg oldpc "netstat -ano | findstr 12345"
```
**Important:** Never launch `xro-gym.exe` directly inside an SSH shell (Session 0 causes WebView2 `Invalid window handle`). Always launch it via the interactive scheduled task `XRO-GYM-Run` (or recreate it with `-LogonType Interactive` for `DESKTOP-952OUNJ\orzhans pc`).

## 6. Verified Binary Protocol (`0xAB 0xBA ... [XOR]`)
All frames: `AB BA [Len:2B BE] [CmdH] [CmdL] [DevId:2B BE] [Payload...] [XOR(0..Len-2)]`.
- **Boot Hello (`CmdH=0x02` or `0x08`):** Reply with `SendTime` (`06 01`, 21B: 8-digit Jalali YYYYMMDD + DoW Sat=1..Fri=7 + H + M + S + XOR), wait `450ms`, `NoOp(23=SyncOk)`, wait `450ms`, `NoOp(24=EndSyncOk)`.
- **Entrance Scan (`01 00`, 28B):** `CardOrFingerId(4B BE)` + `AuthType(1=Card, 2=Finger)`.
- **Locker (`SimpleCabinet`) Scan (`01 01`, 28B):** Same payload layout as `01 00`; `CmdL=0x01` identifies locker sensor.
- **Open Locker (`RequestCommod`, `05 04`, 26B):**
  `AB BA 00 1A 05 04 [DevId:2B] [CardId:4B] [Locker:2B] 17 37 00 00 00 00 00 00 00 00 [Msg:1B] [XOR]`
  - User scan on locker sensor: `CardId = member card/finger ref`, `Msg = 0` (or `67 = OpenCommod` if needed — check section 7 below!).
  - Remote open from app Lockers page: `CardId = 100_000_000 (05 F5 E1 00)`, `Msg = 0`.
  - No locker assigned: `SendNoOperation(DevId, 11 = CabinetNotExist)`.
- **Fingerprint Enroll (`0A 01` / `0A 02` -> sensor returns `03 01`/`03 02` 524B):** Wait `500ms`, then reply `SendNoOperation(DevId, 0)`.

## 7. On-Site Locker Sensor Debug Checklist (If Needed at Gym)
The latest commit (`9422f41`+) fixed BOTH root causes found in `Gym.exe`:
1. Listening for `01 01` scans from `SimpleCabinet` (`src-tauri/src/sensor.rs`).
2. Sending 26-byte `05 04` (`RequestCommod`) instead of 11-byte `06 05` (`SetCommod`).

If the locker sensor (`192.168.1.70`) STILL has any quirk on site:
1. Check `netstat -ano | findstr 12345` on the old PC to verify `192.168.1.70:1500` is `ESTABLISHED`.
2. Check if the `devices` table in SQLite has `192.168.1.70` with `role = 'locker'` and `id = 4`.
3. If `05 04` with `Msg = 0` opens the door on `UcAddCommod` but user scan needs `Msg = 67 (0x43 = OpenCommod)` (or vice versa), test `msg_code = 67` in `build_request_commod_packet` (`src-tauri/src/commands/checkins.rs` / `lockers.rs`).
4. To inspect raw hex packets directly from `192.168.1.70` on the old PC, stop `xro-gym.exe` briefly and run a 10-line PowerShell `TcpListener` on port `12345` to log every raw byte received when tapping a card/finger on `192.168.1.70`.
5. To reverse-engineer any additional `Gym3` method directly on the old PC, load `C:\Program Files (x86)\Gym3\Gym.exe` with 32-bit PowerShell (`C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe`) and set `Common.Global.Language = Persian`.
