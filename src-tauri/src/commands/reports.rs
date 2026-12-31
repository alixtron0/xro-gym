use crate::commands::today_str;
use crate::db::DbState;
use crate::models::{AuditLog, DailyRevenuePoint, MaliReport, Member, NotebookResponse, Transaction};
use rusqlite::params;
use tauri::State;

#[tauri::command]
pub fn get_notebook(
    state: State<'_, DbState>,
    date: Option<String>,
) -> Result<NotebookResponse, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let target = date.unwrap_or_else(today_str);

    let mut stmt = conn
        .prepare(
            "SELECT id, member_id, member_name, subscription_id, tx_type, tx_date, tx_time,
                    sans_title, plan_title, plan_price, card_fee, program_fee, discount, total_amount,
                    paid_pos, paid_cash, paid_card_to_card, COALESCE(card_to_card_account, ''), paid_total, debt_created,
                    settled_debt_origin_date, note, operator_name
             FROM transactions WHERE tx_date = ?1 ORDER BY id DESC",
        )
        .map_err(|e| e.to_string())?;

    let transactions: Vec<Transaction> = stmt
        .query_map(params![target], |r| {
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
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    let mut astmt = conn
        .prepare(
            "SELECT id, log_date, log_time, action_type, member_id, member_name, description, operator_name
             FROM audit_logs WHERE log_date = ?1 ORDER BY id DESC",
        )
        .map_err(|e| e.to_string())?;
    let audit_logs: Vec<AuditLog> = astmt
        .query_map(params![target], |r| {
            Ok(AuditLog {
                id: r.get(0)?,
                log_date: r.get(1)?,
                log_time: r.get(2)?,
                action_type: r.get(3)?,
                member_id: r.get(4)?,
                member_name: r.get(5)?,
                description: r.get(6)?,
                operator_name: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    let mut total_paid = 0;
    let mut total_pos = 0;
    let mut total_cash = 0;
    let mut total_c2c = 0;
    let mut total_debt_created = 0;
    let mut total_debt_settled = 0;

    for t in &transactions {
        total_paid += t.paid_total;
        total_pos += t.paid_pos;
        total_cash += t.paid_cash;
        total_c2c += t.paid_card_to_card;
        total_debt_created += t.debt_created;
        if t.tx_type == "debt_settlement" {
            total_debt_settled += t.paid_total;
        }
    }

    Ok(NotebookResponse {
        date: target,
        transactions,
        audit_logs,
        total_paid,
        total_pos,
        total_cash,
        total_card_to_card: total_c2c,
        total_debt_created,
        total_debt_settled,
    })
}

#[tauri::command]
pub fn get_mali_report(
    state: State<'_, DbState>,
    days: Option<i64>,
) -> Result<MaliReport, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let span = days.unwrap_or(30).clamp(1, 365);
    let since = (chrono::Local::now().date_naive() - chrono::Duration::days(span))
        .format("%Y-%m-%d")
        .to_string();

    let (total_rev, total_pos, total_cash, total_c2c, total_card, total_prog, total_drop): (
        i64,
        i64,
        i64,
        i64,
        i64,
        i64,
        i64,
    ) = conn
        .query_row(
            "SELECT COALESCE(SUM(paid_total),0), COALESCE(SUM(paid_pos),0), COALESCE(SUM(paid_cash),0),
                    COALESCE(SUM(paid_card_to_card),0), COALESCE(SUM(card_fee),0), COALESCE(SUM(program_fee),0),
                    COALESCE(SUM(CASE WHEN tx_type='drop_in' THEN paid_total ELSE 0 END),0)
             FROM transactions WHERE tx_date >= ?1",
            params![since],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
        )
        .unwrap_or((0, 0, 0, 0, 0, 0, 0));

    let total_outstanding_debt: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(debt_amount),0) FROM subscriptions WHERE debt_amount > 0",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let mut dstmt = conn
        .prepare(
            "SELECT tx_date, COALESCE(SUM(paid_total),0), COALESCE(SUM(paid_pos),0),
                    COALESCE(SUM(paid_cash),0), COALESCE(SUM(paid_card_to_card),0)
             FROM transactions WHERE tx_date >= ?1
             GROUP BY tx_date ORDER BY tx_date ASC",
        )
        .map_err(|e| e.to_string())?;
    let daily_series: Vec<DailyRevenuePoint> = dstmt
        .query_map(params![since], |r| {
            Ok(DailyRevenuePoint {
                date: r.get(0)?,
                total: r.get(1)?,
                pos: r.get(2)?,
                cash: r.get(3)?,
                card_to_card: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    let mut debt_stmt = conn
        .prepare(
            "SELECT m.id, m.legacy_id, m.virtual_card_id, m.first_name, m.last_name,
                    m.national_code, m.mobile, m.home_phone, m.gender, m.birth_date,
                    m.photo_base64, m.notes, m.is_active, m.is_blocked, COALESCE(m.is_dev, 0), m.created_at,
                    (SELECT c.card_number FROM cards c WHERE c.member_id = m.id AND c.is_active = 1 LIMIT 1),
                    (SELECT COUNT(*) FROM fingerprints f WHERE f.member_id = m.id AND f.is_active = 1),
                    SUM(s.debt_amount) AS debt_sum
             FROM members m
             JOIN subscriptions s ON s.member_id = m.id
             WHERE s.debt_amount > 0 AND COALESCE(m.is_dev, 0) = 0
             GROUP BY m.id ORDER BY debt_sum DESC",
        )
        .map_err(|e| e.to_string())?;
    let debtors: Vec<Member> = debt_stmt
        .query_map([], |r| {
            Ok(Member {
                id: r.get(0)?,
                legacy_id: r.get(1)?,
                virtual_card_id: r.get(2)?,
                first_name: r.get(3)?,
                last_name: r.get(4)?,
                father_name: String::new(),
                national_code: r.get(5)?,
                mobile: r.get(6)?,
                home_phone: r.get(7)?,
                gender: r.get(8)?,
                birth_date: r.get(9)?,
                photo_base64: r.get(10)?,
                notes: r.get(11)?,
                is_active: r.get::<_, i64>(12)? != 0,
                is_blocked: r.get::<_, i64>(13)? != 0,
                is_dev: r.get::<_, i64>(14)? != 0,
                created_at: r.get(15)?,
                card_number: r.get(16)?,
                finger_count: r.get(17)?,
                total_debt: r.get(18)?,
                active_sub_end: None,
                active_sub_sessions: None,
                active_sans_title: None,
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    Ok(MaliReport {
        total_revenue: total_rev,
        total_pos,
        total_cash,
        total_card_to_card: total_c2c,
        total_card_fees: total_card,
        total_program_fees: total_prog,
        total_drop_in: total_drop,
        total_outstanding_debt,
        daily_series,
        debtors,
    })
}
