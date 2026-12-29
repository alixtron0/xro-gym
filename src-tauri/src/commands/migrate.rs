use crate::commands::today_str;
use crate::db::{hash_password, DbState};
use rusqlite::{params, Connection};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;
use tauri::State;

pub fn run_legacy_import(conn: &mut Connection, json_path: &Path) -> Result<String, String> {
    let raw = std::fs::read_to_string(json_path)
        .map_err(|e| format!("Failed to read export file: {e}"))?;
    let clean = raw.trim_start_matches('\u{feff}');
    let data: Value = serde_json::from_str(clean)
        .map_err(|e| format!("Invalid JSON format: {e}"))?;

    // 1. Ensure Style template is active (gym name, password 8787, 3 sans + all plans + 2 migration plans)
    apply_style_template_on_conn(conn)?;

    let (banovan_sans_id, banovan_plan_id): (i64, i64) = conn
        .query_row(
            "SELECT sans_id, id FROM plans WHERE title = 'انتقالی بانوان' ORDER BY id DESC LIMIT 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "انتقالی بانوان یافت نشد".to_string())?;

    let (mardone_sans_id, mardone_plan_id): (i64, i64) = conn
        .query_row(
            "SELECT sans_id, id FROM plans WHERE title = 'انتقالی آقایان' ORDER BY id DESC LIMIT 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "انتقالی آقایان یافت نشد".to_string())?;

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let today = today_str();

    // 2. Import lockers
    if let Some(lockers) = data["lockers"].as_array() {
        for l in lockers {
            if let Some(num) = l["Number"].as_i64() {
                let valid = l["Valid"].as_bool().unwrap_or(true);
                let status = if valid { "free" } else { "broken" };
                let _ = tx.execute(
                    "INSERT INTO lockers (number, status) VALUES (?1, ?2) ON CONFLICT(number) DO UPDATE SET status=excluded.status",
                    params![num, status],
                );
            }
        }
    }

    // 3. Import members
    let mut legacy_to_new: HashMap<i64, (i64, String)> = HashMap::new();
    let mut member_count = 0usize;
    if let Some(members) = data["members"].as_array() {
        for m in members {
            let lid = m["Id"].as_i64().unwrap_or(0);
            if lid <= 0 { continue; }
            let fname = m["FirstName"].as_str().unwrap_or("").trim();
            let lname = m["LastName"].as_str().unwrap_or("").trim();
            if fname.is_empty() && lname.is_empty() { continue; }
            let melli = m["MelliCode"].as_str().unwrap_or("").trim();
            let mobile = m["Mobile"].as_str().unwrap_or("").trim();
            let tel = m["Tel"].as_str().unwrap_or("").trim();
            let sex = m["Sex"].as_i64().unwrap_or(1);
            let gender = if sex == 2 { "female" } else { "male" };
            let blocked = if m["IsBlocked"].as_bool().unwrap_or(false) { 1 } else { 0 };
            let notes = m["Description"].as_str().unwrap_or("").trim();
            let vcard = 900_000 + lid;

            let _ = tx.execute(
                "INSERT INTO members (legacy_id, virtual_card_id, first_name, last_name, national_code, mobile, home_phone, gender, notes, is_blocked)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)
                 ON CONFLICT(legacy_id) DO UPDATE SET first_name=excluded.first_name, last_name=excluded.last_name, mobile=excluded.mobile, gender=excluded.gender",
                params![lid, vcard, fname, lname, melli, mobile, tel, gender, notes, blocked],
            );
            if let Ok(nid) = tx.query_row("SELECT id FROM members WHERE legacy_id = ?1", params![lid], |r| r.get::<_, i64>(0)) {
                legacy_to_new.insert(lid, (nid, gender.to_string()));
                member_count += 1;
            }
        }
    }

    // 4. Import active RFID cards
    let mut card_count = 0usize;
    let mut member_card_map: HashMap<i64, i64> = HashMap::new();
    if let Some(cards) = data["cards"].as_array() {
        for c in cards {
            let cnum = c["CardNumber"].as_i64().unwrap_or(0);
            let pid = c["PeopleId"].as_i64().unwrap_or(0);
            if cnum <= 0 { continue; }
            if let Some((nid, _)) = legacy_to_new.get(&pid) {
                let _ = tx.execute(
                    "INSERT INTO cards (card_number, member_id, is_active) VALUES (?1, ?2, 1)
                     ON CONFLICT(card_number) DO UPDATE SET member_id=excluded.member_id, is_active=1",
                    params![cnum, nid],
                );
                member_card_map.insert(*nid, cnum);
                card_count += 1;
            }
        }
    }

    // 5. Import fingerprint templates (raw 498-byte BLOBs, already synced on sensors)
    let mut fp_count = 0usize;
    if let Some(fps) = data["fingerprints"].as_array() {
        for f in fps {
            let fid_legacy = f["Id"].as_i64().unwrap_or(0);
            let pid = f["PeopleId"].as_i64().unwrap_or(0);
            let slot_str = f["FingerId"].as_str().unwrap_or("0").trim();
            let slot_id = slot_str.parse::<i64>().unwrap_or(0);
            let fdata = f["FingerDate"].as_str().unwrap_or("");
            let seq = f["FingerSequenceNumber"].as_i64().unwrap_or(1);
            if let Some((nid, _)) = legacy_to_new.get(&pid) {
                let bytes: Vec<u8> = fdata
                    .split(',')
                    .filter_map(|s| s.trim().parse::<u8>().ok())
                    .collect();
                if bytes.is_empty() { continue; }
                let card_ref = *member_card_map.get(nid).unwrap_or(&(900_000 + pid));
                let _ = tx.execute(
                    "INSERT INTO fingerprints (legacy_id, member_id, slot_id, card_ref, template, finger_index, synced_entrance, synced_locker, is_active)
                     VALUES (?1,?2,?3,?4,?5,?6,1,1,1)
                     ON CONFLICT(legacy_id) DO NOTHING",
                    params![fid_legacy, nid, slot_id, card_ref, bytes, seq],
                );
                fp_count += 1;
            }
        }
    }

    // 6. Import active subscriptions AND expired subscriptions that still have remaining sessions (ZERO Mali / transactions!)
    let mut sub_count = 0usize;
    let mut migrated_members: std::collections::HashSet<i64> = std::collections::HashSet::new();
    if let Some(subs) = data["subscriptions"].as_array() {
        // First pass: currently valid active subscriptions
        for s in subs {
            let sid_legacy = s["Id"].as_i64().unwrap_or(0);
            let pid = s["PeopleId"].as_i64().unwrap_or(0);
            let start_d = s["StartDate"].as_str().unwrap_or(&today);
            let end_d = s["EndDate"].as_str().unwrap_or("");
            let rem = s["RemainSession"].as_i64().unwrap_or(0);
            if end_d < today.as_str() || rem <= 0 { continue; }
            if let Some((nid, gender)) = legacy_to_new.get(&pid) {
                if migrated_members.contains(nid) { continue; }
                let (sans_id, plan_id, plan_title) = if gender == "female" {
                    (banovan_sans_id, banovan_plan_id, "انتقالی بانوان")
                } else {
                    (mardone_sans_id, mardone_plan_id, "انتقالی آقایان")
                };
                let _ = tx.execute(
                    "INSERT INTO subscriptions (legacy_id, member_id, sans_id, plan_id, plan_title, sub_type,
                     start_date, end_date, total_sessions, remaining_sessions, plan_price, card_fee, program_fee,
                     discount, total_price, paid_total, debt_amount, has_program, is_active, status)
                     VALUES (?1,?2,?3,?4,?5,'new',?6,?7,?8,?8,0,0,0,0,0,0,0,0,1,'active')
                     ON CONFLICT(legacy_id) DO NOTHING",
                    params![sid_legacy, nid, sans_id, plan_id, plan_title, start_d, end_d, rem],
                );
                migrated_members.insert(*nid);
                sub_count += 1;
            }
        }
        // Second pass: expired subscriptions that still have remaining sessions ("jalase sokhte")
        for s in subs {
            let sid_legacy = s["Id"].as_i64().unwrap_or(0);
            let pid = s["PeopleId"].as_i64().unwrap_or(0);
            let start_d = s["StartDate"].as_str().unwrap_or(&today);
            let end_d = s["EndDate"].as_str().unwrap_or("");
            let rem = s["RemainSession"].as_i64().unwrap_or(0);
            if end_d >= today.as_str() || rem <= 0 { continue; }
            if let Some((nid, gender)) = legacy_to_new.get(&pid) {
                if migrated_members.contains(nid) { continue; }
                let (sans_id, plan_id, plan_title) = if gender == "female" {
                    (banovan_sans_id, banovan_plan_id, "انتقالی بانوان")
                } else {
                    (mardone_sans_id, mardone_plan_id, "انتقالی آقایان")
                };
                let _ = tx.execute(
                    "INSERT INTO subscriptions (legacy_id, member_id, sans_id, plan_id, plan_title, sub_type,
                     start_date, end_date, total_sessions, remaining_sessions, plan_price, card_fee, program_fee,
                     discount, total_price, paid_total, debt_amount, has_program, is_active, status)
                     VALUES (?1,?2,?3,?4,?5,'new',?6,?7,?8,?8,0,0,0,0,0,0,0,0,1,'active')
                     ON CONFLICT(legacy_id) DO NOTHING",
                    params![sid_legacy, nid, sans_id, plan_id, plan_title, start_d, end_d, rem],
                );
                migrated_members.insert(*nid);
                sub_count += 1;
            }
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(format!(
        "Migration complete -> Members: {member_count}, Cards: {card_count}, Fingerprints: {fp_count}, Active Migrated Plans: {sub_count} (Mali: fresh/empty)"
    ))
}

pub fn apply_style_template_on_conn(conn: &Connection) -> Result<(), String> {
    let _ = conn.execute(
        "INSERT INTO settings (key, value) VALUES ('gym', ?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![serde_json::json!({ "gym_name": "استایل" }).to_string()],
    );
    let _ = conn.execute(
        "INSERT INTO settings (key, value) VALUES ('prices', ?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![serde_json::json!({ "drop_in_price": 350000, "card_price": 80000, "program_price": 1000000 }).to_string()],
    );
    let sec_str: String = conn
        .query_row("SELECT value FROM settings WHERE key = 'security'", [], |r| r.get(0))
        .unwrap_or_else(|_| "{}".to_string());
    let mut sec: Value = serde_json::from_str(&sec_str).unwrap_or_default();
    sec["password_hash"] = Value::String(hash_password("8787"));
    let _ = conn.execute("UPDATE settings SET value = ?1 WHERE key = 'security'", params![sec.to_string()]);

    let already: i64 = conn
        .query_row("SELECT COUNT(*) FROM plans WHERE title = 'انتقالی بانوان'", [], |r| r.get(0))
        .unwrap_or(0);
    if already > 0 {
        return Ok(());
    }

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

    for (t, sc, p) in [
        ("۸ جلسه صبح", 8, 1_300_000),
        ("۱۲ جلسه صبح", 12, 1_600_000),
        ("۱۶ جلسه صبح", 16, 1_900_000),
        ("۲۰ جلسه صبح", 20, 2_200_000),
        ("۲۴ جلسه صبح", 24, 2_500_000),
        ("تمرین خصوصی (مربی اختصاصی)", 12, 7_000_000),
    ] {
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES (?1,?2,?3,30,?4,1)", params![t, s_sobh, sc, p]);
    }
    for (t, sc, p) in [
        ("۸ جلسه عصر", 8, 1_550_000),
        ("۱۲ جلسه عصر", 12, 1_850_000),
        ("۱۶ جلسه عصر", 16, 2_150_000),
        ("۲۰ جلسه عصر", 20, 2_450_000),
        ("۲۴ جلسه عصر", 24, 2_750_000),
        ("تمرین خصوصی (مربی اختصاصی)", 12, 7_000_000),
    ] {
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES (?1,?2,?3,30,?4,1)", params![t, s_asr, sc, p]);
    }
    for (t, sc, p) in [
        ("۸ جلسه آقایان", 8, 1_300_000),
        ("۱۲ جلسه آقایان", 12, 1_600_000),
        ("۱۶ جلسه آقایان", 16, 1_900_000),
        ("۲۰ جلسه آقایان", 20, 2_200_000),
        ("۲۴ جلسه آقایان", 24, 2_500_000),
        ("تمرین خصوصی (مربی اختصاصی)", 12, 7_000_000),
    ] {
        let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES (?1,?2,?3,30,?4,1)", params![t, s_mard, sc, p]);
    }

    let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES ('انتقالی بانوان', ?1, 0, 30, 0, 0)", params![s_asr]);
    let _ = conn.execute("INSERT INTO plans (title, sans_id, session_count, duration_days, price, is_active) VALUES ('انتقالی آقایان', ?1, 0, 30, 0, 0)", params![s_mard]);
    Ok(())
}

#[tauri::command]
pub fn import_legacy_json(state: State<'_, DbState>, json_path: String) -> Result<String, String> {
    let mut conn = state.conn.lock().map_err(|e| e.to_string())?;
    run_legacy_import(&mut conn, Path::new(&json_path))
}

/// Auto-applies `expired_subs_patch.json` next to the executable (once per DB)
/// to import members with expired-date subscriptions that still had remaining sessions ("jalase sokhte")
/// without overwriting any existing active/renewed subscriptions or touching Mali data.
pub fn auto_apply_expired_subs_patch(conn: &mut Connection) {
    let already_done: String = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'patch_expired_subs_v1_done'",
            [],
            |r| r.get(0),
        )
        .unwrap_or_default();
    if already_done == "true" {
        return;
    }

    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("expired_subs_patch.json"));
        }
    }
    candidates.push(std::path::PathBuf::from("expired_subs_patch.json"));

    let Some(patch_path) = candidates.into_iter().find(|p| p.exists()) else {
        return;
    };

    match apply_expired_subs_patch_file(conn, &patch_path) {
        Ok(msg) => println!("[auto-patch] {msg}"),
        Err(err) => eprintln!("[auto-patch] expired_subs_patch failed: {err}"),
    }
}

