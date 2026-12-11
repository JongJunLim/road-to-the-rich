/**
 * 📌 데이터 계약 v3 — 파이프라인(Python)과 웹앱(TS)이 공유하는 유일한 약속
 *
 * v2 변경: ledger 를 '월 × owner × 구분(kind) × 대분류(category)' 행으로 세분화 (카테고리 필터용)
 * v3 변경: 화면 2(Year End Tax Settlement)용 year_end_monthly / year_end_annual 추가
 *          → 두 섹션은 선택 항목이라 v2 스냅샷도 그대로 읽힘 (웹을 먼저 배포해도 화면 1은 정상)
 * v3 추가: Investment 화면용 investment_product (월 × owner × 종목) — 선택 항목이라 버전 번호는 유지
 * v3 추가: Expense Analysis 화면용 expense_item (월 × owner × 대분류 × 중분류 × 항목) — 선택 항목
 * v3 추가: Data Guide 화면용 payment_method · payment_method_expense (결제수단 매핑 현황·지출) — 선택 항목
 * v3 추가: Expense Analysis 달력용 ledger_daily (일 × owner 수입·지출, 2025-02 부터) — 선택 항목
 *          · expense_daily (일 × owner × 대분류 × 중분류 × 항목 지출) — 달력 대분류 필터·날짜 펼치기용, 선택 항목
 * v3 추가: Road To The Rich 자산 구성용 asset_class (월 × owner × 자산 분류, '부채' 포함) — 선택 항목 (v2.5)
 * v3 추가: Year End 연말정산 가이드용 tax_rate (연도별 과세표준 구간·세율·누진공제) — 선택 항목 (v2.6)
 *          · year_end_annual.earned_income_deduction (근로소득공제) — 선택 필드 (v2.6)
 * v3 추가: Year End 연봉·인센티브 히스토리 compensation (연도 × owner × 회사, 빈칸은 null) — 선택 항목 (v2.7)
 *
 * - 생성: pipeline/export_snapshot.py (실데이터), pipeline/generate_demo.py (데모)
 * - 모든 금액은 원 단위 정수, 월은 'YYYY-MM'
 * - 비율(수익률 등)은 담지 않는다 → Owner 합산 후 웹앱에서 계산해야 정확하기 때문
 * - 스키마를 바꾸면 version을 올리고 양쪽을 함께 수정한다
 */

export type OwnerId = "bbang" | "bbyak";
export type OwnerFilter = OwnerId | "all";

export interface OwnerInfo {
  id: OwnerId;
  label: string;
}

export interface AssetRow {
  ym: string;
  owner: OwnerId;
  asset: number;
}

export interface InvestmentRow {
  ym: string;
  owner: OwnerId;
  principal: number;
  valuation: number;
}

/** Investment 화면 — 월 × owner × 종목 (월 마지막 스냅샷, 같은 종목은 증권사 합산) */
export interface InvestmentProductRow {
  ym: string;
  owner: OwnerId;
  product: string;
  principal: number;
  valuation: number;
}

/** Expense Analysis 화면 — 월 × owner × 대분류 × 중분류 × 항목(description) 지출 순액 */
export interface ExpenseItemRow {
  ym: string;
  owner: OwnerId;
  main: string; // category_main (빈 값은 '미분류')
  sub: string; // category_sub (빈 값은 '미분류')
  item: string; // description (빈 값은 '(내용 없음)')
  amount: number; // 양수 = 지출, 같은 달 환불이 더 크면 음수
}

/** Expense Analysis 달력 — 일 × owner 수입·지출 (이체 제외, 월 합계 = 화면 1 수입·지출) */
export interface LedgerDailyRow {
  date: string; // 'YYYY-MM-DD'
  owner: OwnerId;
  income: number;
  expense: number; // 환불이 더 큰 날은 음수
}

/** Expense Analysis 달력 상세 — 일 × owner × 대분류 × 중분류 × 항목 지출 순액 (날짜 × owner 합계 = ledger_daily.expense) */
export interface ExpenseDailyRow {
  date: string; // 'YYYY-MM-DD'
  owner: OwnerId;
  main: string;
  sub: string;
  item: string;
  amount: number; // 같은 날 환불이 더 크면 음수
}

/**
 * 자산 구성 — 월 × owner × 자산 분류 (BigQuery asset_class_map 기준)
 * '부채' 행은 부채 금액(양수), 나머지 행의 합 = asset 섹션 금액. '분류 전' = 상품 구분 없이 합계만 있는 예전 달, 'Unmapped' = 매핑 규칙 없음
 */
export interface AssetClassRow {
  ym: string;
  owner: OwnerId;
  asset_class: string;
  amount: number;
}

