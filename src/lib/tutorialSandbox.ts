import type {
  CheckinRow,
  FingerprintInfo,
  Locker,
  Member,
  MemberInput,
  MemberQuery,
  NotebookResponse,
  PaginatedMembers,
  Subscription,
  Transaction,
} from "../types";

let active = false;

export const isTutorialActive = () => active;

let mockMembers: Member[] = [];
let mockSubs: Subscription[] = [];
let mockCheckins: CheckinRow[] = [];
let mockLockers: Locker[] = [];
let mockFingers: FingerprintInfo[] = [];
let mockTxs: Transaction[] = [];

export function setTutorialSandbox(enabled: boolean) {
  active = enabled;
  if (!enabled) return;
  const today = new Date().toISOString().slice(0, 10);
  mockMembers = [
    {
      id: 9001,
      virtual_card_id: 909001,
      first_name: "علی",
      last_name: "رضایی",
      national_code: "0012345678",
      mobile: "09121112233",
      home_phone: "",
      gender: "male",
      birth_date: "1996-05-10",
      photo_base64: "",
      notes: "عضو نمونه آموزشی",
      is_active: true,
      is_blocked: false,
      is_dev: false,
      created_at: today,
      card_number: 46282,
      finger_count: 1,
      total_debt: 300000,
      active_sub_end: today,
      active_sub_sessions: 0,
      active_sans_title: "آقایان",
    },
    {
      id: 9002,
      virtual_card_id: 909002,
      first_name: "مریم",
      last_name: "کریمی",
      national_code: "",
      mobile: "09123334455",
      home_phone: "",
      gender: "female",
      birth_date: "",
      photo_base64: "",
      notes: "",
      is_active: true,
      is_blocked: false,
      is_dev: false,
      created_at: today,
      card_number: 46290,
      finger_count: 1,
      total_debt: 0,
      active_sub_end: "2027-01-15",
      active_sub_sessions: 9,
      active_sans_title: "بانوان صبح",
    },
  ];
  mockSubs = [
    {
      id: 8001,
      member_id: 9001,
      sans_id: 3,
      sans_title: "آقایان",
      plan_id: 14,
      plan_title: "۱۲ جلسه آقایان",
      sub_type: "new",
      start_date: "2026-11-20",
      end_date: today,
      total_sessions: 12,
      remaining_sessions: 0,
      plan_price: 1600000,
      card_fee: 0,
      program_fee: 0,
      discount: 0,
      total_price: 1600000,
      paid_total: 1300000,
      debt_amount: 300000,
      has_program: false,
      is_active: true,
      status: "active",
      created_at: today,
    },
  ];
  mockCheckins = [
    {
      id: 7001,
      member_id: 9002,
      member_name: "مریم کریمی",
      guest_name: "",
      sans_title: "بانوان صبح",
      locker_number: 5,
      auth_type: "card",
      card_number: 46290,
      checkin_date: today,
      enter_time: "09:15:00",
      exit_time: null,
      sessions_left_after: 9,
      status: "inside",
    },
  ];
  mockLockers = Array.from({ length: 24 }, (_, i) => ({
    id: i + 1,
    number: i + 1,
    status: i + 1 === 5 ? "occupied" : i + 1 === 8 ? "broken" : "free",
    current_member_id: i + 1 === 5 ? 9002 : null,
    current_member_name: i + 1 === 5 ? "مریم کریمی" : "",
    current_guest_name: "",
    note: i + 1 === 8 ? "قفل خراب" : "",
  }));
  mockFingers = [
    {
      id: 6001,
      member_id: 9001,
      slot_id: 120,
      card_ref: 46282,
      finger_index: 1,
      synced_entrance: true,
      synced_locker: true,
      created_at: today,
    },
  ];
  mockTxs = [
    {
      id: 5001,
      member_id: 9001,
      member_name: "علی رضایی",
      subscription_id: 8001,
      tx_type: "register",
      tx_date: today,
      tx_time: "18:50:00",
      sans_title: "آقایان",
      plan_title: "۱۲ جلسه آقایان",
      plan_price: 1600000,
      card_fee: 0,
      program_fee: 0,
      discount: 0,
      total_amount: 1600000,
      paid_pos: 1000000,
      paid_cash: 300000,
      paid_card_to_card: 0,
      card_to_card_account: "",
      paid_total: 1300000,
      debt_created: 300000,
      settled_debt_origin_date: "",
      note: "تراکنش نمونه آموزشی",
      operator_name: "اپراتور",
    },
  ];
}

