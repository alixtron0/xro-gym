use crate::commands::{add_audit_log, now_time_str, today_str};
use crate::db::DbState;
use crate::models::{
    CheckinRow, FingerprintInfo, Member, MemberInput, MemberQuery, PaginatedMembers,
    RegisterSubscriptionInput, SettleDebtInput, Subscription, Transaction,
};
use crate::protocol::{
    build_delete_finger, build_set_first_finger, build_set_second_finger,
};
use crate::sensor::{PendingFingerEnroll, SensorHub};
use chrono::{Duration, Local};
use rusqlite::{params, Connection};
use serde_json::Value;
use tauri::State;

pub fn query_member_by_id(conn: &Connection, member_id: i64) -> Result<Member, String> {
    let today = today_str();
    conn.query_row(
        "SELECT m.id, m.legacy_id, m.virtual_card_id, m.first_name, m.last_name,
                COALESCE(m.father_name, ''), m.national_code, m.mobile, m.home_phone, m.gender, m.birth_date,
                m.photo_base64, m.notes, m.is_active, m.is_blocked, COALESCE(m.is_dev, 0), m.created_at,
                (SELECT c.card_number FROM cards c WHERE c.member_id = m.id AND c.is_active = 1 LIMIT 1),
                (SELECT COUNT(*) FROM fingerprints f WHERE f.member_id = m.id AND f.is_active = 1),
                (COALESCE((SELECT SUM(s.debt_amount) FROM subscriptions s WHERE s.member_id = m.id AND s.debt_amount > 0), 0)
                 + COALESCE((SELECT SUM(b.debt_amount) FROM buffet_orders b WHERE b.member_id = m.id AND b.debt_amount > 0), 0)),
                (SELECT s.end_date FROM subscriptions s WHERE s.member_id = m.id AND s.is_active = 1 AND s.sub_type != 'program_only' ORDER BY s.id DESC LIMIT 1),
                (SELECT s.remaining_sessions FROM subscriptions s WHERE s.member_id = m.id AND s.is_active = 1 AND s.sub_type != 'program_only' ORDER BY s.id DESC LIMIT 1),
                (SELECT sn.title FROM subscriptions s JOIN sans sn ON sn.id = s.sans_id WHERE s.member_id = m.id AND s.is_active = 1 AND s.sub_type != 'program_only' ORDER BY s.id DESC LIMIT 1)
         FROM members m WHERE m.id = ?1",
        params![member_id],
        |r| {
            let _ = &today;
            Ok(Member {
                id: r.get(0)?,
                legacy_id: r.get(1)?,
                virtual_card_id: r.get(2)?,
                first_name: r.get(3)?,
                last_name: r.get(4)?,
                father_name: r.get(5)?,
                national_code: r.get(6)?,
                mobile: r.get(7)?,
                home_phone: r.get(8)?,
                gender: r.get(9)?,
                birth_date: r.get(10)?,
                photo_base64: r.get(11)?,
                notes: r.get(12)?,
                is_active: r.get::<_, i64>(13)? != 0,
                is_blocked: r.get::<_, i64>(14)? != 0,
                is_dev: r.get::<_, i64>(15)? != 0,
                created_at: r.get(16)?,
                card_number: r.get(17)?,
                finger_count: r.get(18)?,
                total_debt: r.get(19)?,
                active_sub_end: r.get(20)?,
                active_sub_sessions: r.get(21)?,
                active_sans_title: r.get(22)?,
            })
        },
    )
    .map_err(|e| format!("Member not found: {e}"))
}

