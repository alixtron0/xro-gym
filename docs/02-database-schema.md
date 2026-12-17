# Legacy SQL Server Database Schema (`Gym`)

Database engine: **Microsoft SQL Server (`MSSQLSERVER`)**, database name: `Gym`.

## 1. Key Tables & Row Counts (Snapshot)

| Table | Rows | Purpose |
| :--- | ---: | :--- |
| `People` | 4,512 | Gym members, staff, coaches |
| `Card` | 4,541 | RFID card numbers |
| `CardToPeople` | 4,805 | Assignment of RFID cards to members |
| `PeopleFinger` | 3,602 | Biometric fingerprint templates & slot IDs |
| `SendFinger` | 3,627 | Sync queue of fingerprints to each device |
| `Device` | 6 (2 enabled) | Network/hardware config of gym sensors |
| `Commod` | 42 | Physical gym lockers (کمدها) |
| `CommodAssign` | 12,479 | Locker assignment history |
| `Sance` | 6 | Sessions/shifts (بانوان، آقایان، آزاد، پرسنل، VIP) |
| `SanceTime` | 32 | Weekly schedule per `Sance` |
| `Tariff` | 14 | Membership plans (price, session count, day count) |
| `Register` | 18,099 | Member subscriptions/enrollments |
| `RegisterActivity` | 30,965 | Changes/renewals on subscriptions |
| `Io` | 12,237 | Check-in / check-out log |
| `Document` | 83,830 | Financial ledger & payment records |
| `GymSetting` | 1 | Global gym & device behavior settings |

## 2. Core Migration Tables

### `People`
- `Id` (`int`, PK), `FirstName` (`nvarchar(50)`), `LastName` (`nvarchar(50)`), `FatherName`, `MelliCode` (`nvarchar(20)`), `Sex` (`tinyint`), `Mobile` (`nvarchar(30)`), `Tel`, `BirthDate` (`datetime2`)
- `Image` (`varbinary(max)`) — Member photo
- `RemainCredit` (`bigint`), `RegisterDate` (`datetime2`), `Enable` (`bit`), `IsBlocked` (`bit`), `IsDelete` (`bit`), `Type` (`tinyint`), `IsAdmin` (`bit`)

### `Card` & `CardToPeople`
- `Card`: `Id` (`int`), `CardNumber` (`int`) — Example values: `46251`, `46253`, `46250`, `46249`
- `CardToPeople`: `Id`, `PeopleId` (FK -> `People`), `CardId` (FK -> `Card`), `RegisterDate`, `DecreaseType` (`tinyint`), `Enable` (`bit`), `PhysicalCard` (`bit`)

### `PeopleFinger` & `SendFinger`
- `PeopleFinger`:
  - `Id` (`int`), `PeopleId` (`int`)
  - `FingerId` (`nvarchar(600)`) — Numeric slot ID on the biometric sensor (e.g., `219`, `218`, `217`)
  - `FingerDate` (`nvarchar(max)`) — **Fingerprint template bytes** stored as comma-separated decimal integers (0–255), length ~1,200–1,600 chars (~400–500 bytes), e.g.: `4,23,86,0,185,250,135,233,...`
  - `FingerSequenceNumber` (`tinyint`), `Enable` (`bit`), `DeviceType` (`tinyint`), `RegisterDate`, `Expireddate`
- `SendFinger`:
  - Tracks pushing/deleting templates per device: `PeopleFingerId`, `DeviceId`, `TryCount`, `Sended` (`bit`), `Direction` (`0 = DeleteFinger`, `1 = SendFinger`)

### `Commod` & `CommodAssign`
- `Commod`: 42 lockers (`Id`, `GymId`, `Number` 1..42, `Valid`, `Type` (`1=Normal`, `2=Vip`, ...), `LastAssignedDate`, `Priority`)
- `CommodAssign`: `CommodId`, `PeopleId`, `StartDate`, `EndDate`, `Enable`, `ReleaseType`, `TagNumber`

### `Register`, `Tariff`, `Sance`, `SanceTime`
- `Sance`: 6 groups (`بانوان`, `اقایان`, `ازاد`, `پرسنل`, `vip`)
- `Tariff`: 14 plans with `Title`, `Price`, `SessionCount`, `DayCount`, `Enable`
- `Register`: Active & historical memberships linking `PeopleId`, `SanceId`, `TariffId`, `StartDate`, `EndDate`, `RemainSession`, `TotalPrice`, `ReceivePrice`, `Enable`, `HasCommod`

### `Io` (Entry / Exit Log)
- `PeopleId`, `SanceId`, `CardId`, `CardNumber`, `CommodId`, `RegisterId`, `DeviceId`, `EnterDate`, `ExitDate`, `AutoExitDate`, `RemainEnter`

## 3. Migration Readiness Notes
- All **4,512 members**, **4,541 RFID cards**, and **3,602 fingerprint templates** are stored in plain, readable SQL Server tables with **no encryption** on `CardNumber` or `PeopleFinger.FingerDate`.
- Because `FingerDate` holds the raw comma-separated byte array of every fingerprint template and `FingerId` holds its sensor slot ID, we can migrate 100% of existing members, cards, and fingerprints into our new database (SQLite / PostgreSQL) and re-sync or keep them working seamlessly with the existing sensors!