/** 결제수단 그룹 — BigQuery 매핑 테이블 payment_method_map 기준, 표에 없으면 Unmapped */
export type PaymentGroup = "Account" | "Debit" | "Credit" | "Cash" | "Etc" | "Unmapped";
export const PAYMENT_GROUPS: PaymentGroup[] = ["Account", "Debit", "Credit", "Cash", "Etc", "Unmapped"];

/** Data Guide — owner × 결제수단 사용 현황 (전체 기간) */
export interface PaymentMethodRow {
  owner: OwnerId;
  pm: string;
  group: PaymentGroup;
  n: number; // 거래 건수 (수입·지출·이체 모두)
  n_expense: number; // 그중 지출 건수
  first_date: string; // YYYY-MM-DD
  last_date: string;
}

/** Data Guide — 월 × owner × 결제수단 지출 순액 */
export interface PaymentExpenseRow {
  ym: string;
  owner: OwnerId;
  pm: string;
  group: PaymentGroup;
  amount: number;
}

export type LedgerKind = "income" | "expense" | "transfer_in" | "transfer_out";

export interface LedgerRow {
  ym: string;
  owner: OwnerId;
  kind: LedgerKind;
  category: string; // 원천 category_main (빈 값은 '미분류')
  amount: number; // 모든 kind 에서 양수 (지출·이체(지출)은 부호를 뒤집어 저장)
}

/** 화면 2 월별 지표 (원 단위, 양수) */
// card_legacy: 2021-08 ~ 2025-01 결제수단 정보가 없는 카드 지출 (카드 합계·추이에만 포함)
export type YearEndMetric = "gross" | "tax_paid" | "net" | "credit" | "debit" | "card_legacy";

export interface YearEndMonthlyRow {
  year: number; // 귀속연도 (급여는 fiscal_year, 가계부는 거래일 — 1월 상여금은 전년도)
  month: number; // 1~12
  owner: OwnerId;
  metric: YearEndMetric;
  amount: number;
}

/** 화면 2 연도별 원천징수영수증 요약 (연말정산이 끝난 해만 존재) */
export interface YearEndAnnualRow {
  year: number;
  owner: OwnerId;
  gross_pay: number;
  tax_paid: number;
  income_deduction: number;
  tax_base: number;
  calculated_tax: number;
  tax_reduction: number;
  tax_credit: number;
  determined_tax: number;
  refund_or_additional: number; // 양수 = 추가 징수, 음수 = 환급
  earned_income_deduction?: number; // 그중 근로소득공제 (v2.6 — 예전 스냅샷엔 없음)
}

/** Year End 연봉·인센티브 히스토리 (BigQuery prd_compensation_history) — 한 해에 이직하면 2줄, 빈칸은 null */
export interface CompensationRow {
  year: number;
  owner: OwnerId;
  company: string | null;
  start_date: string | null; // 'YYYY-MM-DD' — 같은 해 여러 줄의 순서
  career_year: number | null;
  age: number | null;
  position: string | null;
  grade: string | null;
  contract_salary: number | null; // 계약연봉 (원)
  net_monthly_pay: number | null; // 세후 월소득 (원)
  incentive_amount: number | null; // 그 해 인센티브 합계 (원)
  note: string | null;
}

/** 연말정산 가이드 — 귀속연도별 종합소득세 세율표 (BigQuery prd_comprehensive_income_tax_rate_table) */
export interface TaxRateRow {
  year: number;
  label: string; // '1,400만원 초과 ~ 5,000만원 이하'
  rate: number; // 세율 % (6, 15, 24 …)
  deduction: number; // 누진공제 (원)
}

export interface Snapshot {
  version: 2 | 3;
  source: "banksalad" | "demo";
  generated_at: string;
  data_updated_at: string | null;
  owners: OwnerInfo[];
  asset: AssetRow[];
  investment: InvestmentRow[];
  ledger: LedgerRow[];
  year_end_monthly?: YearEndMonthlyRow[];
  year_end_annual?: YearEndAnnualRow[];
  investment_product?: InvestmentProductRow[];
  expense_item?: ExpenseItemRow[];
  payment_method?: PaymentMethodRow[];
  payment_method_expense?: PaymentExpenseRow[];
  ledger_daily?: LedgerDailyRow[];
  expense_daily?: ExpenseDailyRow[];
  asset_class?: AssetClassRow[];
  tax_rate?: TaxRateRow[];
  compensation?: CompensationRow[];
}