#[tauri::command]
pub fn list_members(
    state: State<'_, DbState>,
    query: MemberQuery,
) -> Result<PaginatedMembers, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let q = query.search.unwrap_or_default().trim().to_string();
    let like = format!("%{q}%");
    let gender = query.gender.unwrap_or_else(|| "all".to_string());
    let sans_id = query.sans_id.unwrap_or(0);
    let sub_status = query.sub_status.unwrap_or_else(|| "all".to_string());
    let debt_status = query.debt_status.unwrap_or_else(|| "all".to_string());
    let access_status = query.access_status.unwrap_or_else(|| "all".to_string());
    let sort_by = query.sort_by.unwrap_or_else(|| "newest".to_string());
    let page = query.page.unwrap_or(1).max(1);
    let page_size = query.page_size.unwrap_or(50).clamp(10, 500);
    let offset = (page - 1) * page_size;
    let today = today_str();

    let total_all: i64 = conn
        .query_row("SELECT COUNT(*) FROM members", [], |r| r.get(0))
        .unwrap_or(0);

    let mut conds: Vec<String> = Vec::new();
    conds.push(
        "(?1 = '' OR m.first_name LIKE ?2 OR m.last_name LIKE ?2 OR COALESCE(m.father_name, '') LIKE ?2
          OR (m.first_name || ' ' || m.last_name) LIKE ?2
          OR m.mobile LIKE ?2 OR m.home_phone LIKE ?2 OR m.national_code LIKE ?2
          OR CAST(m.id AS TEXT) = ?1
          OR EXISTS (SELECT 1 FROM cards c WHERE c.member_id = m.id AND CAST(c.card_number AS TEXT) LIKE ?2))"
            .to_string(),
    );

    if gender == "male" || gender == "female" {
        conds.push(format!("m.gender = '{gender}'"));
    }
    if sans_id > 0 {
        conds.push(format!(
            "EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id AND COALESCE(s.status,'active') = 'active' AND s.sub_type != 'program_only' AND s.sans_id = {sans_id})"
        ));
    }
    match sub_status.as_str() {
        "active" => conds.push(format!(
            "EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id AND COALESCE(s.status,'active') = 'active' AND s.sub_type != 'program_only' AND s.remaining_sessions > 0 AND s.end_date >= '{today}')"
        )),
        "expired" => conds.push(format!(
            "EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id AND s.sub_type != 'program_only') AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id AND COALESCE(s.status,'active') = 'active' AND s.sub_type != 'program_only' AND s.remaining_sessions > 0 AND s.end_date >= '{today}')"
        )),
        "migrated" => conds.push(
            "EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id AND COALESCE(s.status,'active') = 'active' AND s.plan_title LIKE 'انتقالی%')"
                .to_string(),
        ),
        "none" => conds.push(
            "NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id AND s.sub_type != 'program_only')"
                .to_string(),
        ),
        _ => {}
    }
    match debt_status.as_str() {
        "debtor" => conds.push(
            "COALESCE((SELECT SUM(s.debt_amount) FROM subscriptions s WHERE s.member_id = m.id AND s.debt_amount > 0), 0) > 0"
                .to_string(),
        ),
        "clear" => conds.push(
            "COALESCE((SELECT SUM(s.debt_amount) FROM subscriptions s WHERE s.member_id = m.id AND s.debt_amount > 0), 0) = 0"
                .to_string(),
        ),
        _ => {}
    }
    match access_status.as_str() {
        "has_card" => conds.push(
            "EXISTS (SELECT 1 FROM cards c WHERE c.member_id = m.id AND c.is_active = 1)".to_string(),
        ),
        "no_card" => conds.push(
            "NOT EXISTS (SELECT 1 FROM cards c WHERE c.member_id = m.id AND c.is_active = 1)".to_string(),
        ),
        "has_finger" => conds.push(
            "EXISTS (SELECT 1 FROM fingerprints f WHERE f.member_id = m.id AND f.is_active = 1)".to_string(),
        ),
        "blocked" => conds.push("m.is_blocked = 1".to_string()),
        _ => {}
    }

    let where_clause = conds.join(" AND ");
    let order_clause = match sort_by.as_str() {
        "name" => "m.first_name ASC, m.last_name ASC",
        "debt_desc" => "debt_sum DESC, m.id DESC",
        "sessions_asc" => "COALESCE(sub_rem, 999999) ASC, m.id DESC",
        "oldest" => "m.id ASC",
        _ => "m.id DESC",
    };

    let count_sql = format!("SELECT COUNT(*) FROM members m WHERE {where_clause}");
    let total_count: i64 = conn
        .query_row(&count_sql, params![q, like], |r| r.get(0))
        .unwrap_or(0);

    let data_sql = format!(
        "SELECT m.id, m.legacy_id, m.virtual_card_id, m.first_name, m.last_name,
                COALESCE(m.father_name, ''), m.national_code, m.mobile, m.home_phone, m.gender, m.birth_date,
                m.photo_base64, m.notes, m.is_active, m.is_blocked, COALESCE(m.is_dev, 0), m.created_at,
                (SELECT c.card_number FROM cards c WHERE c.member_id = m.id AND c.is_active = 1 LIMIT 1) AS card_num,
                (SELECT COUNT(*) FROM fingerprints f WHERE f.member_id = m.id AND f.is_active = 1) AS fp_cnt,
                COALESCE((SELECT SUM(s.debt_amount) FROM subscriptions s WHERE s.member_id = m.id AND s.debt_amount > 0), 0) AS debt_sum,
                (SELECT s.end_date FROM subscriptions s WHERE s.member_id = m.id AND COALESCE(s.status,'active') = 'active' AND s.sub_type != 'program_only' ORDER BY s.id DESC LIMIT 1) AS sub_end,
                (SELECT s.remaining_sessions FROM subscriptions s WHERE s.member_id = m.id AND COALESCE(s.status,'active') = 'active' AND s.sub_type != 'program_only' ORDER BY s.id DESC LIMIT 1) AS sub_rem,
                (SELECT sn.title FROM subscriptions s JOIN sans sn ON sn.id = s.sans_id WHERE s.member_id = m.id AND COALESCE(s.status,'active') = 'active' AND s.sub_type != 'program_only' ORDER BY s.id DESC LIMIT 1) AS sans_title
         FROM members m
         WHERE {where_clause}
         ORDER BY {order_clause}
         LIMIT ?3 OFFSET ?4"
    );

    let mut stmt = conn.prepare(&data_sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![q, like, page_size, offset], |r| {
            Ok(Member {
                id: r.get(0)?,
                legacy_id: r.get(1)?,
                virtual_card_id: r.get(2)?,
                first_name: r.get(3)?,
                last_name: r.get(4)?,
                father_name: r.get(5)?,
                national_code: r.get(6)?,
                mobile: r.get(7)?,
                home_phone: r.get(8)?,
                gender: r.get(9)?,
                birth_date: r.get(10)?,
                photo_base64: r.get(11)?,
                notes: r.get(12)?,
                is_active: r.get::<_, i64>(13)? != 0,
                is_blocked: r.get::<_, i64>(14)? != 0,
                is_dev: r.get::<_, i64>(15)? != 0,
                created_at: r.get(16)?,
                card_number: r.get(17)?,
                finger_count: r.get(18)?,
                total_debt: r.get(19)?,
                active_sub_end: r.get(20)?,
                active_sub_sessions: r.get(21)?,
                active_sans_title: r.get(22)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(PaginatedMembers {
        items: rows.flatten().collect(),
        total_count,
        total_all,
        page,
        page_size,
    })
}

#[tauri::command]
pub fn get_member_detail(state: State<'_, DbState>, member_id: i64) -> Result<Member, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    query_member_by_id(&conn, member_id)
}

#[tauri::command]
pub fn save_member(state: State<'_, DbState>, input: MemberInput) -> Result<Member, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let member_id = if let Some(id) = input.id {
        conn.execute(
            "UPDATE members SET first_name=?1, last_name=?2, father_name=?3, national_code=?4, mobile=?5,
             home_phone=?6, gender=?7, birth_date=?8, photo_base64=?9, notes=?10,
             is_blocked=?11, is_dev=?12, updated_at=datetime('now','localtime') WHERE id=?13",
            params![
                input.first_name.trim(),
                input.last_name.trim(),
                input.father_name.trim(),
                input.national_code.trim(),
                input.mobile.trim(),
                input.home_phone.trim(),
                input.gender,
                input.birth_date.trim(),
                input.photo_base64,
                input.notes.trim(),
                if input.is_blocked { 1 } else { 0 },
                if input.is_dev { 1 } else { 0 },
                id
            ],
        )
        .map_err(|e| format!("Failed to update member: {e}"))?;
        id
    } else {
        conn.execute(
            "INSERT INTO members (first_name, last_name, father_name, national_code, mobile, home_phone, gender, birth_date, photo_base64, notes, is_blocked, is_dev)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                input.first_name.trim(),
                input.last_name.trim(),
                input.father_name.trim(),
                input.national_code.trim(),
                input.mobile.trim(),
                input.home_phone.trim(),
                input.gender,
                input.birth_date.trim(),
                input.photo_base64,
                input.notes.trim(),
                if input.is_blocked { 1 } else { 0 },
                if input.is_dev { 1 } else { 0 }
            ],
        )
        .map_err(|e| format!("Failed to create member: {e}"))?;
        let new_id = conn.last_insert_rowid();
        let virtual_id = 900_000 + new_id;
        let _ = conn.execute(
            "UPDATE members SET virtual_card_id = ?1 WHERE id = ?2",
            params![virtual_id, new_id],
        );
        new_id
    };

    if let Some(card_num) = input.card_number {
        if card_num > 0 {
            let _ = conn.execute(
                "UPDATE cards SET is_active = 0 WHERE member_id = ?1",
                params![member_id],
            );
            conn.execute(
                "INSERT INTO cards (card_number, member_id, is_active) VALUES (?1, ?2, 1)
                 ON CONFLICT(card_number) DO UPDATE SET member_id = ?2, is_active = 1, assigned_at = datetime('now','localtime')",
                params![card_num, member_id],
            )
            .map_err(|e| format!("Failed to attach card: {e}"))?;
        }
    }

    query_member_by_id(&conn, member_id)
}

#[tauri::command]
pub fn attach_card(
    state: State<'_, DbState>,
    member_id: i64,
    card_number: i64,
) -> Result<Member, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let _ = conn.execute(
        "UPDATE cards SET is_active = 0 WHERE member_id = ?1",
        params![member_id],
    );
    conn.execute(
        "INSERT INTO cards (card_number, member_id, is_active) VALUES (?1, ?2, 1)
         ON CONFLICT(card_number) DO UPDATE SET member_id = ?2, is_active = 1, assigned_at = datetime('now','localtime')",
        params![card_number, member_id],
    )
    .map_err(|e| format!("Card attach failed: {e}"))?;
    query_member_by_id(&conn, member_id)
}