pub fn apply_expired_subs_patch_file(conn: &mut Connection, patch_path: &Path) -> Result<String, String> {
    let raw = std::fs::read_to_string(patch_path)
        .map_err(|e| format!("Failed to read patch file: {e}"))?;
    let clean = raw.trim_start_matches('\u{feff}');
    let entries: Vec<Value> = serde_json::from_str(clean)
        .map_err(|e| format!("Invalid patch JSON: {e}"))?;

    let (banovan_sans_id, banovan_plan_id): (i64, i64) = match conn.query_row(
        "SELECT sans_id, id FROM plans WHERE title = 'انتقالی بانوان' ORDER BY id DESC LIMIT 1",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    ) {
        Ok(v) => v,
        Err(_) => {
            apply_style_template_on_conn(conn)?;
            conn.query_row(
                "SELECT sans_id, id FROM plans WHERE title = 'انتقالی بانوان' ORDER BY id DESC LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| "انتقالی بانوان یافت نشد".to_string())?
        }
    };

    let (mardone_sans_id, mardone_plan_id): (i64, i64) = conn
        .query_row(
            "SELECT sans_id, id FROM plans WHERE title = 'انتقالی آقایان' ORDER BY id DESC LIMIT 1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "انتقالی آقایان یافت نشد".to_string())?;

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut imported_subs = 0usize;
    let mut created_members = 0usize;
    let mut skipped_active = 0usize;

    for item in &entries {
        let lid = item["people_id"].as_i64().unwrap_or(0);
        let sid_legacy = item["sub_id"].as_i64().unwrap_or(0);
        let rem = item["remain_session"].as_i64().unwrap_or(0);
        let start_d = item["start_date"].as_str().unwrap_or("");
        let end_d = item["end_date"].as_str().unwrap_or("");
        if lid <= 0 || sid_legacy <= 0 || rem <= 0 || end_d.is_empty() {
            continue;
        }

        let gender_str = item["gender"].as_str().unwrap_or("male");

        // Ensure member exists (never overwrite existing edited member)
        let member_row: Option<(i64, String)> = tx
            .query_row(
                "SELECT id, gender FROM members WHERE legacy_id = ?1 LIMIT 1",
                params![lid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();

        let (mid, gender) = if let Some(found) = member_row {
            found
        } else {
            let fname = item["first_name"].as_str().unwrap_or("").trim();
            let lname = item["last_name"].as_str().unwrap_or("").trim();
            if fname.is_empty() && lname.is_empty() {
                continue;
            }
            let melli = item["national_code"].as_str().unwrap_or("").trim();
            let mobile = item["mobile"].as_str().unwrap_or("").trim();
            let tel = item["home_phone"].as_str().unwrap_or("").trim();
            let notes = item["notes"].as_str().unwrap_or("").trim();
            let blocked = if item["is_blocked"].as_bool().unwrap_or(false) { 1 } else { 0 };
            let vcard = 900_000 + lid;
            let _ = tx.execute(
                "INSERT OR IGNORE INTO members (legacy_id, virtual_card_id, first_name, last_name, national_code, mobile, home_phone, gender, notes, is_blocked)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                params![lid, vcard, fname, lname, melli, mobile, tel, gender_str, notes, blocked],
            );
            let Ok(nid) = tx.query_row("SELECT id FROM members WHERE legacy_id = ?1", params![lid], |r| r.get::<_, i64>(0)) else {
                continue;
            };
            if let Some(cnum) = item["card_number"].as_i64() {
                if cnum > 0 {
                    let _ = tx.execute(
                        "INSERT OR IGNORE INTO cards (card_number, member_id, is_active) VALUES (?1, ?2, 1)",
                        params![cnum, nid],
                    );
                }
            }
            created_members += 1;
            (nid, gender_str.to_string())
        };

        // Never disturb a member who already has an active subscription in the new app
        let has_active: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM subscriptions WHERE member_id = ?1 AND COALESCE(status,'active') = 'active' AND sub_type != 'program_only'",
                params![mid],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if has_active > 0 {
            skipped_active += 1;
            continue;
        }

        let (sans_id, plan_id, plan_title) = if gender == "female" {
            (banovan_sans_id, banovan_plan_id, "انتقالی بانوان")
        } else {
            (mardone_sans_id, mardone_plan_id, "انتقالی آقایان")
        };

        let inserted = tx
            .execute(
                "INSERT INTO subscriptions (legacy_id, member_id, sans_id, plan_id, plan_title, sub_type,
                 start_date, end_date, total_sessions, remaining_sessions, plan_price, card_fee, program_fee,
                 discount, total_price, paid_total, debt_amount, has_program, is_active, status)
                 VALUES (?1,?2,?3,?4,?5,'new',?6,?7,?8,?8,0,0,0,0,0,0,0,0,1,'active')
                 ON CONFLICT(legacy_id) DO NOTHING",
                params![sid_legacy, mid, sans_id, plan_id, plan_title, start_d, end_d, rem],
            )
            .unwrap_or(0);
        if inserted > 0 {
            imported_subs += 1;
        }
    }

    let _ = tx.execute(
        "INSERT INTO settings (key, value) VALUES ('patch_expired_subs_v1_done', 'true')
         ON CONFLICT(key) DO UPDATE SET value = 'true'",
        [],
    );
    tx.commit().map_err(|e| e.to_string())?;
    Ok(format!(
        "Imported {imported_subs} expired-session subscriptions (new members: {created_members}, skipped already-active: {skipped_active})"
    ))
}
