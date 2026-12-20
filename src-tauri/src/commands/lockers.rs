use crate::commands::{add_audit_log, now_time_str};
use crate::db::DbState;
use crate::models::Locker;
use crate::protocol::build_request_commod_packet;
use crate::sensor::SensorHub;
use rusqlite::params;
use std::time::Duration;
use tauri::State;

#[tauri::command]
pub fn list_lockers(state: State<'_, DbState>) -> Result<Vec<Locker>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT l.id, l.number, l.status, l.current_member_id,
                    COALESCE(m.first_name || ' ' || m.last_name, ''),
                    COALESCE(l.current_guest_name, ''), l.assigned_at, COALESCE(l.note, '')
             FROM lockers l
             LEFT JOIN members m ON m.id = l.current_member_id
             ORDER BY l.number ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(Locker {
                id: r.get(0)?,
                number: r.get(1)?,
                status: r.get(2)?,
                current_member_id: r.get(3)?,
                current_member_name: r.get(4)?,
                current_guest_name: r.get(5)?,
                assigned_at: r.get(6)?,
                note: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub fn update_locker_status(
    state: State<'_, DbState>,
    number: i64,
    status: String,
    note: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    if status == "free" {
        // Also automatically check out any user currently inside holding this locker
        let _ = conn.execute(
            "UPDATE checkins SET exit_time = ?1, status = 'exited' WHERE checkin_date >= ?2 AND locker_number = ?3 AND status = 'inside'",
            params![now_time_str(), &state.session_date, number],
        );
        conn.execute(
            "UPDATE lockers SET status = 'free', current_member_id = NULL, current_guest_name = '', note = ?1, last_released_at = datetime('now','localtime') WHERE number = ?2",
            params![note, number],
        )
        .map_err(|e| e.to_string())?;
    } else {
        conn.execute(
            "UPDATE lockers SET status = ?1, note = ?2 WHERE number = ?3",
            params![status, note, number],
        )
        .map_err(|e| e.to_string())?;
    }
    let desc = format!("تغییر وضعیت کمد {number} به «{status}»");
    add_audit_log(&conn, "manual_locker", None, "", &desc, "اپراتور");
    Ok(())
}

#[tauri::command]
pub fn resize_lockers(state: State<'_, DbState>, total: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let count = total.clamp(1, 500);
    for n in 1..=count {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO lockers (number, status) VALUES (?1, 'free')",
            params![n],
        );
    }
    let _ = conn.execute(
        "DELETE FROM lockers WHERE number > ?1 AND status != 'occupied'",
        params![count],
    );
    Ok(())
}

#[tauri::command]
pub async fn open_locker(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    number: i64,
) -> Result<String, String> {
    let (dev_id, dev_ip) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let dev: (i64, String) = conn
            .query_row(
                "SELECT id, ip FROM devices WHERE role = 'locker' AND is_enabled = 1 LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .or_else(|_| {
                conn.query_row(
                    "SELECT id, ip FROM devices WHERE is_enabled = 1 LIMIT 1",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
            })
            .unwrap_or((4, "192.168.1.70".to_string()));
        let desc = format!("باز کردن دستی کمد شماره {number}");
        add_audit_log(&conn, "manual_locker", None, "", &desc, "اپراتور");
        dev
    };

    let pkt = build_request_commod_packet(dev_id as u16, number as u16, 100_000_000, 0);
    hub.send_locker_command(&dev_ip, pkt).await?;
    Ok(format!("فرمان باز کردن کمد {number} ارسال شد"))
}

#[tauri::command]
pub fn bulk_release_lockers(state: State<'_, DbState>, numbers: Vec<i64>) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let now_t = now_time_str();
    let mut count = 0;
    for num in &numbers {
        let _ = conn.execute(
            "UPDATE checkins SET exit_time = ?1, status = 'exited' WHERE checkin_date >= ?2 AND locker_number = ?3 AND status = 'inside'",
            params![now_t, &state.session_date, num],
        );
        let _ = conn.execute(
            "UPDATE lockers SET status = 'free', current_member_id = NULL, current_guest_name = '', last_released_at = datetime('now','localtime') WHERE number = ?1 AND status = 'occupied'",
            params![num],
        );
        count += 1;
    }
    let desc = format!("آزادسازی گروهی {count} کمد و ثبت خروج اعضا");
    add_audit_log(&conn, "manual_locker", None, "", &desc, "اپراتور");
    Ok(count)
}

#[tauri::command]
pub async fn bulk_open_lockers(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    numbers: Vec<i64>,
) -> Result<String, String> {
    let (dev_id, dev_ip) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, ip FROM devices WHERE role = 'locker' AND is_enabled = 1 LIMIT 1",
            [],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
        )
        .or_else(|_| {
            conn.query_row(
                "SELECT id, ip FROM devices WHERE is_enabled = 1 LIMIT 1",
                [],
                |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
            )
        })
        .unwrap_or((4, "192.168.1.70".to_string()))
    };
    for (i, num) in numbers.iter().enumerate() {
        let pkt = build_request_commod_packet(dev_id as u16, *num as u16, 100_000_000, 0);
        let _ = hub.send_locker_command(&dev_ip, pkt).await;
        if i + 1 < numbers.len() {
            tokio::time::sleep(Duration::from_millis(150)).await;
        }
    }
    Ok(format!("فرمان باز کردن {} کمد ارسال شد", numbers.len()))
}