#[tauri::command]
pub fn register_subscription(
    state: State<'_, DbState>,
    input: RegisterSubscriptionInput,
) -> Result<Subscription, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let member = query_member_by_id(&conn, input.member_id)?;
    let full_name = format!("{} {}", member.first_name, member.last_name).trim().to_string();

    let (sans_title, allowed_gender): (String, String) = conn
        .query_row(
            "SELECT title, allowed_gender FROM sans WHERE id = ?1",
            params![input.sans_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "سانس انتخاب‌شده یافت نشد".to_string())?;

    if allowed_gender != "both" && allowed_gender != member.gender {
        return Err(format!("جنسیت عضو با سانس «{sans_title}» همخوانی ندارد"));
    }

    let prices_str: String = conn
        .query_row("SELECT value FROM settings WHERE key = 'prices'", [], |r| r.get(0))
        .unwrap_or_else(|_| "{}".to_string());
    let prices: Value = serde_json::from_str(&prices_str).unwrap_or_default();
    let default_card_fee = prices["card_price"].as_i64().unwrap_or(80_000);
    let default_prog_fee = prices["program_price"].as_i64().unwrap_or(250_000);

    let (plan_title, sessions, days, plan_price) = if input.sub_type == "program_only" {
        ("فقط برنامه تمرینی".to_string(), 0i64, 0i64, 0i64)
    } else if let Some(pid) = input.plan_id {
        conn.query_row(
            "SELECT title, session_count, duration_days, price FROM plans WHERE id = ?1",
            params![pid],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| "شهریه انتخاب‌شده یافت نشد".to_string())?
    } else {
        return Err("لطفاً یک شهریه انتخاب کنید".to_string());
    };

    let card_fee = if input.include_card_fee {
        input.custom_card_fee.unwrap_or(default_card_fee)
    } else {
        0
    };
    let program_fee = if input.include_program_fee || input.sub_type == "program_only" {
        input.custom_program_fee.unwrap_or(default_prog_fee)
    } else {
        0
    };

    let skip_mali = member.is_dev || input.dev_mode;
    let total_price = if skip_mali {
        0
    } else {
        (plan_price + card_fee + program_fee - input.discount).max(0)
    };
    let paid_total = if skip_mali {
        0
    } else {
        input.paid_pos + input.paid_cash + input.paid_card_to_card
    };
    let debt_amount = if skip_mali {
        0
    } else {
        (total_price - paid_total).max(0)
    };

    let today = Local::now().date_naive();
    let start_date = today.format("%Y-%m-%d").to_string();
    let end_date = (today + Duration::days(days)).format("%Y-%m-%d").to_string();

    // If member already has an active non-expired plan with sessions left, queue new plan as 'reserved'
    let has_active_plan: i64 = if input.sub_type == "program_only" {
        0
    } else {
        conn.query_row(
            "SELECT COUNT(*) FROM subscriptions WHERE member_id = ?1 AND status = 'active' AND sub_type != 'program_only' AND remaining_sessions > 0 AND end_date >= ?2",
            params![input.member_id, start_date],
            |r| r.get(0),
        )
        .unwrap_or(0)
    };
    if has_active_plan > 0 {
        let active_debt: i64 = conn
            .query_row(
                "SELECT COALESCE(SUM(debt_amount), 0) FROM subscriptions WHERE member_id = ?1 AND status = 'active' AND sub_type != 'program_only' AND debt_amount > 0",
                params![input.member_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if active_debt > 0 {
            return Err("تا زمانی که بدهی اشتراک فعال فعلی تسویه نشده، امکان ثبت اشتراک رزرو وجود ندارد".to_string());
        }
        let reserved_cnt: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM subscriptions WHERE member_id = ?1 AND status = 'reserved'",
                params![input.member_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if reserved_cnt >= 1 {
            return Err("این عضو در حال حاضر یک اشتراک رزرو دارد (حداکثر ۱ اشتراک رزرو مجاز است)".to_string());
        }
    }
    let sub_status = if has_active_plan > 0 { "reserved" } else { "active" };
    let is_active_int = if sub_status == "active" { 1 } else { 0 };

    conn.execute(
        "INSERT INTO subscriptions (member_id, sans_id, plan_id, plan_title, sub_type, start_date, end_date,
         total_sessions, remaining_sessions, plan_price, card_fee, program_fee, discount, total_price,
         paid_total, debt_amount, has_program, is_active, status)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
        params![
            input.member_id,
            input.sans_id,
            input.plan_id,
            plan_title,
            input.sub_type,
            start_date,
            end_date,
            sessions,
            plan_price,
            card_fee,
            program_fee,
            input.discount,
            total_price,
            paid_total,
            debt_amount,
            if program_fee > 0 { 1 } else { 0 },
            is_active_int,
            sub_status
        ],
    )
    .map_err(|e| format!("Failed to save subscription: {e}"))?;
    let sub_id = conn.last_insert_rowid();

    let tx_type = match input.sub_type.as_str() {
        "renewal" => "renewal",
        "program_only" => "program_only",
        _ => "register",
    };

    if !skip_mali {
        conn.execute(
            "INSERT INTO transactions (member_id, member_name, subscription_id, tx_type, tx_date, tx_time,
             sans_title, plan_title, plan_price, card_fee, program_fee, discount, total_amount,
             paid_pos, paid_cash, paid_card_to_card, card_to_card_account, paid_total, debt_created, note, operator_name)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21)",
            params![
                input.member_id,
                full_name,
                sub_id,
                tx_type,
                today_str(),
                now_time_str(),
                sans_title,
                plan_title,
                plan_price,
                card_fee,
                program_fee,
                input.discount,
                total_price,
                input.paid_pos,
                input.paid_cash,
                input.paid_card_to_card,
                input.card_to_card_account,
                paid_total,
                debt_amount,
                input.note,
                input.operator_name
            ],
        )
        .map_err(|e| format!("Failed to record transaction: {e}"))?;
    }

    Ok(Subscription {
        id: sub_id,
        member_id: input.member_id,
        sans_id: input.sans_id,
        sans_title,
        plan_id: input.plan_id,
        plan_title,
        sub_type: input.sub_type,
        start_date,
        end_date,
        total_sessions: sessions,
        remaining_sessions: sessions,
        plan_price,
        card_fee,
        program_fee,
        discount: input.discount,
        total_price,
        paid_total,
        debt_amount,
        has_program: program_fee > 0,
        is_active: is_active_int != 0,
        status: sub_status.to_string(),
        created_at: format!("{} {}", today_str(), now_time_str()),
    })
}

