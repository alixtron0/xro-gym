param(
  [string]$SqlServer = ".",
  [string]$SqlDatabase = "Gym",
  [string]$OutputJson = "$PSScriptRoot\legacy_export.json"
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Query-Sql($sql) {
  $conn = New-Object System.Data.SqlClient.SqlConnection("Server=$SqlServer;Database=$SqlDatabase;Integrated Security=True;")
  $conn.Open()
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = $sql
  $cmd.CommandTimeout = 120
  $dt = New-Object System.Data.DataTable
  $da = New-Object System.Data.SqlClient.SqlDataAdapter($cmd)
  [void]$da.Fill($dt)
  $conn.Close()
  $list = @()
  foreach ($row in $dt.Rows) {
    $obj = @{}
    foreach ($col in $dt.Columns) {
      $val = $row[$col.ColumnName]
      if ($val -is [DBNull]) { $obj[$col.ColumnName] = $null }
      elseif ($val -is [DateTime]) { $obj[$col.ColumnName] = $val.ToString("yyyy-MM-dd") }
      else { $obj[$col.ColumnName] = $val }
    }
    $list += $obj
  }
  return $list
}

Write-Host "Exporting legacy Gym SQL Server database..."
$export = @{
  exported_at = (Get-Date).ToString("o")
  sans = Query-Sql "SELECT Id, Title, Enable FROM Sance"
  plans = Query-Sql "SELECT t.Id, t.Title, t.Price, t.SessionCount, t.DayCount, t.Enable, (SELECT TOP 1 ts.SanceId FROM TariffToSance ts WHERE ts.TariffId = t.Id) AS SanceId FROM Tariff t"
  members = Query-Sql "SELECT Id, FirstName, LastName, MelliCode, Mobile, Tel, Sex, IsBlocked, Enable, Description FROM People WHERE IsDelete = 0"
  cards = Query-Sql "SELECT c.CardNumber, cp.PeopleId, cp.Enable FROM Card c JOIN CardToPeople cp ON cp.CardId = c.Id WHERE cp.Enable = 1"
  fingerprints = Query-Sql "SELECT Id, PeopleId, FingerId, FingerDate, FingerSequenceNumber, Enable FROM PeopleFinger WHERE Enable = 1"
  lockers = Query-Sql "SELECT Number, Valid FROM Commod ORDER BY Number"
  subscriptions = Query-Sql "SELECT TOP 5000 Id, PeopleId, SanceId, TariffId, StartDate, EndDate, RemainSession, TotalPrice, ReceivePrice, Enable FROM Register WHERE Enable = 1 ORDER BY Id DESC"
}

$export | ConvertTo-Json -Depth 6 -Compress | Set-Content -Path $OutputJson -Encoding UTF8
Write-Host "Export complete: $OutputJson"
Write-Host ("Counts -> Members: {0}, Cards: {1}, Fingers: {2}, Lockers: {3}, Active Subs: {4}" -f $export.members.Count, $export.cards.Count, $export.fingerprints.Count, $export.lockers.Count, $export.subscriptions.Count)
