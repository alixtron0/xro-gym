pub mod buffet;
pub mod checkins;
pub mod lockers;
pub mod members;
pub mod migrate;
pub mod reports;
pub mod settings;

use chrono::Local;
use rusqlite::{params, Connection};

pub fn today_str() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

pub fn now_time_str() -> String {
    Local::now().format("%H:%M:%S").to_string()
}

pub fn now_hhmm() -> String {
    Local::now().format("%H:%M").to_string()
}

pub fn add_audit_log(
    conn: &Connection,
    action_type: &str,
    member_id: Option<i64>,
    member_name: &str,
    description: &str,
    operator_name: &str,
) {
    let _ = conn.execute(
        "INSERT INTO audit_logs (log_date, log_time, action_type, member_id, member_name, description, operator_name)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            today_str(),
            now_time_str(),
            action_type,
            member_id,
            member_name,
            description,
            operator_name
        ],
    );
}
