# Sensor Hardware, Network & Binary Protocol

## 1. Identified Sensors (from `Gym.dbo.Device`)

Both active gym sensors use **Jinan USR IOT Ethernet-to-UART modules** (MAC OUI `9C:A5:25`, baud rate `115200`) bridging an embedded MCU + RFID/Fingerprint reader + LCD over TCP/IP:

| Field | Entrance Sensor (Brought Home) | Locker Sensor (At Gym) |
| :--- | :--- | :--- |
| **Device Id** | `9` | `4` |
| **Title** | `welcome` | `کمد.` |
| **DeviceType** | `1` (`Register`) | `6` (`SimpleCabinet`) |
| **DeviceIp (Static)** | `192.168.1.60` | `192.168.1.70` |
| **DevicePort (Source)** | `1500` | `1500` |
| **SystemIp (PC Server)** | `192.168.1.100` | `192.168.1.100` |
| **SystemPort (PC Server)** | `12345` | `12345` |
| **Subnet / Gateway** | `255.255.255.0` / `192.168.1.100` | `255.255.255.0` / `192.168.1.100` |
| **MAC Address** | `9C:A5:25:C7:A3:00` | `9C:A5:25:B4:CB:85` |
| **ConnectionType** | `1` (`LAN`) | `1` (`LAN`) |
| **WorkState / Generation** | `200` (`Online`) / `1` (`Gen 1`) | `200` (`Online`) / `1` (`Gen 1`) |
| **HasFinger / IsSetCommod** | `True` / `True` | `True` / `True` |

## 2. Why the Sensor Wasn't Visible on Home WiFi
- The home router uses subnet **`192.168.100.0/24`** (`192.168.100.1`).
- The sensor has a **static IP** of **`192.168.1.60/24`** configured in its USR-IOT module (web config UI is also accessible at `http://192.168.1.60/` with HTTP Basic Auth).
- Adding **`192.168.1.100/24`** as a secondary IP on the old PC's `Ethernet` adapter immediately made `192.168.1.60` pingable and allowed live TCP connections.

## 3. Verified Live TCP Communication Mode
- The sensor operates in **TCP Client mode** (`DeviceWorkMode = 1`):
  - As soon as a TCP server listens on **`192.168.1.100:12345`**, the sensor automatically connects from **`192.168.1.60:1500`**.
  - Verified live on `2026-12-17`: `CONNECTED FROM: 192.168.1.60:1500`.