export const sandboxApi = {
  listMembers(q: MemberQuery): PaginatedMembers {
    const s = (q.search ?? "").trim();
    const items = mockMembers.filter((m) => {
      if (s && !`${m.first_name} ${m.last_name} ${m.mobile} ${m.card_number ?? ""}`.includes(s)) return false;
      if (q.gender && q.gender !== "all" && m.gender !== q.gender) return false;
      if (q.debt_status === "debtor" && m.total_debt <= 0) return false;
      return true;
    });
    return { items, total_count: items.length, total_all: mockMembers.length, page: 1, page_size: 50 };
  },
  getMemberDetail(id: number): Member {
    return mockMembers.find((m) => m.id === id) ?? mockMembers[0];
  },
  saveMember(input: MemberInput): Member {
    const existing = input.id ? mockMembers.find((m) => m.id === input.id) : null;
    if (existing) {
      Object.assign(existing, input);
      return { ...existing };
    }
    const created: Member = {
      id: 9000 + mockMembers.length + 1,
      virtual_card_id: 909000 + mockMembers.length + 1,
      first_name: input.first_name,
      last_name: input.last_name,
      national_code: input.national_code,
      mobile: input.mobile,
      home_phone: input.home_phone,
      gender: input.gender,
      birth_date: input.birth_date,
      photo_base64: "",
      notes: input.notes,
      is_active: true,
      is_blocked: input.is_blocked,
      is_dev: false,
      created_at: new Date().toISOString().slice(0, 10),
      card_number: input.card_number ?? null,
      finger_count: 0,
      total_debt: 0,
    };
    mockMembers = [created, ...mockMembers];
    return created;
  },
  listMemberFingerprints(id: number): FingerprintInfo[] {
    return mockFingers.filter((f) => f.member_id === id);
  },
  enrollFinger(id: number): string {
    const slot = 800 + mockFingers.length + 1;
    mockFingers.push({
      id: 6000 + mockFingers.length + 1,
      member_id: id,
      slot_id: slot,
      card_ref: 900000 + id,
      finger_index: 2,
      synced_entrance: true,
      synced_locker: true,
      created_at: new Date().toISOString().slice(0, 10),
    });
    const m = mockMembers.find((x) => x.id === id);
    if (m) m.finger_count += 1;
    return `اثر انگشت آموزشی ثبت شد (اسلات ${slot} — بدون ارسال به سنسور واقعی)`;
  },
  getMemberSubscriptions(id: number): Subscription[] {
    return mockSubs.filter((s) => s.member_id === id);
  },
  registerSubscription(input: { member_id: number; sans_id: number; paid_pos: number; paid_cash: number; paid_card_to_card: number }): Subscription {
    const today = new Date().toISOString().slice(0, 10);
    const paid = input.paid_pos + input.paid_cash + input.paid_card_to_card;
    const sub: Subscription = {
      id: 8000 + mockSubs.length + 1,
      member_id: input.member_id,
      sans_id: input.sans_id,
      sans_title: "آقایان",
      plan_id: 14,
      plan_title: "۱۲ جلسه آموزشی",
      sub_type: "renewal",
      start_date: today,
      end_date: "2027-01-20",
      total_sessions: 12,
      remaining_sessions: 12,
      plan_price: 1600000,
      card_fee: 0,
      program_fee: 0,
      discount: 0,
      total_price: 1600000,
      paid_total: paid,
      debt_amount: Math.max(0, 1600000 - paid),
      has_program: false,
      is_active: true,
      status: "active",
      created_at: today,
    };
    mockSubs = [sub, ...mockSubs];
    return sub;
  },
  listTodayCheckins: () => [...mockCheckins],
  listLockers: () => [...mockLockers],
  updateLockerStatus(num: number, status: string, note: string) {
    mockLockers = mockLockers.map((l) =>
      l.number === num
        ? { ...l, status, note, current_member_id: status === "free" ? null : l.current_member_id, current_member_name: status === "free" ? "" : l.current_member_name }
        : l
    );
  },
  openLocker: (num: number) => `کمد ${num} در حالت آموزش باز شد (هیچ فرمانی به سنسور واقعی فرستاده نشد)`,
  getNotebook(): NotebookResponse {
    const today = new Date().toISOString().slice(0, 10);
    return {
      date: today,
      transactions: [...mockTxs],
      audit_logs: [],
      total_paid: 1300000,
      total_pos: 1000000,
      total_cash: 300000,
      total_card_to_card: 0,
      total_debt_created: 300000,
      total_debt_settled: 0,
    };
  },
};