#[tauri::command]
pub fn activate_subscription_now(
    state: State<'_, DbState>,
    subscription_id: i64,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let (member_id, plan_id): (i64, Option<i64>) = conn
        .query_row(
            "SELECT member_id, plan_id FROM subscriptions WHERE id = ?1",
            params![subscription_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "اشتراک یافت نشد".to_string())?;

    let days: i64 = plan_id
        .and_then(|pid| {
            conn.query_row("SELECT duration_days FROM plans WHERE id = ?1", params![pid], |r| r.get(0))
                .ok()
        })
        .unwrap_or(30);
    let today = Local::now().date_naive();
    let start = today.format("%Y-%m-%d").to_string();
    let end = (today + Duration::days(days)).format("%Y-%m-%d").to_string();

    let _ = conn.execute(
        "UPDATE subscriptions SET status = 'completed', is_active = 0 WHERE member_id = ?1 AND status = 'active' AND sub_type != 'program_only'",
        params![member_id],
    );
    conn.execute(
        "UPDATE subscriptions SET status = 'active', is_active = 1, start_date = ?1, end_date = ?2 WHERE id = ?3",
        params![start, end, subscription_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn settle_debt(state: State<'_, DbState>, input: SettleDebtInput) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let member = query_member_by_id(&conn, input.member_id)?;
    let full_name = format!("{} {}", member.first_name, member.last_name).trim().to_string();

    let (current_debt, origin_date, plan_title, sans_title): (i64, String, String, String) = conn
        .query_row(
            "SELECT s.debt_amount, s.start_date, s.plan_title, sn.title
             FROM subscriptions s JOIN sans sn ON sn.id = s.sans_id WHERE s.id = ?1",
            params![input.subscription_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| "اشتراک بدهکار یافت نشد".to_string())?;

    let skip_mali = member.is_dev || input.dev_mode;
    let paid = input.paid_pos + input.paid_cash + input.paid_card_to_card;
    if !skip_mali && paid <= 0 {
        return Err("مبلغ تسویه باید بزرگ‌تر از صفر باشد".to_string());
    }
    let new_debt = if skip_mali { 0 } else { (current_debt - paid).max(0) };

    conn.execute(
        "UPDATE subscriptions SET debt_amount = ?1, paid_total = paid_total + ?2 WHERE id = ?3",
        params![new_debt, if skip_mali { 0 } else { paid }, input.subscription_id],
    )
    .map_err(|e| e.to_string())?;

    if !skip_mali {
        conn.execute(
            "INSERT INTO transactions (member_id, member_name, subscription_id, tx_type, tx_date, tx_time,
             sans_title, plan_title, total_amount, paid_pos, paid_cash, paid_card_to_card, card_to_card_account, paid_total,
             debt_created, settled_debt_origin_date, note, operator_name)
             VALUES (?1,?2,?3,'debt_settlement',?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,0,?14,?15,?16)",
            params![
                input.member_id,
                full_name,
                input.subscription_id,
                today_str(),
                now_time_str(),
                sans_title,
                plan_title,
                paid,
                input.paid_pos,
                input.paid_cash,
                input.paid_card_to_card,
                input.card_to_card_account,
                paid,
                origin_date,
                input.note,
                input.operator_name
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(new_debt)
}

#[tauri::command]
pub fn edit_subscription(
    state: State<'_, DbState>,
    subscription_id: i64,
    add_days: i64,
    add_sessions: i64,
    operator_name: String,
    reason: String,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let (member_id, end_date_str, rem_sessions, member_name): (i64, String, i64, String) = conn
        .query_row(
            "SELECT s.member_id, s.end_date, s.remaining_sessions, (m.first_name || ' ' || m.last_name)
             FROM subscriptions s JOIN members m ON m.id = s.member_id WHERE s.id = ?1",
            params![subscription_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| "اشتراک یافت نشد".to_string())?;

    let mut new_end = end_date_str.clone();
    if add_days != 0 {
        if let Ok(d) = chrono::NaiveDate::parse_from_str(&end_date_str, "%Y-%m-%d") {
            new_end = (d + Duration::days(add_days)).format("%Y-%m-%d").to_string();
        }
    }
    let new_sessions = (rem_sessions + add_sessions).max(0);

    conn.execute(
        "UPDATE subscriptions SET end_date = ?1, remaining_sessions = ?2 WHERE id = ?3",
        params![new_end, new_sessions, subscription_id],
    )
    .map_err(|e| e.to_string())?;

    // Also update the latest checkin row of this session so MainDeskPage shows the new remaining sessions live
    let _ = conn.execute(
        "UPDATE checkins SET sessions_left_after = ?1
         WHERE id = (SELECT id FROM checkins WHERE member_id = ?2 AND checkin_date >= ?3 ORDER BY id DESC LIMIT 1)",
        params![new_sessions, member_id, &state.session_date],
    );

    let mut parts = Vec::new();
    if add_days != 0 {
        parts.push(format!("{:+} روز", add_days));
    }
    if add_sessions != 0 {
        parts.push(format!("{:+} جلسه", add_sessions));
    }
    let desc = format!(
        "تغییر دستی اشتراک «{}» ({}){}",
        member_name.trim(),
        parts.join(" و "),
        if reason.trim().is_empty() {
            String::new()
        } else {
            format!(" — دلیل: {}", reason.trim())
        }
    );
    add_audit_log(
        &conn,
        "edit_subscription",
        Some(member_id),
        member_name.trim(),
        &desc,
        &operator_name,
    );
    Ok(())
}

#[tauri::command]
pub fn get_member_subscriptions(
    state: State<'_, DbState>,
    member_id: i64,
) -> Result<Vec<Subscription>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.member_id, s.sans_id, sn.title, s.plan_id, s.plan_title, s.sub_type,
                    s.start_date, s.end_date, s.total_sessions, s.remaining_sessions, s.plan_price,
                    s.card_fee, s.program_fee, s.discount, s.total_price, s.paid_total, s.debt_amount,
                    s.has_program, s.is_active, COALESCE(s.status, 'active'), s.created_at
             FROM subscriptions s JOIN sans sn ON sn.id = s.sans_id
             WHERE s.member_id = ?1 ORDER BY CASE COALESCE(s.status,'active') WHEN 'active' THEN 0 WHEN 'reserved' THEN 1 ELSE 2 END, s.id DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![member_id], |r| {
            Ok(Subscription {
                id: r.get(0)?,
                member_id: r.get(1)?,
                sans_id: r.get(2)?,
                sans_title: r.get(3)?,
                plan_id: r.get(4)?,
                plan_title: r.get(5)?,
                sub_type: r.get(6)?,
                start_date: r.get(7)?,
                end_date: r.get(8)?,
                total_sessions: r.get(9)?,
                remaining_sessions: r.get(10)?,
                plan_price: r.get(11)?,
                card_fee: r.get(12)?,
                program_fee: r.get(13)?,
                discount: r.get(14)?,
                total_price: r.get(15)?,
                paid_total: r.get(16)?,
                debt_amount: r.get(17)?,
                has_program: r.get::<_, i64>(18)? != 0,
                is_active: r.get::<_, i64>(19)? != 0,
                status: r.get(20)?,
                created_at: r.get(21)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub fn get_member_transactions(
    state: State<'_, DbState>,
    member_id: i64,
) -> Result<Vec<Transaction>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, member_id, member_name, subscription_id, tx_type, tx_date, tx_time,
                    sans_title, plan_title, plan_price, card_fee, program_fee, discount, total_amount,
                    paid_pos, paid_cash, paid_card_to_card, COALESCE(card_to_card_account, ''), paid_total, debt_created,
                    settled_debt_origin_date, note, operator_name
             FROM transactions WHERE member_id = ?1 ORDER BY id DESC LIMIT 100",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![member_id], |r| {
            Ok(Transaction {
                id: r.get(0)?,
                member_id: r.get(1)?,
                member_name: r.get(2)?,
                subscription_id: r.get(3)?,
                tx_type: r.get(4)?,
                tx_date: r.get(5)?,
                tx_time: r.get(6)?,
                sans_title: r.get(7)?,
                plan_title: r.get(8)?,
                plan_price: r.get(9)?,
                card_fee: r.get(10)?,
                program_fee: r.get(11)?,
                discount: r.get(12)?,
                total_amount: r.get(13)?,
                paid_pos: r.get(14)?,
                paid_cash: r.get(15)?,
                paid_card_to_card: r.get(16)?,
                card_to_card_account: r.get(17)?,
                paid_total: r.get(18)?,
                debt_created: r.get(19)?,
                settled_debt_origin_date: r.get(20)?,
                note: r.get(21)?,
                operator_name: r.get(22)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub fn get_member_checkins(
    state: State<'_, DbState>,
    member_id: i64,
) -> Result<Vec<CheckinRow>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT c.id, c.member_id, COALESCE(m.first_name || ' ' || m.last_name, c.guest_name),
                    c.guest_name, c.subscription_id,
                    CASE WHEN c.auth_type = 'manual_no_sans' THEN 'بدون سانس' ELSE COALESCE(sn.title, 'سانس آزاد') END,
                    c.locker_number, c.auth_type, c.card_number, c.checkin_date,
                    c.enter_time, c.exit_time, c.sessions_left_after, c.status
             FROM checkins c
             LEFT JOIN members m ON m.id = c.member_id
             LEFT JOIN sans sn ON sn.id = c.sans_id
             WHERE c.member_id = ?1 ORDER BY c.id DESC LIMIT 100",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![member_id], |r| {
            Ok(CheckinRow {
                id: r.get(0)?,
                member_id: r.get(1)?,
                member_name: r.get(2)?,
                guest_name: r.get(3)?,
                subscription_id: r.get(4)?,
                sans_title: r.get(5)?,
                locker_number: r.get(6)?,
                auth_type: r.get(7)?,
                card_number: r.get(8)?,
                checkin_date: r.get(9)?,
                enter_time: r.get(10)?,
                exit_time: r.get(11)?,
                sessions_left_after: r.get(12)?,
                status: r.get(13)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub async fn start_finger_enroll(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    member_id: i64,
) -> Result<String, String> {
    let (card_ref, finger_index, dev_id, dev_ip) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let member = query_member_by_id(&conn, member_id)?;
        let card_ref = member
            .card_number
            .or(member.virtual_card_id)
            .unwrap_or(900_000 + member_id);
        let existing_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM fingerprints WHERE member_id = ?1 AND is_active = 1",
                params![member_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let finger_index = if existing_count == 0 { 1 } else { 2 };
        let (dev_id, dev_ip): (i64, String) = conn
            .query_row(
                "SELECT id, ip FROM devices WHERE role = 'entrance' AND is_enabled = 1 LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap_or((9, "192.168.1.60".to_string()));
        (card_ref, finger_index, dev_id, dev_ip)
    };

    hub.set_pending_enroll(Some(PendingFingerEnroll {
        member_id: Some(member_id),
        card_ref,
        finger_index,
        device_id: dev_id as u16,
        device_ip: dev_ip.clone(),
    }))
    .await;

    let pkt = if finger_index == 1 {
        build_set_first_finger(dev_id as u16, card_ref as u32)
    } else {
        build_set_second_finger(dev_id as u16, card_ref as u32)
    };
    if let Err(e) = hub.send_to_ip(&dev_ip, pkt).await {
        hub.set_pending_enroll(None).await;
        return Err(e);
    }
    Ok(format!("در انتظار ثبت اثر انگشت روی سنسور {dev_ip}..."))
}

#[tauri::command]
pub async fn cancel_finger_enroll(
    hub: State<'_, SensorHub>,
) -> Result<String, String> {
    // Gen1 sensor firmware has no cancel-enroll command (sending 07 05 during capture shows "unknown format").
    // Clear pending state in app so any accidental scan is ignored while sensor returns to idle on its own.
    hub.take_pending_enroll().await;
    Ok("ثبت اثر انگشت در برنامه لغو شد (سنسور پس از چند ثانیه به حالت عادی برمی‌گردد)".to_string())
}

#[tauri::command]
pub fn delete_member(state: State<'_, DbState>, member_id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let name: String = conn
        .query_row("SELECT first_name || ' ' || last_name FROM members WHERE id = ?1", params![member_id], |r| r.get(0))
        .unwrap_or_default();
    let _ = conn.execute("UPDATE lockers SET status = 'free', current_member_id = NULL WHERE current_member_id = ?1", params![member_id]);
    let _ = conn.execute("DELETE FROM cards WHERE member_id = ?1", params![member_id]);
    conn.execute("DELETE FROM members WHERE id = ?1", params![member_id])
        .map_err(|e| e.to_string())?;
    add_audit_log(&conn, "delete_member", Some(member_id), name.trim(), &format!("حذف عضو «{}»", name.trim()), "اپراتور");
    Ok(())
}

#[tauri::command]
pub fn detach_card(state: State<'_, DbState>, member_id: i64) -> Result<Member, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM cards WHERE member_id = ?1", params![member_id])
        .map_err(|e| e.to_string())?;
    query_member_by_id(&conn, member_id)
}

#[tauri::command]
pub fn list_member_fingerprints(
    state: State<'_, DbState>,
    member_id: i64,
) -> Result<Vec<FingerprintInfo>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, member_id, slot_id, card_ref, finger_index, synced_entrance, synced_locker, created_at
             FROM fingerprints WHERE member_id = ?1 AND is_active = 1 ORDER BY id ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![member_id], |r| {
            Ok(FingerprintInfo {
                id: r.get(0)?,
                member_id: r.get(1)?,
                slot_id: r.get(2)?,
                card_ref: r.get(3)?,
                finger_index: r.get(4)?,
                synced_entrance: r.get::<_, i64>(5)? != 0,
                synced_locker: r.get::<_, i64>(6)? != 0,
                created_at: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub async fn delete_member_fingerprint(
    state: State<'_, DbState>,
    hub: State<'_, SensorHub>,
    fingerprint_id: i64,
) -> Result<(), String> {
    let info = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let row: Option<(i64, i64)> = conn
            .query_row(
                "SELECT slot_id, card_ref FROM fingerprints WHERE id = ?1",
                params![fingerprint_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();
        conn.execute("DELETE FROM fingerprints WHERE id = ?1", params![fingerprint_id])
            .map_err(|e| e.to_string())?;
        let mut stmt = conn.prepare("SELECT id, ip FROM devices WHERE is_enabled = 1").ok();
        let devs: Vec<(i64, String)> = stmt
            .as_mut()
            .and_then(|s| s.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).ok())
            .map(|rows| rows.flatten().collect())
            .unwrap_or_default();
        row.map(|(slot, cref)| (slot, cref, devs))
    };

    if let Some((slot, cref, devs)) = info {
        for (did, dip) in devs {
            let pkt = build_delete_finger(did as u16, cref as u32, slot as u16);
            let _ = hub.send_to_ip(&dip, pkt).await;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn delete_subscription(state: State<'_, DbState>, subscription_id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let (mid, title): (i64, String) = conn
        .query_row("SELECT member_id, plan_title FROM subscriptions WHERE id = ?1", params![subscription_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap_or((0, String::new()));
    let _ = conn.execute("DELETE FROM transactions WHERE subscription_id = ?1", params![subscription_id]);
    conn.execute("DELETE FROM subscriptions WHERE id = ?1", params![subscription_id])
        .map_err(|e| e.to_string())?;
    add_audit_log(&conn, "delete_subscription", Some(mid), "", &format!("حذف اشتراک «{title}»"), "اپراتور");
    Ok(())
}

#[tauri::command]
pub fn delete_transaction(
    state: State<'_, DbState>,
    tx_id: i64,
    dev_mode: Option<bool>,
) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let desc: String = conn
        .query_row("SELECT member_name || ' - ' || CAST(paid_total AS TEXT) FROM transactions WHERE id = ?1", params![tx_id], |r| r.get(0))
        .unwrap_or_default();
    conn.execute("DELETE FROM transactions WHERE id = ?1", params![tx_id])
        .map_err(|e| e.to_string())?;
    if !dev_mode.unwrap_or(false) {
        add_audit_log(&conn, "delete_tx", None, "", &format!("حذف تراکنش ({desc})"), "اپراتور");
    }
    Ok(())
}
