use crate::commands::{now_time_str, today_str};
use crate::db::DbState;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BuffetItem {
    pub id: i64,
    pub name: String,
    pub price: i64,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BuffetOrderLine {
    pub item_id: i64,
    pub name: String,
    pub qty: i64,
    pub unit_price: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BuffetOrder {
    pub id: i64,
    pub member_id: Option<i64>,
    pub member_name: String,
    pub checkin_id: Option<i64>,
    pub items_summary: String,
    pub total_amount: i64,
    pub paid_total: i64,
    pub debt_amount: i64,
    pub order_date: String,
    pub order_time: String,
    pub is_settled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateBuffetOrderInput {
    pub member_id: Option<i64>,
    pub member_name: String,
    pub checkin_id: Option<i64>,
    pub lines: Vec<BuffetOrderLine>,
    pub paid_pos: i64,
    pub paid_cash: i64,
    pub paid_card_to_card: i64,
    pub card_to_card_account: String,
    pub note: String,
    #[serde(default)]
    pub dev_mode: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SettleBuffetOrderInput {
    pub order_id: i64,
    pub paid_pos: i64,
    pub paid_cash: i64,
    pub paid_card_to_card: i64,
    pub card_to_card_account: String,
    #[serde(default)]
    pub dev_mode: bool,
}

#[tauri::command]
pub fn list_buffet_items(state: State<'_, DbState>) -> Result<Vec<BuffetItem>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, name, price, is_active FROM buffet_items WHERE is_active = 1 ORDER BY id ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(BuffetItem {
                id: r.get(0)?,
                name: r.get(1)?,
                price: r.get(2)?,
                is_active: r.get::<_, i64>(3)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub fn save_buffet_item(state: State<'_, DbState>, item: BuffetItem) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let clean = item.name.trim();
    if clean.is_empty() {
        return Err("نام آیتم بوفه الزامی است".to_string());
    }
    if item.id > 0 {
        conn.execute(
            "UPDATE buffet_items SET name = ?1, price = ?2, is_active = 1 WHERE id = ?3",
            params![clean, item.price.max(0), item.id],
        )
        .map_err(|e| e.to_string())?;
        Ok(item.id)
    } else {
        conn.execute(
            "INSERT INTO buffet_items (name, price, is_active) VALUES (?1, ?2, 1)",
            params![clean, item.price.max(0)],
        )
        .map_err(|e| e.to_string())?;
        Ok(conn.last_insert_rowid())
    }
}

#[tauri::command]
pub fn delete_buffet_item(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("UPDATE buffet_items SET is_active = 0 WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn create_buffet_order(
    state: State<'_, DbState>,
    input: CreateBuffetOrderInput,
) -> Result<BuffetOrder, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let lines: Vec<&BuffetOrderLine> = input.lines.iter().filter(|l| l.qty > 0).collect();
    if lines.is_empty() {
        return Err("حداقل یک آیتم بوفه انتخاب کنید".to_string());
    }

    let is_dev_member = input
        .member_id
        .and_then(|mid| {
            conn.query_row("SELECT COALESCE(is_dev, 0) FROM members WHERE id = ?1", params![mid], |r| r.get::<_, i64>(0))
                .ok()
        })
        .unwrap_or(0)
        != 0;
    let skip_mali = input.dev_mode || is_dev_member;

    let total: i64 = lines.iter().map(|l| l.qty * l.unit_price).sum();
    let paid_total = if skip_mali {
        0
    } else {
        input.paid_pos + input.paid_cash + input.paid_card_to_card
    };
    let debt_amount = if skip_mali {
        0
    } else {
        (total - paid_total).max(0)
    };
    let is_settled = if debt_amount == 0 { 1 } else { 0 };

    let summary = lines
        .iter()
        .map(|l| format!("{} × {}", l.name, l.qty))
        .collect::<Vec<_>>()
        .join("، ");
    let items_json = serde_json::to_string(&lines).unwrap_or_else(|_| "[]".to_string());
    let today = today_str();
    let now_t = now_time_str();
    let mname = if input.member_name.trim().is_empty() {
        "مهمان".to_string()
    } else {
        input.member_name.trim().to_string()
    };

    conn.execute(
        "INSERT INTO buffet_orders (member_id, member_name, checkin_id, items_json, items_summary,
         total_amount, paid_pos, paid_cash, paid_card_to_card, card_to_card_account,
         paid_total, debt_amount, order_date, order_time, is_settled)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)",
        params![
            input.member_id,
            mname,
            input.checkin_id,
            items_json,
            summary,
            if skip_mali { 0 } else { total },
            if skip_mali { 0 } else { input.paid_pos },
            if skip_mali { 0 } else { input.paid_cash },
            if skip_mali { 0 } else { input.paid_card_to_card },
            input.card_to_card_account,
            paid_total,
            debt_amount,
            today,
            now_t,
            is_settled
        ],
    )
    .map_err(|e| format!("Failed to save buffet order: {e}"))?;
    let order_id = conn.last_insert_rowid();

    if !skip_mali {
        let _ = conn.execute(
            "INSERT INTO transactions (member_id, member_name, tx_type, tx_date, tx_time,
             sans_title, plan_title, total_amount, paid_pos, paid_cash, paid_card_to_card,
             card_to_card_account, paid_total, debt_created, note, operator_name)
             VALUES (?1,?2,'buffet',?3,?4,'بوفه',?5,?6,?7,?8,?9,?10,?11,?12,?13,'اپراتور')",
            params![
                input.member_id,
                mname,
                today,
                now_t,
                summary,
                total,
                input.paid_pos,
                input.paid_cash,
                input.paid_card_to_card,
                input.card_to_card_account,
                paid_total,
                debt_amount,
                input.note
            ],
        );
    }

    Ok(BuffetOrder {
        id: order_id,
        member_id: input.member_id,
        member_name: mname,
        checkin_id: input.checkin_id,
        items_summary: summary,
        total_amount: if skip_mali { 0 } else { total },
        paid_total,
        debt_amount,
        order_date: today,
        order_time: now_t,
        is_settled: is_settled != 0,
    })
}

#[tauri::command]
pub fn list_member_buffet_orders(
    state: State<'_, DbState>,
    member_id: i64,
) -> Result<Vec<BuffetOrder>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, member_id, member_name, checkin_id, items_summary, total_amount,
                    paid_total, debt_amount, order_date, order_time, is_settled
             FROM buffet_orders WHERE member_id = ?1 ORDER BY debt_amount DESC, id DESC LIMIT 50",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![member_id], |r| {
            Ok(BuffetOrder {
                id: r.get(0)?,
                member_id: r.get(1)?,
                member_name: r.get(2)?,
                checkin_id: r.get(3)?,
                items_summary: r.get(4)?,
                total_amount: r.get(5)?,
                paid_total: r.get(6)?,
                debt_amount: r.get(7)?,
                order_date: r.get(8)?,
                order_time: r.get(9)?,
                is_settled: r.get::<_, i64>(10)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[tauri::command]
pub fn settle_buffet_order(
    state: State<'_, DbState>,
    input: SettleBuffetOrderInput,
) -> Result<i64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let (member_id, member_name, items_summary, cur_debt, origin_date): (Option<i64>, String, String, i64, String) = conn
        .query_row(
            "SELECT member_id, member_name, items_summary, debt_amount, order_date FROM buffet_orders WHERE id = ?1",
            params![input.order_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .map_err(|_| "سفارش بوفه یافت نشد".to_string())?;

    let paid = input.paid_pos + input.paid_cash + input.paid_card_to_card;
    if !input.dev_mode && paid <= 0 {
        return Err("مبلغ تسویه بوفه باید بزرگ‌تر از صفر باشد".to_string());
    }
    let new_debt = if input.dev_mode { 0 } else { (cur_debt - paid).max(0) };
    let is_settled = if new_debt == 0 { 1 } else { 0 };

    conn.execute(
        "UPDATE buffet_orders SET paid_total = paid_total + ?1, debt_amount = ?2, is_settled = ?3 WHERE id = ?4",
        params![if input.dev_mode { 0 } else { paid }, new_debt, is_settled, input.order_id],
    )
    .map_err(|e| e.to_string())?;

    if !input.dev_mode {
        let _ = conn.execute(
            "INSERT INTO transactions (member_id, member_name, tx_type, tx_date, tx_time,
             sans_title, plan_title, total_amount, paid_pos, paid_cash, paid_card_to_card,
             card_to_card_account, paid_total, debt_created, settled_debt_origin_date, note, operator_name)
             VALUES (?1,?2,'buffet_settlement',?3,?4,'بوفه',?5,?6,?7,?8,?9,?10,?11,0,?12,'تسویه بوفه','اپراتور')",
            params![
                member_id,
                member_name,
                today_str(),
                now_time_str(),
                items_summary,
                paid,
                input.paid_pos,
                input.paid_cash,
                input.paid_card_to_card,
                input.card_to_card_account,
                paid,
                origin_date
            ],
        );
    }

    Ok(new_debt)
}