/** 런타임 최소 검증 — 계약이 깨진 JSON이 화면까지 가지 않게 */
export function assertSnapshot(x: unknown): asserts x is Snapshot {
  const s = x as Partial<Snapshot> | null;
  if (!s || (s.version !== 2 && s.version !== 3))
    throw new Error("snapshot: 지원하지 않는 버전입니다 (2·3만 지원). 파이프라인과 웹앱 버전을 맞춰 주세요.");
  for (const key of ["asset", "investment", "ledger", "owners"] as const) {
    if (!Array.isArray(s[key])) throw new Error(`snapshot: '${key}' 배열이 없습니다.`);
  }
  const bad = [...s.asset!, ...s.investment!, ...s.ledger!].find(
    (r) => typeof r.ym !== "string" || !/^\d{4}-\d{2}$/.test(r.ym),
  );
  if (bad) throw new Error(`snapshot: 잘못된 월 형식 ${JSON.stringify(bad)}`);
  const kinds = new Set(["income", "expense", "transfer_in", "transfer_out"]);
  const badKind = s.ledger!.find((r) => !kinds.has(r.kind));
  if (badKind) throw new Error(`snapshot: 알 수 없는 ledger kind ${JSON.stringify(badKind)}`);

  for (const key of [
    "year_end_monthly",
    "year_end_annual",
    "investment_product",
    "expense_item",
    "payment_method",
    "payment_method_expense",
    "ledger_daily",
    "expense_daily",
    "asset_class",
    "tax_rate",
    "compensation",
  ] as const) {
    if (s[key] !== undefined && !Array.isArray(s[key])) throw new Error(`snapshot: '${key}' 는 배열이어야 합니다.`);
  }
  const metrics = new Set(["gross", "tax_paid", "net", "credit", "debit", "card_legacy"]);
  const badYe = (s.year_end_monthly ?? []).find(
    (r) => !metrics.has(r.metric) || !Number.isInteger(r.year) || r.month < 1 || r.month > 12,
  );
  if (badYe) throw new Error(`snapshot: 잘못된 year_end_monthly 행 ${JSON.stringify(badYe)}`);
  const badIp = (s.investment_product ?? []).find(
    (r) => typeof r.ym !== "string" || !/^\d{4}-\d{2}$/.test(r.ym) || typeof r.product !== "string" || !r.product,
  );
  if (badIp) throw new Error(`snapshot: 잘못된 investment_product 행 ${JSON.stringify(badIp)}`);
  const badEx = (s.expense_item ?? []).find(
    (r) =>
      typeof r.ym !== "string" ||
      !/^\d{4}-\d{2}$/.test(r.ym) ||
      !r.main ||
      !r.sub ||
      !r.item ||
      typeof r.amount !== "number",
  );
  if (badEx) throw new Error(`snapshot: 잘못된 expense_item 행 ${JSON.stringify(badEx)}`);
  const badPm = (s.payment_method ?? []).find(
    (r) =>
      !r.pm ||
      !PAYMENT_GROUPS.includes(r.group) ||
      typeof r.n !== "number" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(r.first_date ?? "") ||
      !/^\d{4}-\d{2}-\d{2}$/.test(r.last_date ?? ""),
  );
  if (badPm) throw new Error(`snapshot: 잘못된 payment_method 행 ${JSON.stringify(badPm)}`);
  const badPe = (s.payment_method_expense ?? []).find(
    (r) => !/^\d{4}-\d{2}$/.test(r.ym ?? "") || !r.pm || !PAYMENT_GROUPS.includes(r.group) || typeof r.amount !== "number",
  );
  if (badPe) throw new Error(`snapshot: 잘못된 payment_method_expense 행 ${JSON.stringify(badPe)}`);
  const badLd = (s.ledger_daily ?? []).find(
    (r) => !/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? "") || typeof r.income !== "number" || typeof r.expense !== "number",
  );
  if (badLd) throw new Error(`snapshot: 잘못된 ledger_daily 행 ${JSON.stringify(badLd)}`);
  const badEd = (s.expense_daily ?? []).find(
    (r) => !/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? "") || !r.main || !r.sub || !r.item || typeof r.amount !== "number",
  );
  if (badEd) throw new Error(`snapshot: 잘못된 expense_daily 행 ${JSON.stringify(badEd)}`);
  const badAc = (s.asset_class ?? []).find((r) => !/^\d{4}-\d{2}$/.test(r.ym ?? "") || !r.asset_class || typeof r.amount !== "number");
  if (badAc) throw new Error(`snapshot: 잘못된 asset_class 행 ${JSON.stringify(badAc)}`);
  const badTr = (s.tax_rate ?? []).find((r) => !Number.isInteger(r.year) || typeof r.rate !== "number" || typeof r.deduction !== "number");
  if (badTr) throw new Error(`snapshot: 잘못된 tax_rate 행 ${JSON.stringify(badTr)}`);
  const numOrNull = (v: unknown) => v === null || typeof v === "number";
  const owners = new Set((s.owners ?? []).map((o) => o.id));
  const badCp = (s.compensation ?? []).find(
    (r) => !Number.isInteger(r.year) || !owners.has(r.owner) || !numOrNull(r.contract_salary) || !numOrNull(r.net_monthly_pay) || !numOrNull(r.incentive_amount),
  );
  if (badCp) throw new Error(`snapshot: 잘못된 compensation 행 ${JSON.stringify(badCp)}`);
}
