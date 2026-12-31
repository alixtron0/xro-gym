import { invoke } from "@tauri-apps/api/core";
import { isTutorialActive, sandboxApi } from "./tutorialSandbox";
import type {
  BankCard,
  BuffetItem,
  BuffetOrder,
  BuffetOrderLine,
  CheckinRow,
  DeviceConfig,
  FingerprintInfo,
  GymSetupReport,
  Locker,
  MaliReport,
  Member,
  MemberInput,
  MemberQuery,
  NetworkDiagReport,
  NotebookResponse,
  PaginatedMembers,
  Plan,
  Sans,
  ScanOutcome,
  SettingsMap,
  Subscription,
  Transaction,
} from "../types";

export const api = {
  listMembers: (query: MemberQuery) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.listMembers(query)) : invoke<PaginatedMembers>("list_members", { query }),
  getMemberDetail: (memberId: number) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.getMemberDetail(memberId)) : invoke<Member>("get_member_detail", { memberId }),
  saveMember: (input: MemberInput) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.saveMember(input)) : invoke<Member>("save_member", { input }),
  deleteMember: (memberId: number) =>
    isTutorialActive() ? Promise.resolve() : invoke<void>("delete_member", { memberId }),
  attachCard: (memberId: number, cardNumber: number) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.getMemberDetail(memberId)) : invoke<Member>("attach_card", { memberId, cardNumber }),
  detachCard: (memberId: number) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.getMemberDetail(memberId)) : invoke<Member>("detach_card", { memberId }),
  startFingerEnroll: (memberId: number) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.enrollFinger(memberId)) : invoke<string>("start_finger_enroll", { memberId }),
  cancelFingerEnroll: () =>
    isTutorialActive() ? Promise.resolve("ثبت اثر انگشت آموزشی لغو شد") : invoke<string>("cancel_finger_enroll"),
  listMemberFingerprints: (memberId: number) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.listMemberFingerprints(memberId)) : invoke<FingerprintInfo[]>("list_member_fingerprints", { memberId }),
  deleteMemberFingerprint: (fingerprintId: number) =>
    isTutorialActive() ? Promise.resolve() : invoke<void>("delete_member_fingerprint", { fingerprintId }),

  registerSubscription: (input: {
    member_id: number;
    sans_id: number;
    plan_id: number | null;
    sub_type: string;
    include_card_fee: boolean;
    include_program_fee: boolean;
    custom_card_fee?: number | null;
    custom_program_fee?: number | null;
    discount: number;
    paid_pos: number;
    paid_cash: number;
    paid_card_to_card: number;
    card_to_card_account: string;
    note: string;
    operator_name: string;
    dev_mode?: boolean;
  }) =>
    isTutorialActive()
      ? Promise.resolve(sandboxApi.registerSubscription(input))
      : invoke<Subscription>("register_subscription", { input }),

  activateSubscriptionNow: (subscriptionId: number) =>
    isTutorialActive() ? Promise.resolve() : invoke<void>("activate_subscription_now", { subscriptionId }),
  deleteSubscription: (subscriptionId: number) =>
    isTutorialActive() ? Promise.resolve() : invoke<void>("delete_subscription", { subscriptionId }),
  deleteTransaction: (txId: number, devMode?: boolean) =>
    isTutorialActive() ? Promise.resolve() : invoke<void>("delete_transaction", { txId, devMode }),

  settleDebt: (input: {
    subscription_id: number;
    member_id: number;
    paid_pos: number;
    paid_cash: number;
    paid_card_to_card: number;
    card_to_card_account: string;
    note: string;
    operator_name: string;
    dev_mode?: boolean;
  }) => (isTutorialActive() ? Promise.resolve(0) : invoke<number>("settle_debt", { input })),

  editSubscription: (
    subscriptionId: number,
    addDays: number,
    addSessions: number,
    operatorName: string,
    reason: string
  ) =>
    isTutorialActive()
      ? Promise.resolve()
      : invoke<void>("edit_subscription", {
          subscriptionId,
          addDays,
          addSessions,
          operatorName,
          reason,
        }),

  getMemberSubscriptions: (memberId: number) =>
    isTutorialActive()
      ? Promise.resolve(sandboxApi.getMemberSubscriptions(memberId))
      : invoke<Subscription[]>("get_member_subscriptions", { memberId }),
  getMemberTransactions: (memberId: number) =>
    isTutorialActive() ? Promise.resolve([]) : invoke<Transaction[]>("get_member_transactions", { memberId }),
  getMemberCheckins: (memberId: number) =>
    isTutorialActive() ? Promise.resolve([]) : invoke<CheckinRow[]>("get_member_checkins", { memberId }),

  handleScan: (
    cardOrFingerId: number,
    authType: string,
    deviceId = 9,
    sourceIp?: string,
    cmdLow?: number
  ) =>
    invoke<ScanOutcome>("handle_scan", {
      cardOrFingerId,
      authType,
      deviceId,
      sourceIp,
      cmdLow,
    }),
  listTodayCheckins: (date?: string) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.listTodayCheckins()) : invoke<CheckinRow[]>("list_today_checkins", { date }),
  manualCheckin: (memberId: number) =>
    isTutorialActive() ? Promise.resolve("ورود دستی آموزشی ثبت شد") : invoke<string>("manual_checkin", { memberId }),
  manualCheckout: (checkinId: number) =>
    isTutorialActive() ? Promise.resolve() : invoke<void>("manual_checkout", { checkinId }),
  switchMemberLocker: (memberId: number, newLockerNumber: number) =>
    isTutorialActive()
      ? Promise.resolve(`کمد به شماره ${newLockerNumber} تغییر یافت (آموزشی)`)
      : invoke<string>("switch_member_locker", { memberId, newLockerNumber }),
  createDropIn: (input: {
    guest_name: string;
    paid_pos: number;
    paid_cash: number;
    paid_card_to_card: number;
    card_to_card_account: string;
    assign_locker: boolean;
    manual_locker_number: number | null;
    temp_finger_slot: number | null;
    note: string;
    dev_mode?: boolean;
  }) => (isTutorialActive() ? Promise.resolve(7) : invoke<number | null>("create_drop_in", { input })),
  startDropInFingerEnroll: () =>
    isTutorialActive() ? Promise.resolve(951) : invoke<number>("start_drop_in_finger_enroll"),
  endSansCheckoutAll: (sansId: number | null) =>
    isTutorialActive() ? Promise.resolve(0) : invoke<number>("end_sans_checkout_all", { sansId }),

  listLockers: () =>
    isTutorialActive() ? Promise.resolve(sandboxApi.listLockers()) : invoke<Locker[]>("list_lockers"),
  updateLockerStatus: (number: number, status: string, note: string) => {
    if (isTutorialActive()) {
      sandboxApi.updateLockerStatus(number, status, note);
      return Promise.resolve();
    }
    return invoke<void>("update_locker_status", { number, status, note });
  },
  resizeLockers: (total: number) =>
    isTutorialActive() ? Promise.resolve() : invoke<void>("resize_lockers", { total }),
  openLocker: (number: number) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.openLocker(number)) : invoke<string>("open_locker", { number }),
  bulkReleaseLockers: (numbers: number[]) =>
    isTutorialActive() ? Promise.resolve(numbers.length) : invoke<number>("bulk_release_lockers", { numbers }),
  bulkOpenLockers: (numbers: number[]) =>
    isTutorialActive() ? Promise.resolve("کمدهای انتخاب‌شده در حالت آموزش باز شدند") : invoke<string>("bulk_open_lockers", { numbers }),

  getNotebook: (date?: string) =>
    isTutorialActive() ? Promise.resolve(sandboxApi.getNotebook()) : invoke<NotebookResponse>("get_notebook", { date }),
  getMaliReport: (days = 30) => invoke<MaliReport>("get_mali_report", { days }),

  getAllSettings: () => invoke<SettingsMap>("get_all_settings"),
  saveSetting: (key: string, value: unknown) =>
    invoke<void>("save_setting", { key, value }),
  verifyPassword: (password: string) =>
    invoke<boolean>("verify_password", { password }),
  changePassword: (oldPassword: string, newPassword: string) =>
    invoke<void>("change_password", { oldPassword, newPassword }),

  listSans: () => invoke<Sans[]>("list_sans"),
  saveSans: (sans: Sans) => invoke<number>("save_sans", { sans }),
  deleteSans: (id: number) => invoke<void>("delete_sans", { id }),
  listPlans: () => invoke<Plan[]>("list_plans"),
  savePlan: (plan: Plan) => invoke<number>("save_plan", { plan }),
  deletePlan: (id: number) => invoke<void>("delete_plan", { id }),
  listDevices: () => invoke<DeviceConfig[]>("list_devices"),
  saveDevice: (device: DeviceConfig) => invoke<void>("save_device", { device }),
  deleteDevice: (id: number) => invoke<void>("delete_device", { id }),
  triggerBackup: () => invoke<string>("trigger_backup"),
  testSensorBeep: (deviceId: number, ip: string) =>
    invoke<string>("test_sensor_beep", { deviceId, ip }),
  pushCloudSync: () => invoke<string>("push_cloud_sync"),
  listBankCards: () => invoke<BankCard[]>("list_bank_cards"),
  saveBankCard: (name: string) => invoke<number>("save_bank_card", { name }),
  updateBankCard: (id: number, name: string) =>
    invoke<void>("update_bank_card", { id, name }),
  deleteBankCard: (id: number) => invoke<void>("delete_bank_card", { id }),
  diagnoseNetwork: () => invoke<NetworkDiagReport>("diagnose_network"),
  autoFixNetwork: () => invoke<string>("auto_fix_network"),
  applyTemplate: (templateId: string, gymName: string) =>
    invoke<string>("apply_template", { templateId, gymName }),
  optimizeSensorFingerprints: () => invoke<string>("optimize_sensor_fingerprints"),
  gymArrivalSetup: () => invoke<GymSetupReport>("gym_arrival_setup"),

  listBuffetItems: () =>
    isTutorialActive()
      ? Promise.resolve<BuffetItem[]>([
          { id: 1, name: "قهوه", price: 60000, is_active: true },
          { id: 2, name: "آب کوچک", price: 15000, is_active: true },
          { id: 3, name: "آب بزرگ", price: 25000, is_active: true },
        ])
      : invoke<BuffetItem[]>("list_buffet_items"),
  saveBuffetItem: (item: BuffetItem) =>
    isTutorialActive() ? Promise.resolve(item.id || 10) : invoke<number>("save_buffet_item", { item }),
  deleteBuffetItem: (id: number) =>
    isTutorialActive() ? Promise.resolve() : invoke<void>("delete_buffet_item", { id }),
  createBuffetOrder: (input: {
    member_id: number | null;
    member_name: string;
    checkin_id: number | null;
    lines: BuffetOrderLine[];
    paid_pos: number;
    paid_cash: number;
    paid_card_to_card: number;
    card_to_card_account: string;
    note: string;
    dev_mode?: boolean;
  }) =>
    isTutorialActive()
      ? Promise.resolve<BuffetOrder>({
          id: 999,
          member_id: input.member_id,
          member_name: input.member_name,
          checkin_id: input.checkin_id,
          items_summary: input.lines.map((l) => `${l.name} × ${l.qty}`).join("، "),
          total_amount: input.lines.reduce((s, l) => s + l.qty * l.unit_price, 0),
          paid_total: input.paid_pos + input.paid_cash + input.paid_card_to_card,
          debt_amount: Math.max(
            0,
            input.lines.reduce((s, l) => s + l.qty * l.unit_price, 0) -
              (input.paid_pos + input.paid_cash + input.paid_card_to_card)
          ),
          order_date: new Date().toISOString().slice(0, 10),
          order_time: "12:00:00",
          is_settled: true,
        })
      : invoke<BuffetOrder>("create_buffet_order", { input }),
  listMemberBuffetOrders: (memberId: number) =>
    isTutorialActive() ? Promise.resolve<BuffetOrder[]>([]) : invoke<BuffetOrder[]>("list_member_buffet_orders", { memberId }),
  settleBuffetOrder: (input: {
    order_id: number;
    paid_pos: number;
    paid_cash: number;
    paid_card_to_card: number;
    card_to_card_account: string;
    dev_mode?: boolean;
  }) => (isTutorialActive() ? Promise.resolve(0) : invoke<number>("settle_buffet_order", { input })),
};