- **Huge advantage for our new app:** No proprietary Windows DLL or closed SDK is required! Any modern backend (Node.js/TypeScript, Go, Rust, Python, C#) can run a TCP server on port `12345` and talk directly to both sensors.

## 4. Decoded Binary Packet Protocol (`0xAB 0xBA`)

From `EnterExitLog.txt` and `Common.dll` / `Gym.exe` metadata:

### Packet Frame Structure
| Offset | Size | Description |
| :--- | :---: | :--- |
| `0..1` | 2 bytes | **Header / Sync:** `0xAB 0xBA` (`171 186`) |
| `2..3` | 2 bytes | **Total Packet Length** (Big-Endian `uint16`, includes header + checksum) |
| `4` | 1 byte | **CommandHigh** (e.g. `5` = Entry/Exit response) |
| `5` | 1 byte | **CommandLow** (e.g. `1` = Enter, `2` = Exit) |
| `6..7` | 2 bytes | **Device / Transaction ID** (Big-Endian `uint16`) |
| `8..N-2` | variable | **Payload** (card number, locker number, date/time, remaining sessions, LCD text, etc.) |
| `N-1` | 1 byte | **Checksum:** bitwise **XOR** of all bytes `0 .. N-2` (verified exact match!) |

### Observed PC -> Sensor Responses (`EnterExitLog.txt`)
1. **Enter Response (57 bytes, `Command = 5, 1`):**
   - `[8..11]`: 4-byte User/Card ID
   - `[12..13]`: 2-byte Locker (`Commod`) number
   - `[14..15]`: Display/Relay flags (`0, 50`)
   - `[16..25]`: Jalali Date & Time (`1 3 9 7 1 0 1 6 16 11` = `1397/10/16 16:11`)
   - `[26..30]`: Remaining days & remaining sessions
   - `[40..55]`: 16-byte custom Persian LCD name (`243` = space padding)
   - `[56]`: XOR checksum
2. **Exit Response (33 bytes, `Command = 5, 2`):**
   - `[8..11]`: 4-byte User/Card ID
   - `[12..13]`: 2-byte Locker (`Commod`) number
   - `[14..15]`: Status (`0, 1`)
   - `[16..31]`: 16-byte custom Persian LCD name
   - `[32]`: XOR checksum

### Verified Sensor -> PC Scan Packet (Live Capture `2026-12-17`)
Every RFID card tap (or matched fingerprint) sends a **28-byte** packet from `192.168.1.60:1500` to `192.168.1.100:12345`:

- **Raw Card (`31457`):**
  `AB BA 00 1C 01 00 00 09 00 00 7A E1 01 00 00 00 00 00 00 00 00 00 00 00 00 00 00 9F`
- **Gym Series Card (`46282`):**
  `AB BA 00 1C 01 00 00 09 00 00 B4 CA 01 00 00 00 00 00 00 00 00 00 00 00 00 00 00 7A`

| Offset | Size | Field | Observed Value |
| :--- | :---: | :--- | :--- |
| `0..1` | 2 bytes | Header | `AB BA` (`171 186`) |
| `2..3` | 2 bytes | Length (Big-Endian) | `00 1C` (`28`) |
| `4..5` | 2 bytes | Command (`High`, `Low`) | `01 00` (Scan Event) |
| `6..7` | 2 bytes | Device ID (Big-Endian) | `00 09` (`9`) |
| `8..11` | 4 bytes | CardNumber / FingerId (Big-Endian `uint32`) | `00 00 7A E1` (`31457`), `00 00 B4 CA` (`46282`) |
| `12` | 1 byte | `AuthenticationType` | `0=Both`, `1=Card`, `2=Finger`, `3=Face` |
| `13..26` | 14 bytes | Reserved / Extra | `00 ... 00` |
| `27` | 1 byte | XOR Checksum | `9F` / `7A` (exact XOR of bytes `0..26`) |

### On-Device Fingerprint Matching Behavior
- Fingerprint `1:N` matching runs **inside the sensor hardware** against templates stored in its internal flash (indexed by `PeopleFinger.FingerId`).
- Placing an unregistered finger triggers `"انگشت یافت نشد"` locally on the sensor LCD without sending a scan packet to the PC.
- Placing a registered finger matches the internal slot `FingerId` and sends the 28-byte scan packet with `AuthType = 2` (`Finger`) and `FingerId` in bytes `8..11`.

### Complete PC -> Sensor Command Reference (Verified from `DeviceCommand`)

All packets share the exact same frame: `AB BA [Len:2B BE] [CmdH:1B] [CmdL:1B] [DevId:2B BE] [Payload...] [XOR:1B]`.

| Command (`CmdH CmdL`) | Length | Name | Payload Layout | Purpose |
| :---: | :---: | :--- | :--- | :--- |
| `01 00` | 28 B | **Scan Event (Entrance)** *(Sensor -> PC)* | `CardOrFingerId(4B BE) AuthType(1B) Reserved(14B)` | Card tap (`AuthType=1`) or matched finger (`AuthType=2`) on entrance sensor |
| `01 01` | 28 B | **Scan Event (Cabinet)** *(Sensor -> PC)* | `CardOrFingerId(4B BE) AuthType(1B) Reserved(14B)` | Card tap or matched finger on `SimpleCabinet` locker sensor (`DeviceId=4`) |
| `05 01` | 57 B | **EnterPeopleAthlete** | `CardId(4B) Commod(2B) Flags(2B) JalaliDateTime(10B) Remain(13B) MsgCode(1B) LcdName(16B)` | Allow entry, show locker/sessions/name on LCD, beep (**Live verified ✅**) |
| `05 02` | 33 B | **ExitPeopleAthlete** | `CardId(4B) Commod(2B) GateState(2B) LcdName(16B)` | Confirm exit, show custom 16-byte Persian name on LCD |
| `05 04` | 26 B | **RequestCommod** | `CardId(4B) Locker(2B) 17 37 Credit(4B) Debit(4B) MsgCode(1B)` | **Open locker door** on `SimpleCabinet` (`CardId=member card` on scan, `100_000_000` for remote open from app, `MsgCode=0`) |
| `05 06` | 78 B | **SanceMenu** | `CardId(4B) 4x SanceTitle(16B) MsgCode(1B)` | Display 4-option session menu on LCD |
| `06 01` | 21 B | **SendTime** | `JalaliYYYYMMDD(8B digits) DayOfWeek(1B: Sat=1..Fri=7) Hour(1B) Min(1B) Sec(1B) XOR(1B)` | Sync PC clock & Jalali date to sensor (**Exact byte-for-byte match with Gym3**) |
| `06 02` | var | **SendSetting** | Network + DeviceType + ClubLogo | Update sensor settings (**Live ACK `0A` verified ✅**) |
| `06 05` | 11 B | **SetCommod** | `CommodNumber(2B BE)` | Assign / trigger locker number |
| `06 06` | 9 B | **DeleteAllCommod** | *(none)* | Clear all lockers on sensor |
| `07 02` | 13 B | **AssignCards** | `CardId(4B BE)` | Assign card operation |
| `07 03` | 13 B | **EmptyTag** | `CardId(4B BE)` | Clear tag |
| `07 04` | 13 B | **SendSettle** | `CardId(4B BE)` | Settle / release card |
| `07 05` | 10 B | **SendNoOperation** | `SoftwareMessage(1B)` | Display an error/status message on LCD (e.g. `0x21` = AccessDenied) |
| `07 08` | 9 B | **WaitForRegister** | *(none)* | Put sensor into wait-for-register state |
| `0A 01` | 13 B | **SetFirstFinger** | `CardId(4B BE)` | Start **Fingerprint Enroll** step 1 (**Live verified ✅**) |
| `0A 02` | 13 B | **SetSecondFinger** | `CardId(4B BE)` | Start **Fingerprint Enroll** step 2 |
| `0A 03` | 9 B | **DeleteAllFinger** | *(none)* | Wipe all fingerprint templates from sensor flash |
| `0A 04` | 15 B | **DeleteFingerById** | `CardId(4B BE) FingerId(2B BE)` | **Delete** a single fingerprint slot (enables Smart Cache Sync!) |
| `0A 05` | 513 B | **SetFinger** | `CardId(4B BE) FingerId(2B BE) TemplateData(498B)` | **Upload** a 498-byte fingerprint template from PC DB to sensor flash |
| `0A 06` | 15 B | **ReplaceFinger** | `CardId(4B BE) FingerId(2B BE)` | Replace/overwrite a fingerprint slot on sensor |
| `0A 07` | 11 B | **GetFingerByFingerId** | `FingerId(2B BE)` | **Download/read** a fingerprint template from sensor flash |
| `0C 01` | 16 B | **ChangeCard** | `Reserved(6B) Msg(1B)` | Change card prompt/message |

### Persian LCD Text Encoding (`GetPersianForDevice`)
- The sensor LCD renders 16-character custom-encoded Persian glyphs (`0xF3` / `243` = space padding).
- Example: `"علی تست"` -> `F3 AE EE 9F F3 A2 E2 83 F3 F3 F3 F3 F3 F3 F3 F3`.
- **Important Display Observation:** On the idle standby screen, the company branding (`شرکت نفیس`) is hardcoded in the sensor's firmware and cannot be overwritten over LAN. Custom Persian text (member name, locker number, remaining sessions/days, status messages, and 4-option menus) is displayed dynamically on every scan/command (`05 01`, `05 02`, `05 06`, `07 05`).

### Built-in Sensor LCD Message Codes (`SoftwareMessage`)
`0=Ok`, `4=CreditFinish`, `5=ValidDateFinish`, `6=SessionFinish`, `7=DebitOver`, `8=UnValidSance`, `9=UnValidDay`, `10=NoReasonGotoOperator`, `11=CabinetNotExist`, `12=CreditNotEnough`, `15=Weelcome`, `16=SessionLessThan3`, `17=CreditLessThan5`, `19=DuplicateEnter`, `23=SyncOk`, `24=EndSyncOk`, `25=OkWithShowSession`, `30=OnlyFinger`, `31=OnlyCard`, `32=PleaseWait`, `33=AccessDenied`, `34=FirstEnter`, `35=FirstExit`, `39=ExpierCommod`, `40=InvalidTicet`.

### Known Enums (`Common.EnumStruct`)
- `AuthenticationType`: `0=Both`, `1=Card`, `2=Finger`, `3=Face`
- `DeviceMessage`: `0=None`, `10=Ok`, `11=PacketFail`, `12=NoCard`, `13=OperationFailed`, `66=ShowCommodNumber`, `67=OpenCommod`
- `DeviceType`: `1=Register`, `2=EnterExit`, `3=FullAccess`, `4=FullGate`, `6=SimpleCabinet`, `10=FullCabinet`, ...

## 5. Next Live Hardware Tests
1. **Live Fingerprint Enroll (`0A 01`):** Send `SetFirstFinger` to `192.168.1.60`, scan user's finger on the sensor, and capture the exact **498-byte template response packet** returned by the sensor!
2. **Verify Fingerprint Match (`01 00` with `AuthType=2`):** Tap the newly enrolled finger and confirm the sensor sends `AuthType=2` + `FingerId`.
3. **Start building `xro-gym`:** Modern, fast desktop/web app + SQL Server migration script for all 4,512 members, cards, and fingerprints.
