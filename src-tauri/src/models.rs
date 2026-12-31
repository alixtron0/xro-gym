use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Member {
    pub id: i64,
    pub legacy_id: Option<i64>,
    pub virtual_card_id: Option<i64>,
    pub first_name: String,
    pub last_name: String,
    #[serde(default)]
    pub father_name: String,
    pub national_code: String,
    pub mobile: String,
    pub home_phone: String,
    pub gender: String,
    pub birth_date: String,
    pub photo_base64: String,
    pub notes: String,
    pub is_active: bool,
    pub is_blocked: bool,
    #[serde(default)]
    pub is_dev: bool,
    pub created_at: String,
    pub card_number: Option<i64>,
    pub finger_count: i64,
    pub total_debt: i64,
    pub active_sub_end: Option<String>,
    pub active_sub_sessions: Option<i64>,
    pub active_sans_title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemberQuery {
    pub search: Option<String>,
    pub gender: Option<String>,
    pub sans_id: Option<i64>,
    pub sub_status: Option<String>,
    pub debt_status: Option<String>,
    pub access_status: Option<String>,
    pub sort_by: Option<String>,
    pub page: Option<i64>,
    pub page_size: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaginatedMembers {
    pub items: Vec<Member>,
    pub total_count: i64,
    pub total_all: i64,
    pub page: i64,
    pub page_size: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemberInput {
    pub id: Option<i64>,
    pub first_name: String,
    pub last_name: String,
    #[serde(default)]
    pub father_name: String,
    pub national_code: String,
    pub mobile: String,
    pub home_phone: String,
    pub gender: String,
    pub birth_date: String,
    pub photo_base64: String,
    pub notes: String,
    pub is_blocked: bool,
    #[serde(default)]
    pub is_dev: bool,
    pub card_number: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Sans {
    pub id: i64,
    pub title: String,
    pub start_time: String,
    pub end_time: String,
    #[serde(default)]
    pub thu_start_time: String,
    #[serde(default)]
    pub thu_end_time: String,
    pub allowed_gender: String,
    pub cross_entry_mode: String,
    pub allowed_other_sans_ids: Vec<i64>,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Plan {
    pub id: i64,
    pub title: String,
    pub sans_id: i64,
    pub sans_title: String,
    pub session_count: i64,
    pub duration_days: i64,
    pub price: i64,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Subscription {
    pub id: i64,
    pub member_id: i64,
    pub sans_id: i64,
    pub sans_title: String,
    pub plan_id: Option<i64>,
    pub plan_title: String,
    pub sub_type: String,
    pub start_date: String,
    pub end_date: String,
    pub total_sessions: i64,
    pub remaining_sessions: i64,
    pub plan_price: i64,
    pub card_fee: i64,
    pub program_fee: i64,
    pub discount: i64,
    pub total_price: i64,
    pub paid_total: i64,
    pub debt_amount: i64,
    pub has_program: bool,
    pub is_active: bool,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegisterSubscriptionInput {
    pub member_id: i64,
    pub sans_id: i64,
    pub plan_id: Option<i64>,
    pub sub_type: String,
    pub include_card_fee: bool,
    pub include_program_fee: bool,
    pub custom_card_fee: Option<i64>,
    pub custom_program_fee: Option<i64>,
    pub discount: i64,
    pub paid_pos: i64,
    pub paid_cash: i64,
    pub paid_card_to_card: i64,
    pub card_to_card_account: String,
    pub note: String,
    pub operator_name: String,
    #[serde(default)]
    pub dev_mode: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SettleDebtInput {
    pub subscription_id: i64,
    pub member_id: i64,
    pub paid_pos: i64,
    pub paid_cash: i64,
    pub paid_card_to_card: i64,
    pub card_to_card_account: String,
    pub note: String,
    pub operator_name: String,
    #[serde(default)]
    pub dev_mode: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BankCard {
    pub id: i64,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FingerprintInfo {
    pub id: i64,
    pub member_id: i64,
    pub slot_id: i64,
    pub card_ref: i64,
    pub finger_index: i64,
    pub synced_entrance: bool,
    pub synced_locker: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetworkDiagReport {
    pub local_ips: Vec<String>,
    pub has_sensor_subnet: bool,
    pub tcp_port_listening: bool,
    pub connected_sensors: Vec<String>,
    pub discovered_ips: Vec<String>,
    pub issues: Vec<String>,
    pub ok: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Transaction {
    pub id: i64,
    pub member_id: Option<i64>,
    pub member_name: String,
    pub subscription_id: Option<i64>,
    pub tx_type: String,
    pub tx_date: String,
    pub tx_time: String,
    pub sans_title: String,
    pub plan_title: String,
    pub plan_price: i64,
    pub card_fee: i64,
    pub program_fee: i64,
    pub discount: i64,
    pub total_amount: i64,
    pub paid_pos: i64,
    pub paid_cash: i64,
    pub paid_card_to_card: i64,
    pub card_to_card_account: String,
    pub paid_total: i64,
    pub debt_created: i64,
    pub settled_debt_origin_date: String,
    pub note: String,
    pub operator_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Locker {
    pub id: i64,
    pub number: i64,
    pub status: String,
    pub current_member_id: Option<i64>,
    pub current_member_name: String,
    pub current_guest_name: String,
    pub assigned_at: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckinRow {
    pub id: i64,
    pub member_id: Option<i64>,
    pub member_name: String,
    pub guest_name: String,
    pub subscription_id: Option<i64>,
    pub sans_title: String,
    pub locker_number: Option<i64>,
    pub auth_type: String,
    pub card_number: Option<i64>,
    pub checkin_date: String,
    pub enter_time: String,
    pub exit_time: Option<String>,
    pub sessions_left_after: Option<i64>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditLog {
    pub id: i64,
    pub log_date: String,
    pub log_time: String,
    pub action_type: String,
    pub member_id: Option<i64>,
    pub member_name: String,
    pub description: String,
    pub operator_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceConfig {
    pub id: i64,
    pub title: String,
    pub ip: String,
    pub port: i64,
    pub role: String,
    pub is_enabled: bool,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanOutcome {
    pub action: String,
    pub alert_reason: Option<String>,
    pub member_id: Option<i64>,
    pub card_number: i64,
    pub auth_type: String,
    pub locker_number: Option<i64>,
    pub open_profile: bool,
    pub open_register: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DropInInput {
    pub guest_name: String,
    pub paid_pos: i64,
    pub paid_cash: i64,
    pub paid_card_to_card: i64,
    pub card_to_card_account: String,
    pub assign_locker: bool,
    pub manual_locker_number: Option<i64>,
    pub temp_finger_slot: Option<i64>,
    pub note: String,
    #[serde(default)]
    pub dev_mode: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotebookResponse {
    pub date: String,
    pub transactions: Vec<Transaction>,
    pub audit_logs: Vec<AuditLog>,
    pub total_paid: i64,
    pub total_pos: i64,
    pub total_cash: i64,
    pub total_card_to_card: i64,
    pub total_debt_created: i64,
    pub total_debt_settled: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailyRevenuePoint {
    pub date: String,
    pub total: i64,
    pub pos: i64,
    pub cash: i64,
    pub card_to_card: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MaliReport {
    pub total_revenue: i64,
    pub total_pos: i64,
    pub total_cash: i64,
    pub total_card_to_card: i64,
    pub total_card_fees: i64,
    pub total_program_fees: i64,
    pub total_drop_in: i64,
    pub total_outstanding_debt: i64,
    pub daily_series: Vec<DailyRevenuePoint>,
    pub debtors: Vec<Member>,
}
