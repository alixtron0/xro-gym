# Gym System Overview & Architecture

## 1. Legacy PC Environment
- **Hostname:** `DESKTOP-952OUNJ`
- **Windows User:** `desktop-952ounj\orzhans pc` (Administrator)
- **Home LAN IP (SSH):** `192.168.100.40/24` (Gateway/DNS: `192.168.100.1`)
- **Sensor LAN Alias IP:** `192.168.1.100/24` (added alongside `192.168.100.40` so both home LAN and gym sensor subnet work simultaneously)
- **SSH Access:** OpenSSH Server enabled on port `22`, key-based passwordless auth configured (`ssh -l "orzhans pc" 192.168.100.40`)

## 2. Legacy Gym Software (`Gym3` / Nafis Gym)
- **Install Path:** `C:\Program Files (x86)\Gym3\`
- **Main Executable:** `Gym.exe` (.NET Framework 4.5 WinForms)
- **Core Assemblies:**
  - `DAL.dll` — Entity Framework 6 data access layer (`GymEntities`)
  - `BL.dll` — Business logic layer (`BLDevice`, `BLCard`, `BLPeopleFinger`, `BLCommod`, etc.)
  - `Common.dll` — Shared enums (`DeviceType`, `DeviceWorkMode`, `DeviceMessage`, etc.)
- **Third-Party Integrations in Legacy App:**
  - **Reporting:** Stimulsoft Reports (`.mrt` files)
  - **Webcam:** AForge (`AForge.Video.DirectShow.dll`)
  - **SMS:** Kavenegar (`Kavenegar.dll`) & Payamak Panel (`api.payamak-panel.com`)
  - **POS:** `PAX.PCPOS.dll`, `Hasin.PosCommunicatorLib.dll`, `PosInterface.dll`
- **Logs:**
  - `C:\Program Files (x86)\Gym3\EnterExitLog.txt` — Raw decimal byte dumps of Enter/Exit packets
  - `C:\Program Files (x86)\Gym3\log\logYYYYMMDD.txt` — Daily application exception logs

## 3. Database Engine
Contrary to the initial assumption (MySQL), the legacy system runs **Microsoft SQL Server 2014** (`MSSQLSERVER`, v12.0):
- **Primary Database:** `Gym` (contains all members, cards, fingerprints, tariffs, lockers, devices, logs, and financial documents)
- **Media Database:** `GymMedia` (currently empty — member images are stored in `Gym.dbo.People.Image` as `varbinary(max)`)
- **Auth:** Windows Integrated Authentication (`Server=.;Database=Gym;Integrated Security=True;`) works directly under the local Administrator account.

## 4. Physical Gym Network Topology
At the gym, the hardware is wired on a dedicated `192.168.1.0/24` LAN via an Ethernet switch:

```
[Gym PC: 192.168.1.100 (TCP Server :12345)]
                  |
           [LAN Switch]
            /        \
           /          \
[Entrance Sensor]    [Locker Sensor]
  192.168.1.60         192.168.1.70
  (Device Id 9)        (Device Id 4)
  Type: Register       Type: SimpleCabinet
  Entry/Exit/Enroll    Controls 42 Lockers (Commod)
```
