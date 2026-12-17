use crate::backup::perform_backup;
use crate::db::{hash_password, DbState};
use crate::models::{BankCard, DeviceConfig, NetworkDiagReport, Plan, Sans};
use crate::protocol::{
    build_delete_finger, build_exit_packet, build_no_operation, build_send_time,
    build_upload_finger,
};
use crate::sensor::SensorHub;
use rusqlite::params;
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::process::Command;
use tauri::State;

#[tauri::command]
pub fn get_all_settings(state: State<'_, DbState>) -> Result<HashMap<String, Value>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT key, value FROM settings")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    let mut map = HashMap::new();
    for item in rows.flatten() {
        let mut val: Value = serde_json::from_str(&item.1).unwrap_or(Value::String(item.1));
        if item.0 == "security" {
            if let Some(obj) = val.as_object_mut() {
                obj.remove("password_hash");
            }
        }
        map.insert(item.0, val);
    }
    Ok(map)
}

#[tauri::command]
pub fn save_setting(state: State<'_, DbState>, key: String, value: Value) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let final_val = if key == "security" {
        let existing_str: String = conn
            .query_row("SELECT value FROM settings WHERE key = 'security'", [], |r| r.get(0))
            .unwrap_or_else(|_| "{}".to_string());
        let existing: Value = serde_json::from_str(&existing_str).unwrap_or_default();
        let mut merged: Map<String, Value> = value.as_object().cloned().unwrap_or_default();
        if let Some(h) = existing.get("password_hash") {
            merged.insert("password_hash".to_string(), h.clone());
        }
        Value::Object(merged)
    } else {
        value
    };

    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, final_val.to_string()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn verify_password(state: State<'_, DbState>, password: String) -> Result<bool, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let sec_str: String = conn
        .query_row("SELECT value FROM settings WHERE key = 'security'", [], |r| r.get(0))
        .unwrap_or_else(|_| "{}".to_string());
    let sec: Value = serde_json::from_str(&sec_str).unwrap_or_default();
    let stored = sec["password_hash"].as_str().unwrap_or("");
    Ok(stored == hash_password(&password))
}

