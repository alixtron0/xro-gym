export interface Member {
  id: number;
  legacy_id?: number | null;
  virtual_card_id?: number | null;
  first_name: string;
  last_name: string;
  father_name?: string;
  national_code: string;
  mobile: string;
  home_phone: string;
  gender: "male" | "female" | string;
  birth_date: string;
  photo_base64: string;
  notes: string;
  is_active: boolean;
  is_blocked: boolean;
  is_dev?: boolean;
  created_at: string;
  card_number?: number | null;
  finger_count: number;
  total_debt: number;
  active_sub_end?: string | null;
  active_sub_sessions?: number | null;
  active_sans_title?: string | null;
}

export interface MemberQuery {
  search?: string;
  gender?: string;
  sans_id?: number;
  sub_status?: string;
  debt_status?: string;
  access_status?: string;
  sort_by?: string;
  page?: number;
  page_size?: number;
}

export interface PaginatedMembers {
  items: Member[];
  total_count: number;
  total_all: number;
  page: number;
  page_size: number;
}

export interface MemberInput {
  id?: number | null;
  first_name: string;
  last_name: string;
  father_name?: string;
  national_code: string;
  mobile: string;
  home_phone: string;
  gender: string;
  birth_date: string;
  photo_base64: string;
  notes: string;
  is_blocked: boolean;
  is_dev?: boolean;
  card_number?: number | null;
}

export interface Sans {
  id: number;
  title: string;
  start_time: string;
  end_time: string;
  thu_start_time?: string;
  thu_end_time?: string;
  allowed_gender: "male" | "female" | "both" | string;
  cross_entry_mode: "same_only" | "all" | "custom" | string;
  allowed_other_sans_ids: number[];
  is_active: boolean;
}

export interface Plan {
  id: number;
  title: string;
  sans_id: number;
  sans_title: string;
  session_count: number;
  duration_days: number;
  price: number;
  is_active: boolean;
}

export interface Subscription {
  id: number;
  member_id: number;
  sans_id: number;
  sans_title: string;
  plan_id?: number | null;
  plan_title: string;
  sub_type: string;
  start_date: string;
  end_date: string;
  total_sessions: number;
  remaining_sessions: number;
  plan_price: number;
  card_fee: number;
  program_fee: number;
  discount: number;
  total_price: number;
  paid_total: number;
  debt_amount: number;
  has_program: boolean;
  is_active: boolean;
  status: "active" | "reserved" | "completed" | string;
  created_at: string;
}

export interface Transaction {
  id: number;
  member_id?: number | null;
  member_name: string;
  subscription_id?: number | null;
  tx_type: "register" | "renewal" | "program_only" | "debt_settlement" | "drop_in" | string;
  tx_date: string;
  tx_time: string;
  sans_title: string;
  plan_title: string;
  plan_price: number;
  card_fee: number;
  program_fee: number;
  discount: number;
  total_amount: number;
  paid_pos: number;
  paid_cash: number;
  paid_card_to_card: number;
  card_to_card_account: string;
  paid_total: number;
  debt_created: number;
  settled_debt_origin_date: string;
  note: string;
  operator_name: string;
}

export interface Locker {
  id: number;
  number: number;
  status: "free" | "occupied" | "broken" | "disabled" | string;
  current_member_id?: number | null;
  current_member_name: string;
  current_guest_name: string;
  assigned_at?: string | null;
  note: string;
}

export interface CheckinRow {
  id: number;
  member_id?: number | null;
  member_name: string;
  guest_name: string;
  subscription_id?: number | null;
  sans_title: string;
  locker_number?: number | null;
  auth_type: string;
  card_number?: number | null;
  checkin_date: string;
  enter_time: string;
  exit_time?: string | null;
  sessions_left_after?: number | null;
  status: "inside" | "exited" | string;
}

export interface AuditLog {
  id: number;
  log_date: string;
  log_time: string;
  action_type: string;
  member_id?: number | null;
  member_name: string;
  description: string;
  operator_name: string;
}

export interface DeviceConfig {
  id: number;
  title: string;
  ip: string;
  port: number;
  role: "entrance" | "locker" | string;
  is_enabled: boolean;
  connected: boolean;
}

export interface ScanOutcome {
  action: string;
  alert_reason?: string | null;
  member_id?: number | null;
  card_number: number;
  auth_type: string;
  locker_number?: number | null;
  open_profile: boolean;
  open_register: boolean;
  message: string;
}

export interface NotebookResponse {
  date: string;
  transactions: Transaction[];
  audit_logs: AuditLog[];
  total_paid: number;
  total_pos: number;
  total_cash: number;
  total_card_to_card: number;
  total_debt_created: number;
  total_debt_settled: number;
}

export interface MaliReport {
  total_revenue: number;
  total_pos: number;
  total_cash: number;
  total_card_to_card: number;
  total_card_fees: number;
  total_program_fees: number;
  total_drop_in: number;
  total_outstanding_debt: number;
  daily_series: {
    date: string;
    total: number;
    pos: number;
    cash: number;
    card_to_card: number;
  }[];
  debtors: Member[];
}

export interface BankCard {
  id: number;
  name: string;
}

export interface BuffetItem {
  id: number;
  name: string;
  price: number;
  is_active: boolean;
}

export interface BuffetOrderLine {
  item_id: number;
  name: string;
  qty: number;
  unit_price: number;
}

export interface BuffetOrder {
  id: number;
  member_id?: number | null;
  member_name: string;
  checkin_id?: number | null;
  items_summary: string;
  total_amount: number;
  paid_total: number;
  debt_amount: number;
  order_date: string;
  order_time: string;
  is_settled: boolean;
}

export interface FingerprintInfo {
  id: number;
  member_id: number;
  slot_id: number;
  card_ref: number;
  finger_index: number;
  synced_entrance: boolean;
  synced_locker: boolean;
  created_at: string;
}

export interface NetworkDiagReport {
  local_ips: string[];
  has_sensor_subnet: boolean;
  tcp_port_listening: boolean;
  connected_sensors: string[];
  discovered_ips: string[];
  issues: string[];
  ok: boolean;
}

export interface SetupStepResult {
  title: string;
  ok: boolean;
  detail: string;
}

export interface GymSetupReport {
  all_ok: boolean;
  steps: SetupStepResult[];
}

export type FieldVisibility = "required" | "optional" | "hidden";

export interface SettingsMap {
  prices: { drop_in_price: number; card_price: number; program_price: number };
  behavior: {
    show_profile_on_scan: boolean;
    locker_algorithm: "circular" | "lowest" | "manual";
    total_lockers: number;
    tcp_port: number;
  };
  form_fields: {
    father_name?: FieldVisibility;
    national_code: FieldVisibility;
    mobile: FieldVisibility;
    home_phone: FieldVisibility;
    birth_date: FieldVisibility;
    photo: FieldVisibility;
    notes: FieldVisibility;
  };
  security: {
    lock_mali: boolean;
    lock_notebook: boolean;
    lock_settings: boolean;
    lock_drop_in: boolean;
    lock_desk_sans_filter?: boolean;
  };
  gym?: { gym_name: string };
  backup: { folder: string; max_backups: number; auto_backup_on_close: boolean };
  sync: {
    enabled: boolean;
    server_url: string;
    api_key: string;
    interval_minutes: number;
    last_sync_at: string;
  };
}