#[tauri::command]
pub fn change_password(
    state: State<'_, DbState>,
    old_password: String,
    new_password: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let sec_str: String = conn
        .query_row("SELECT value FROM settings WHERE key = 'security'", [], |r| r.get(0))
        .unwrap_or_else(|_| "{}".to_string());
    let mut sec: Value = serde_json::from_str(&sec_str).unwrap_or_default();
    let stored = sec["password_hash"].as_str().unwrap_or("");
    if stored != hash_password(&old_password) {
        return Err("رمز عبور فعلی اشتباه است".to_string());
    }
    if new_password.trim().len() < 3 {
        return Err("رمز جدید باید حداقل ۳ کاراکتر باشد".to_string());
    }
    sec["password_hash"] = Value::String(hash_password(new_password.trim()));
    conn.execute(
        "UPDATE settings SET value = ?1 WHERE key = 'security'",
        params![sec.to_string()],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_sans(state: State<'_, DbState>) -> Result<Vec<Sans>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, title, start_time, end_time, COALESCE(thu_start_time,''), COALESCE(thu_end_time,''), allowed_gender, cross_entry_mode, allowed_other_sans_ids, is_active FROM sans ORDER BY id ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            let ids_str: String = r.get(8)?;
            let ids: Vec<i64> = serde_json::from_str(&ids_str).unwrap_or_default();
            Ok(Sans {
                id: r.get(0)?,
                title: r.get(1)?,
                start_time: r.get(2)?,
                end_time: r.get(3)?,
                thu_start_time: r.get(4)?,
                thu_end_time: r.get(5)?,
                allowed_gender: r.get(6)?,
                cross_entry_mode: r.get(7)?,
                allowed_other_sans_ids: ids,
                is_active: r.get::<_, i64>(9)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub fn save_sans(state: State<'_, DbState>, sans: Sans) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let ids_json = serde_json::to_string(&sans.allowed_other_sans_ids).unwrap_or_else(|_| "[]".to_string());
    if sans.id > 0 {
        conn.execute(
            "UPDATE sans SET title=?1, start_time=?2, end_time=?3, thu_start_time=?4, thu_end_time=?5, allowed_gender=?6, cross_entry_mode=?7, allowed_other_sans_ids=?8, is_active=?9 WHERE id=?10",
            params![sans.title, sans.start_time, sans.end_time, sans.thu_start_time, sans.thu_end_time, sans.allowed_gender, sans.cross_entry_mode, ids_json, if sans.is_active { 1 } else { 0 }, sans.id],
        )
        .map_err(|e| e.to_string())?;
        Ok(sans.id)
    } else {
        conn.execute(
            "INSERT INTO sans (title, start_time, end_time, thu_start_time, thu_end_time, allowed_gender, cross_entry_mode, allowed_other_sans_ids, is_active) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,1)",
            params![sans.title, sans.start_time, sans.end_time, sans.thu_start_time, sans.thu_end_time, sans.allowed_gender, sans.cross_entry_mode, ids_json],
        )
        .map_err(|e| e.to_string())?;
        Ok(conn.last_insert_rowid())
    }
}

#[tauri::command]
pub fn delete_sans(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let in_use: i64 = conn
        .query_row("SELECT COUNT(*) FROM subscriptions WHERE sans_id = ?1", params![id], |r| r.get(0))
        .unwrap_or(0);
    if in_use > 0 {
        conn.execute("UPDATE sans SET is_active = 0 WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
    } else {
        let _ = conn.execute("DELETE FROM plans WHERE sans_id = ?1", params![id]);
        conn.execute("DELETE FROM sans WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn list_plans(state: State<'_, DbState>) -> Result<Vec<Plan>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT p.id, p.title, p.sans_id, COALESCE(s.title, ''), p.session_count, p.duration_days, p.price, p.is_active
             FROM plans p LEFT JOIN sans s ON s.id = p.sans_id ORDER BY p.id ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Plan {
                id: r.get(0)?,
                title: r.get(1)?,
                sans_id: r.get(2)?,
                sans_title: r.get(3)?,
                session_count: r.get(4)?,
                duration_days: r.get(5)?,
                price: r.get(6)?,
                is_active: r.get::<_, i64>(7)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub fn save_plan(state: State<'_, DbState>, plan: Plan) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    if plan.id > 0 {
        conn.execute(
            "UPDATE plans SET title=?1, sans_id=?2, session_count=?3, duration_days=?4, price=?5, is_active=?6 WHERE id=?7",
            params![plan.title, plan.sans_id, plan.session_count, plan.duration_days, plan.price, if plan.is_active { 1 } else { 0 }, plan.id],
        )
        .map_err(|e| e.to_string())?;
        Ok(plan.id)
    } else {
        conn.execute(
            "INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES (?1,?2,?3,?4,?5,1)",
            params![plan.title, plan.sans_id, plan.session_count, plan.duration_days, plan.price],
        )
        .map_err(|e| e.to_string())?;
        Ok(conn.last_insert_rowid())
    }
}

#[tauri::command]
pub fn delete_plan(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let in_use: i64 = conn
        .query_row("SELECT COUNT(*) FROM subscriptions WHERE plan_id = ?1", params![id], |r| r.get(0))
        .unwrap_or(0);
    if in_use > 0 {
        conn.execute("UPDATE plans SET is_active = 0 WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
    } else {
        conn.execute("DELETE FROM plans WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn list_devices(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
) -> Result<Vec<DeviceConfig>, String> {
    let connected = hub.connected_ips().await;
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, title, ip, port, role, is_enabled FROM devices ORDER BY id ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            let ip: String = r.get(2)?;
            let is_conn = connected.contains(&ip);
            Ok(DeviceConfig {
                id: r.get(0)?,
                title: r.get(1)?,
                ip,
                port: r.get(3)?,
                role: r.get(4)?,
                is_enabled: r.get::<_, i64>(5)? != 0,
                connected: is_conn,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut list: Vec<DeviceConfig> = rows.flatten().collect();
    // Also surface any newly connected sensor IP not yet saved in DB
    let mut next_id = 100i64;
    for cip in &connected {
        if !list.iter().any(|d| d.ip == *cip) {
            list.push(DeviceConfig {
                id: next_id,
                title: format!("سنسور جدید ({cip})"),
                ip: cip.clone(),
                port: 1500,
                role: "entrance".to_string(),
                is_enabled: true,
                connected: true,
            });
            next_id += 1;
        }
    }
    Ok(list)
}

#[tauri::command]
pub fn save_device(state: State<'_, DbState>, device: DeviceConfig) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO devices (id, title, ip, port, role, is_enabled) VALUES (?1,?2,?3,?4,?5,?6)
         ON CONFLICT(id) DO UPDATE SET title=excluded.title, ip=excluded.ip, port=excluded.port, role=excluded.role, is_enabled=excluded.is_enabled",
        params![device.id, device.title, device.ip, device.port, device.role, if device.is_enabled { 1 } else { 0 }],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_device(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM devices WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn trigger_backup(state: State<'_, DbState>) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    perform_backup(&conn, &state.db_path)
}

#[tauri::command]
pub async fn test_sensor_beep(
    hub: State<'_, SensorHub>,
    device_id: i64,
    ip: String,
) -> Result<String, String> {
    let pkt = build_exit_packet(device_id as u16, 46282, 1, "تست اتصال");
    hub.send_to_ip(&ip, pkt).await?;
    Ok(format!("پکت تست به {ip} ارسال شد"))
}

#[tauri::command]
pub async fn push_cloud_sync(state: State<'_, DbState>) -> Result<String, String> {
    let (url, api_key, payload) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let sync_str: String = conn
            .query_row("SELECT value FROM settings WHERE key = 'sync'", [], |r| r.get(0))
            .unwrap_or_else(|_| "{}".to_string());
        let cfg: Value = serde_json::from_str(&sync_str).unwrap_or_default();
        let url = cfg["server_url"].as_str().unwrap_or("").trim().to_string();
        let api_key = cfg["api_key"].as_str().unwrap_or("").trim().to_string();
        if url.is_empty() {
            return Err("آدرس وب‌سرور همگام‌سازی در تنظیمات وارد نشده است".to_string());
        }
        let members_cnt: i64 = conn.query_row("SELECT COUNT(*) FROM members", [], |r| r.get(0)).unwrap_or(0);
        let today_tx: i64 = conn.query_row("SELECT COALESCE(SUM(paid_total),0) FROM transactions WHERE tx_date = date('now','localtime')", [], |r| r.get(0)).unwrap_or(0);
        let inside_cnt: i64 = conn.query_row("SELECT COUNT(*) FROM checkins WHERE status = 'inside' AND checkin_date = date('now','localtime')", [], |r| r.get(0)).unwrap_or(0);
        let payload = serde_json::json!({
            "timestamp": chrono::Local::now().to_rfc3339(),
            "stats": {
                "total_members": members_cnt,
                "today_revenue": today_tx,
                "currently_inside": inside_cnt
            }
        });
        (url, api_key, payload)
    };

    let client = reqwest::Client::new();
    let endpoint = format!("{}/api/sync/push", url.trim_end_matches('/'));
    let res = client
        .post(&endpoint)
        .header("x-api-key", api_key)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("خطا در اتصال به سرور: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("سرور پاسخ خطا داد: {}", res.status()));
    }

    let now_str = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    if let Ok(conn) = state.conn.lock() {
        if let Ok(s) = conn.query_row("SELECT value FROM settings WHERE key = 'sync'", [], |r| r.get::<_, String>(0)) {
            if let Ok(mut v) = serde_json::from_str::<Value>(&s) {
                v["last_sync_at"] = Value::String(now_str.clone());
                let _ = conn.execute("UPDATE settings SET value = ?1 WHERE key = 'sync'", params![v.to_string()]);
            }
        }
    }
    Ok(format!("همگام‌سازی با موفقیت انجام شد ({now_str})"))
}

#[tauri::command]
pub fn list_bank_cards(state: State<'_, DbState>) -> Result<Vec<BankCard>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare("SELECT id, name FROM bank_cards ORDER BY id ASC").map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok(BankCard { id: r.get(0)?, name: r.get(1)? }))
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub fn save_bank_card(state: State<'_, DbState>, name: String) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let clean = name.trim();
    if clean.is_empty() {
        return Err("نام کارت نمی‌تواند خالی باشد".to_string());
    }
    conn.execute("INSERT OR IGNORE INTO bank_cards (name) VALUES (?1)", params![clean])
        .map_err(|e| e.to_string())?;
    Ok(conn.last_insert_rowid())
}

#[tauri::command]
pub fn update_bank_card(state: State<'_, DbState>, id: i64, name: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let clean = name.trim();
    if clean.is_empty() {
        return Err("نام کارت نمی‌تواند خالی باشد".to_string());
    }
    conn.execute("UPDATE bank_cards SET name = ?1 WHERE id = ?2", params![clean, id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_bank_card(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM bank_cards WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn diagnose_network(hub: State<'_, SensorHub>) -> Result<NetworkDiagReport, String> {
    let connected_sensors = hub.connected_ips().await;
    let out = Command::new("powershell")
        .args(["-NoProfile", "-Command", "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' }).IPAddress"])
        .output()
        .map_err(|e| format!("Network check error: {e}"))?;
    let local_ips: Vec<String> = String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let has_sensor_subnet = local_ips.iter().any(|ip| ip.starts_with("192.168.1."));

    let arp_out = Command::new("arp").arg("-a").output().ok();
    let mut discovered_ips = Vec::new();
    if let Some(a) = arp_out {
        for line in String::from_utf8_lossy(&a.stdout).lines() {
            if line.to_lowercase().contains("9c-a5-25") {
                if let Some(ip) = line.split_whitespace().next() {
                    discovered_ips.push(ip.to_string());
                }
            }
        }
    }
    for c in &connected_sensors {
        if !discovered_ips.contains(c) {
            discovered_ips.push(c.clone());
        }
    }

    let mut issues = Vec::new();
    if !has_sensor_subnet {
        issues.push("کارت شبکه کامپیوتر آدرس 192.168.1.100 را ندارد — سنسورها نمی‌توانند وصل شوند (دکمه تنظیم خودکار شبکه را بزنید).".to_string());
    }
    if connected_sensors.is_empty() {
        issues.push("هیچ سنسوری به پورت 12345 متصل نیست؛ کابل شبکه سنسور، سوئیچ و برق دستگاه را بررسی کنید.".to_string());
    }

    Ok(NetworkDiagReport {
        local_ips,
        has_sensor_subnet,
        tcp_port_listening: true,
        connected_sensors,
        discovered_ips,
        ok: issues.is_empty(),
        issues,
    })
}

#[tauri::command]
pub fn auto_fix_network() -> Result<String, String> {
    let script = r#"
$iface = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } | Select-Object -First 1)
if (-not $iface) { throw 'کارت شبکه فعال پیدا نشد' }
$alias = $iface.InterfaceAlias
$curIp = $iface.IPv4Address[0].IPAddress
$gw = $iface.IPv4DefaultGateway[0].NextHop
$dns = if ($iface.DNSServer.ServerAddresses.Count -gt 0) { $iface.DNSServer.ServerAddresses[0] } else { $gw }
netsh interface ip set address name="$alias" source=static addr=$curIp mask=255.255.255.0 gateway=$gw gwmetric=1 | Out-Null
netsh interface ip add address name="$alias" addr=192.168.1.100 mask=255.255.255.0 | Out-Null
netsh interface ip set dns name="$alias" source=static addr=$dns | Out-Null
Write-Output "آدرس 192.168.1.100 با موفقیت روی $alias تنظیم شد"
"#;
    let out = Command::new("powershell")
        .args(["-NoProfile", "-Command", script])
        .output()
        .map_err(|e| format!("خطا در اجرای تنظیم خودکار: {e}"))?;
    if !out.status.success() {
        return Err(format!(
            "تنظیم IP نیازمند اجرای برنامه با دسترسی Administrator است: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[tauri::command]
pub fn apply_template(
    state: State<'_, DbState>,
    template_id: String,
    gym_name: String,
) -> Result<String, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let clean_name = if gym_name.trim().is_empty() {
        "باشگاه XRO"
    } else {
        gym_name.trim()
    };
    let _ = conn.execute(
        "INSERT INTO settings (key, value) VALUES ('gym', ?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![serde_json::json!({ "gym_name": clean_name }).to_string()],
    );

    if template_id == "style" {
        let _ = conn.execute(
            "INSERT INTO settings (key, value) VALUES ('gym', ?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            params![serde_json::json!({ "gym_name": "استایل" }).to_string()],
        );
        let _ = conn.execute(
            "INSERT INTO settings (key, value) VALUES ('prices', ?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            params![serde_json::json!({ "drop_in_price": 350000, "card_price": 80000, "program_price": 1000000 }).to_string()],
        );
        // Set password to 8787
        let sec_str: String = conn
            .query_row("SELECT value FROM settings WHERE key = 'security'", [], |r| r.get(0))
            .unwrap_or_else(|_| "{}".to_string());
        let mut sec: Value = serde_json::from_str(&sec_str).unwrap_or_default();
        sec["password_hash"] = Value::String(hash_password("8787"));
        let _ = conn.execute("UPDATE settings SET value = ?1 WHERE key = 'security'", params![sec.to_string()]);

        let _ = conn.execute("UPDATE plans SET is_active = 0", []);
        let _ = conn.execute("UPDATE sans SET is_active = 0", []);

        let _ = conn.execute(
            "INSERT INTO sans (title, start_time, end_time, thu_start_time, thu_end_time, allowed_gender, cross_entry_mode, allowed_other_sans_ids, is_active)
             VALUES ('بانوان صبح', '08:00', '14:00', '08:00', '14:00', 'female', 'same_only', '[]', 1)",
            [],
        );
        let s_sobh = conn.last_insert_rowid();

        let _ = conn.execute(
            "INSERT INTO sans (title, start_time, end_time, thu_start_time, thu_end_time, allowed_gender, cross_entry_mode, allowed_other_sans_ids, is_active)
             VALUES ('بانوان عصر', '14:00', '18:45', '14:00', '18:30', 'female', 'custom', ?1, 1)",
            params![format!("[{s_sobh}]")],
        );
        let s_asr = conn.last_insert_rowid();

        let _ = conn.execute(
            "INSERT INTO sans (title, start_time, end_time, thu_start_time, thu_end_time, allowed_gender, cross_entry_mode, allowed_other_sans_ids, is_active)
             VALUES ('آقایان', '18:45', '23:00', '18:30', '23:00', 'male', 'same_only', '[]', 1)",
            [],
        );
        let s_mard = conn.last_insert_rowid();

        let sobh_plans = [
            ("۸ جلسه صبح", 8, 30, 1_300_000),
            ("۱۲ جلسه صبح", 12, 30, 1_600_000),
            ("۱۶ جلسه صبح", 16, 30, 1_900_000),
            ("۲۰ جلسه صبح", 20, 30, 2_200_000),
            ("۲۴ جلسه صبح", 24, 30, 2_500_000),
            ("تمرین خصوصی (مربی اختصاصی)", 12, 30, 7_000_000),
        ];
        for (t, sc, d, p) in sobh_plans {
            let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES (?1,?2,?3,?4,?5,1)", params![t, s_sobh, sc, d, p]);
        }

        let asr_plans = [
            ("۸ جلسه عصر", 8, 30, 1_550_000),
            ("۱۲ جلسه عصر", 12, 30, 1_850_000),
            ("۱۶ جلسه عصر", 16, 30, 2_150_000),
            ("۲۰ جلسه عصر", 20, 30, 2_450_000),
            ("۲۴ جلسه عصر", 24, 30, 2_750_000),
            ("تمرین خصوصی (مربی اختصاصی)", 12, 30, 7_000_000),
        ];
        for (t, sc, d, p) in asr_plans {
            let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES (?1,?2,?3,?4,?5,1)", params![t, s_asr, sc, d, p]);
        }

        let mard_plans = [
            ("۸ جلسه آقایان", 8, 30, 1_300_000),
            ("۱۲ جلسه آقایان", 12, 30, 1_600_000),
            ("۱۶ جلسه آقایان", 16, 30, 1_900_000),
            ("۲۰ جلسه آقایان", 20, 30, 2_200_000),
            ("۲۴ جلسه آقایان", 24, 30, 2_500_000),
            ("تمرین خصوصی (مربی اختصاصی)", 12, 30, 7_000_000),
        ];
        for (t, sc, d, p) in mard_plans {
            let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES (?1,?2,?3,?4,?5,1)", params![t, s_mard, sc, d, p]);
        }

        // Two migration plans (hidden from new registration dropdown, preserved for migrated users until renewal)
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES ('انتقالی بانوان', ?1, 0, 30, 0, 0)", params![s_asr]);
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES ('انتقالی آقایان', ?1, 0, 30, 0, 0)", params![s_mard]);

        return Ok("قالب اختصاصی «باشگاه استایل» با تمام تعرفه‌ها و رمز 8787 فعال شد".to_string());
    } else if template_id == "two_sans" {
        let _ = conn.execute("DELETE FROM plans", []);
        let _ = conn.execute("DELETE FROM sans", []);
        let _ = conn.execute("INSERT INTO sans (title, start_time, end_time, allowed_gender, cross_entry_mode) VALUES ('بانوان صبح', '07:30', '13:30', 'female', 'same_only')", []);
        let s1 = conn.last_insert_rowid();
        let _ = conn.execute("INSERT INTO sans (title, start_time, end_time, allowed_gender, cross_entry_mode) VALUES ('آقایان عصر', '14:00', '23:00', 'male', 'same_only')", []);
        let s2 = conn.last_insert_rowid();
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price) VALUES ('۱۲ جلسه بانوان', ?1, 12, 30, 800000)", params![s1]);
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price) VALUES ('۱۶ جلسه بانوان', ?1, 16, 30, 1000000)", params![s1]);
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price) VALUES ('۱۲ جلسه آقایان', ?1, 12, 30, 900000)", params![s2]);
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price) VALUES ('۲۶ جلسه آقایان', ?1, 26, 30, 1300000)", params![s2]);
    } else if template_id == "single_sans" {
        let _ = conn.execute("DELETE FROM plans", []);
        let _ = conn.execute("DELETE FROM sans", []);
        let _ = conn.execute("INSERT INTO sans (title, start_time, end_time, allowed_gender, cross_entry_mode) VALUES ('سانس آزاد', '07:00', '23:00', 'both', 'all')", []);
        let s1 = conn.last_insert_rowid();
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price) VALUES ('۱۲ جلسه ماهانه', ?1, 12, 30, 850000)", params![s1]);
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price) VALUES ('هر روز ماهانه', ?1, 26, 30, 1250000)", params![s1]);
    }
    Ok(format!("قالب برای «{clean_name}» با موفقیت اعمال شد"))
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct SetupStepResult {
    pub title: String,
    pub ok: bool,
    pub detail: String,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct GymSetupReport {
    pub all_ok: bool,
    pub steps: Vec<SetupStepResult>,
}

#[tauri::command]
pub async fn gym_arrival_setup(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
) -> Result<GymSetupReport, String> {
    let mut steps: Vec<SetupStepResult> = Vec::new();

    // Step 1: Check & auto-configure 192.168.1.100 + firewall port 12345
    let ps_net = r#"
$hasIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -eq '192.168.1.100' }).Count -gt 0
if (-not $hasIp) {
  $if = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and $_.Name -notmatch 'Loopback|vEthernet' } | Select-Object -First 1
  if ($if) {
    New-NetIPAddress -InterfaceIndex $if.ifIndex -IPAddress 192.168.1.100 -PrefixLength 24 -SkipAsSource $true -ErrorAction Stop | Out-Null
    Write-Output "IP_ADDED:$($if.Name)"
  } else {
    Write-Error "کارت شبکه فعال یافت نشد"
    exit 1
  }
} else {
  Write-Output "IP_OK"
}
$fw = Get-NetFirewallRule -DisplayName 'XRO-GYM Sensor TCP 12345' -ErrorAction SilentlyContinue
if (-not $fw) {
  New-NetFirewallRule -DisplayName 'XRO-GYM Sensor TCP 12345' -Direction Inbound -Protocol TCP -LocalPort 12345 -Action Allow -ErrorAction SilentlyContinue | Out-Null
}
"#;
    let net_out = Command::new("powershell")
        .args(["-NoProfile", "-Command", ps_net])
        .output();
    match net_out {
        Ok(o) if o.status.success() => {
            let txt = String::from_utf8_lossy(&o.stdout).trim().to_string();
            let msg = if txt.contains("IP_ADDED:") {
                format!(
                    "آی‌پی 192.168.1.100 روی کارت شبکه تنظیم و پورت 12345 باز شد ({})",
                    txt.replace("IP_ADDED:", "")
                )
            } else {
                "آی‌پی 192.168.1.100 و فایروال پورت 12345 آماده است".to_string()
            };
            steps.push(SetupStepResult {
                title: "تنظیم شبکه و فایروال".to_string(),
                ok: true,
                detail: msg,
            });
        }
        Ok(o) => {
            let err = String::from_utf8_lossy(&o.stderr).trim().to_string();
            steps.push(SetupStepResult {
                title: "تنظیم شبکه و فایروال".to_string(),
                ok: false,
                detail: if err.is_empty() {
                    "نیاز به اجرای برنامه با دسترسی Administrator".to_string()
                } else {
                    err
                },
            });
        }
        Err(e) => {
            steps.push(SetupStepResult {
                title: "تنظیم شبکه و فایروال".to_string(),
                ok: false,
                detail: format!("خطا در اجرای دستور شبکه: {e}"),
            });
        }
    }

    // Step 2: Check enabled sensors (TCP connected + ping fallback)
    let devices: Vec<(i64, String, String, String)> = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT id, title, ip, role FROM devices WHERE is_enabled = 1 ORDER BY id ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        rows
    };

    let connected = hub.connected_ips().await;
    let mut connected_devs: Vec<(i64, String, String, String)> = Vec::new();
    for (did, title, ip, role) in &devices {
        let role_fa = if role == "entrance" { "ورودی" } else { "کمد" };
        if connected.contains(ip) {
            connected_devs.push((*did, title.clone(), ip.clone(), role.clone()));
            steps.push(SetupStepResult {
                title: format!("سنسور {role_fa} ({ip})"),
                ok: true,
                detail: format!("«{title}» به سرور TCP متصل و آماده است"),
            });
        } else {
            let ping_ok = Command::new("ping")
                .args(["-n", "1", "-w", "600", ip])
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false);
            let detail = if ping_ok {
                format!("پینگ {ip} برقرار است اما هنوز به پورت 12345 وصل نشده؛ ۱۰ ثانیه صبر کنید یا سنسور را ریستارت کنید")
            } else {
                format!("سنسور {ip} پاسخ پینگ نمی‌دهد؛ کابل شبکه، سوییچ یا برق دستگاه را بررسی کنید")
            };
            steps.push(SetupStepResult {
                title: format!("سنسور {role_fa} ({ip})"),
                ok: false,
                detail,
            });
        }
    }

    // Step 3: Sync clock & handshake on all connected sensors
    if connected_devs.is_empty() {
        steps.push(SetupStepResult {
            title: "تنظیم ساعت و همگام‌سازی سنسورها".to_string(),
            ok: false,
            detail: "هیچ سنسوری متصل نیست؛ پس از اتصال سنسورها دوباره کلیک کنید".to_string(),
        });
    } else {
        for (did, _, ip, _) in &connected_devs {
            let _ = hub.send_to_ip(ip, build_send_time(*did as u16)).await;
            tokio::time::sleep(std::time::Duration::from_millis(450)).await;
            let _ = hub.send_to_ip(ip, build_no_operation(*did as u16, 23)).await;
            tokio::time::sleep(std::time::Duration::from_millis(450)).await;
            let _ = hub.send_to_ip(ip, build_no_operation(*did as u16, 24)).await;
        }
        steps.push(SetupStepResult {
            title: "تنظیم ساعت و همگام‌سازی اولیه".to_string(),
            ok: true,
            detail: format!("ساعت و پیام آماده به کار روی {} سنسور ارسال شد", connected_devs.len()),
        });

        // Step 4: Sync active unsynced fingerprints to connected sensors
        let to_sync: Vec<(i64, i64, i64, Vec<u8>)> = {
            let conn = state.conn.lock().map_err(|e| e.to_string())?;
            let today = crate::commands::today_str();
            let mut stmt = conn
                .prepare(
                    "SELECT f.id, f.slot_id, f.card_ref, f.template FROM fingerprints f
                     WHERE f.is_active = 1 AND (f.synced_entrance = 0 OR f.synced_locker = 0)
                     AND EXISTS (
                       SELECT 1 FROM subscriptions s WHERE s.member_id = f.member_id AND s.end_date >= ?1 AND s.remaining_sessions > 0
                     ) LIMIT 100",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![today], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
                .map_err(|e| e.to_string())?
                .flatten()
                .collect();
            rows
        };

        let mut synced_cnt = 0usize;
        for (fp_id, slot, card_ref, tpl) in to_sync {
            let mut sent_any = false;
            for (did, _, ip, _) in &connected_devs {
                let pkt = build_upload_finger(*did as u16, card_ref as u32, slot as u16, &tpl);
                if hub.send_to_ip(ip, pkt).await.is_ok() {
                    sent_any = true;
                }
            }
            if sent_any {
                tokio::time::sleep(std::time::Duration::from_millis(550)).await;
                if let Ok(conn) = state.conn.lock() {
                    let _ = conn.execute(
                        "UPDATE fingerprints SET synced_entrance = 1, synced_locker = 1 WHERE id = ?1",
                        params![fp_id],
                    );
                }
                synced_cnt += 1;
            }
        }
        steps.push(SetupStepResult {
            title: "همگام‌سازی اثر انگشت اعضا".to_string(),
            ok: true,
            detail: if synced_cnt == 0 {
                "همه اثر انگشت‌های فعال از قبل همگام‌سازی شده‌اند".to_string()
            } else {
                format!("{synced_cnt} اثر انگشت فعال به سنسورهای متصل ارسال شد")
            },
        });
    }

    let all_ok = steps.iter().all(|s| s.ok);
    Ok(GymSetupReport { all_ok, steps })
}

#[tauri::command]
pub async fn optimize_sensor_fingerprints(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
) -> Result<String, String> {
    let (to_delete, to_upload, devices) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let cutoff = (chrono::Local::now().date_naive() - chrono::Duration::days(60))
            .format("%Y-%m-%d")
            .to_string();

        // Inactive members (no active subscription in last 60 days) still marked synced on sensors
        let mut del_stmt = conn
            .prepare(
                "SELECT f.id, f.slot_id, f.card_ref FROM fingerprints f
                 WHERE f.is_active = 1 AND (f.synced_entrance = 1 OR f.synced_locker = 1)
                 AND NOT EXISTS (
                   SELECT 1 FROM subscriptions s WHERE s.member_id = f.member_id AND s.end_date >= ?1
                 ) LIMIT 100",
            )
            .map_err(|e| e.to_string())?;
        let del_list: Vec<(i64, i64, i64)> = del_stmt
            .query_map(params![cutoff], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();

        // Active members whose templates are not yet synced to sensors
        let mut up_stmt = conn
            .prepare(
                "SELECT f.id, f.slot_id, f.card_ref, f.template FROM fingerprints f
                 WHERE f.is_active = 1 AND (f.synced_entrance = 0 OR f.synced_locker = 0)
                 AND EXISTS (
                   SELECT 1 FROM subscriptions s WHERE s.member_id = f.member_id AND s.end_date >= ?1 AND s.remaining_sessions > 0
                 ) LIMIT 100",
            )
            .map_err(|e| e.to_string())?;
        let up_list: Vec<(i64, i64, i64, Vec<u8>)> = up_stmt
            .query_map(params![cutoff], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();

        let mut dstmt = conn
            .prepare("SELECT id, ip FROM devices WHERE is_enabled = 1")
            .map_err(|e| e.to_string())?;
        let devs: Vec<(i64, String)> = dstmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();

        (del_list, up_list, devs)
    };

    let mut removed = 0;
    let mut uploaded = 0;

    for (fp_id, slot, card_ref) in to_delete {
        for (did, dip) in &devices {
            let pkt = build_delete_finger(*did as u16, card_ref as u32, slot as u16);
            let _ = hub.send_to_ip(dip, pkt).await;
        }
        tokio::time::sleep(std::time::Duration::from_millis(550)).await;
        if let Ok(conn) = state.conn.lock() {
            let _ = conn.execute(
                "UPDATE fingerprints SET synced_entrance = 0, synced_locker = 0 WHERE id = ?1",
                params![fp_id],
            );
        }
        removed += 1;
    }

    for (fp_id, slot, card_ref, tpl) in to_upload {
        for (did, dip) in &devices {
            let pkt = build_upload_finger(*did as u16, card_ref as u32, slot as u16, &tpl);
            let _ = hub.send_to_ip(dip, pkt).await;
        }
        tokio::time::sleep(std::time::Duration::from_millis(550)).await;
        if let Ok(conn) = state.conn.lock() {
            let _ = conn.execute(
                "UPDATE fingerprints SET synced_entrance = 1, synced_locker = 1 WHERE id = ?1",
                params![fp_id],
            );
        }
        uploaded += 1;
    }

    Ok(format!(
        "بهینه‌سازی حافظه سنسور انجام شد: {removed} اثرانگشت قدیمی پاک و {uploaded} عضو فعال همگام‌سازی شد"
    ))
}
