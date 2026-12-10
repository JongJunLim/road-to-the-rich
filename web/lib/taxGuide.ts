import type { OwnerFilter, OwnerId, Snapshot, TaxRateRow, YearEndAnnualRow } from "./schema";
import {
  CHECKLIST,
  DETECT,
  ruleFor,
  type CardRule,
  type ChecklistItem,
  type ChecklistVariant,
  type DetectKey,
  type YearRule,
} from "./taxRules";

/**
 * Year End 연말정산 가이드 (v2.6) — 선택한 귀속연도 × 사용자 필터로 모든 내용을 다시 계산
 *
 *  - 세율표: snapshot.tax_rate (없는 연도면 가장 가까운 이전 연도)
 *  - 세법 규칙·체크리스트 문구: taxRules.ts
 *  - 사람별 값: 급여·세금은 급여명세서/원천징수영수증, 카드·지출은 가계부 (전체 = 사람별로 나눠 표시)
 *  - 연말정산 전인 해: 총급여는 데이터가 있는 달까지를 12개월로 환산, 과세표준은 전년 소득공제를 적용한 추정치
 */

const M = 10_000;
const LIMIT_70M = 7000 * M;
const LIMIT_120M = 12000 * M;

/* ------------------------------------------------------------------ */
/* 세율표                                                               */
/* ------------------------------------------------------------------ */
export interface Bracket {
  lower: number; // 이 구간 시작 (초과)
  upper: number | null; // 이 구간 끝 (이하), 마지막 구간은 null
  rate: number; // 0.15
  deduction: number; // 표에 적힌 누진공제
  expectedDeduction: number; // 앞 구간과 이어지려면 필요한 누진공제 (표 값 검증용)
  label: string;
}

/** '1억5천만원' · '1,400만원' · '10억원' → 원 */
export function parseKrw(text: string): number | null {
  const t = text.replace(/[,\s원]/g, "");
  const m = t.match(/^(?:(\d+)억)?(?:(\d+)천)?(\d+)?만?$/); // 1억5천만 · 1400만 · 10억
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  return (Number(m[1] ?? 0) * 1e8) + (Number(m[2] ?? 0) * 1e7) + (Number(m[3] ?? 0) * 1e4);
}

/** 구간 문구에서 상한(이하) 금액 — '1,400만원 초과 ~ 5,000만원 이하' → 50,000,000, '10억원 초과' → null */
export function upperFromLabel(label: string): number | null {
  const m = label.match(/([\d,억천만]+원?)\s*이하/);
  return m ? parseKrw(m[1]) : null;
}

/**
 * 세율표 → 구간. 구간 경계는 문구(…이하)에서 읽고, 누진공제는 표 값을 그대로 씀
 * expectedDeduction 으로 표의 누진공제가 앞 구간과 이어지는지 검증 (다르면 화면에 '확인 필요' 표시)
 */
export function bracketsFrom(rows: TaxRateRow[]): Bracket[] {
  const sorted = [...rows].sort((a, b) => a.rate - b.rate);
  const uppers = sorted.map((r, i) => (i === sorted.length - 1 ? null : upperFromLabel(r.label)));
  const out: Bracket[] = [];
  sorted.forEach((r, i) => {
    const lower = i === 0 ? 0 : (uppers[i - 1] ?? 0);
    const prev = out[i - 1];
    const expected = prev ? Math.round(prev.expectedDeduction + lower * (r.rate / 100 - prev.rate)) : 0;
    out.push({ lower, upper: uppers[i], rate: r.rate / 100, deduction: r.deduction, expectedDeduction: expected, label: r.label });
  });
  return out;
}

/** 표의 누진공제가 법정 산식과 다른 구간 (BigQuery 기준표 오타 확인용) */
export function deductionMismatches(brackets: Bracket[]): Bracket[] {
  return brackets.filter((b) => Math.abs(b.deduction - b.expectedDeduction) > 1);
}

/** 선택 연도 세율표 — 없으면 가장 가까운 이전 연도, 그것도 없으면 가장 오래된 연도 */
export function taxTable(s: Snapshot, year: number): { year: number; exact: boolean; brackets: Bracket[] } | null {
  const rows = s.tax_rate ?? [];
  if (!rows.length) return null;
  const years = [...new Set(rows.map((r) => r.year))].sort((a, b) => a - b);
  const use = years.includes(year) ? year : (years.filter((y) => y < year).pop() ?? years[0]);
  return { year: use, exact: use === year, brackets: bracketsFrom(rows.filter((r) => r.year === use)) };
}

export function bracketIndex(brackets: Bracket[], base: number): number {
  const i = brackets.findIndex((b) => b.upper === null || base <= b.upper);
  return i < 0 ? brackets.length - 1 : i;
}

/** 산출세액 = 과세표준 × 세율 − 누진공제 */
export function calcTax(brackets: Bracket[], base: number): number {
  if (!brackets.length || base <= 0) return 0;
  const b = brackets[bracketIndex(brackets, base)];
  return Math.max(0, Math.round(base * b.rate - b.expectedDeduction)); // 법정 산식(구간 연속) 기준 — 표 오타 영향 없음
}

/** 근로소득공제 (법정 산식, 2020년부터 같음 · 한도 2,000만 원) */
export function earnedIncomeDeduction(gross: number): number {
  const g = Math.max(0, gross);
  let d: number;
  if (g <= 500 * M) d = g * 0.7;
  else if (g <= 1500 * M) d = 350 * M + (g - 500 * M) * 0.4;
  else if (g <= 4500 * M) d = 750 * M + (g - 1500 * M) * 0.15;
  else if (g <= 10000 * M) d = 1200 * M + (g - 4500 * M) * 0.05;
  else d = 1475 * M + (g - 10000 * M) * 0.02;
  return Math.round(Math.min(d, 2000 * M));
}

/* ------------------------------------------------------------------ */
/* 카드 공제                                                            */
/* ------------------------------------------------------------------ */
export interface CardInput {
  gross: number;
  credit: number; // 신용카드 (결제수단 구분 전 카드 지출 포함)
  debit: number; // 체크카드
  transit: number; // 그중 대중교통 (가계부 분류 기준)
  kids?: number;
}

export interface CardResult {
  threshold: number; // 최저사용금액 = 총급여 × 25%
  used: number;
  toThreshold: number; // 문턱까지 남은 금액 (넘었으면 0)
  raw: number; // 한도 적용 전 공제 계산액
  baseLimit: number;
  basic: number; // 기본한도 안 공제
  extra: number; // 대중교통 추가 공제
  total: number;
  reachedBase: boolean;
  debitToFill: number; // 기본한도를 채우려면 체크카드로 더 써야 하는 금액 (도달했으면 0)
  parts: { credit: number; debit: number; transit: number }; // 문턱 넘은 금액 (공제율 곱하기 전)
}

export function baseLimitOf(rule: CardRule, gross: number, kids = 0): number {
  const b = rule.baseLimit;
  let limit = gross <= LIMIT_70M ? b.upTo70m : b.over120m !== undefined && gross > LIMIT_120M ? b.over120m : b.over70m;
  if (rule.perChild && kids > 0) {
    const per = gross <= LIMIT_70M ? rule.perChild.upTo70m : rule.perChild.over70m;
    limit += per * Math.min(kids, rule.perChild.maxChildren);
  }
  return limit;
}

export function extraLimitOf(rule: CardRule, gross: number): number {
  if (!rule.extraLimit) return 100 * M; // 2022년까지 항목별 한도 → 대중교통 100만 원 기준
  return gross <= LIMIT_70M ? rule.extraLimit.upTo70m : rule.extraLimit.over70m;
}

/**
 * 최저사용금액은 신용카드 → 체크카드 → 대중교통 순서로 먼저 채움 (국세청 계산 순서와 같은 방향)
 * 대중교통은 가계부 분류 금액을 신용카드 결제분에서 먼저 떼어 냄
 */
export function cardDeduction(rule: CardRule, x: CardInput): CardResult {
  const r = rule.rates;
  const transit = Math.max(0, Math.min(x.transit, x.credit + x.debit));
  const tFromCredit = Math.min(transit, x.credit);
  const c = x.credit - tFromCredit;
  const d = x.debit - (transit - tFromCredit);
  const threshold = Math.round(x.gross * 0.25);

  let rem = threshold;
  const take = (v: number) => {
    const over = Math.max(v - rem, 0);
    rem = Math.max(rem - v, 0);
    return over;
  };
  const cEx = take(c);
  const dEx = take(d);
  const tEx = take(transit);

  const raw = cEx * r.credit + dEx * r.debit + tEx * r.transit;
  const baseLimit = baseLimitOf(rule, x.gross, x.kids);
  const basic = Math.min(raw, baseLimit);
  const extra = Math.min(raw - basic, tEx * r.transit, extraLimitOf(rule, x.gross));
  const used = x.credit + x.debit;
  return {
    threshold,
    used,
    toThreshold: Math.max(threshold - used, 0),
    raw: Math.round(raw),
    baseLimit,
    basic: Math.round(basic),
    extra: Math.round(extra),
    total: Math.round(basic + extra),
    reachedBase: raw >= baseLimit,
    debitToFill: raw >= baseLimit ? 0 : Math.round((baseLimit - raw) / r.debit) + Math.max(threshold - used, 0),
    parts: { credit: Math.round(cEx), debit: Math.round(dEx), transit: Math.round(tEx) },
  };
}

/* ------------------------------------------------------------------ */
/* 사람별 가이드 모델                                                    */
/* ------------------------------------------------------------------ */
export type GrossBasis = "annual" | "monthly" | "annualized";

export interface FlowStep {
  key: string;
  label: string;
  value: number | null;
  tone?: "deduct" | "result" | "warn" | "good";
  note?: string;
}

export interface PersonGuide {
  owner: OwnerId;
  label: string;
  settled: boolean; // 원천징수영수증(연말정산 결과)이 있는 해
  hasPay: boolean; // 급여 데이터가 있는지 (없으면 카드 사용액만 표시)
  gross: number | null;
  grossBasis: GrossBasis | null;
  throughMonth: number | null; // 올해 데이터 마지막 달
  annual: YearEndAnnualRow | null;
  taxBase: number | null; // 실제(정산 후) 또는 추정
  taxBaseEstimated: boolean;
  bracket: number | null; // 세율표 구간 index
  marginalRate: number | null; // 0.15
  flow: FlowStep[];
  card: {
    credit: number;
    debit: number;
    legacy: number; // 결제수단 구분 전 카드 지출 (신용카드로 계산)
    transit: number;
    throughMonth: number | null;
    result: CardResult | null;
    saving: number | null; // 대략적인 세금 효과 = 공제액 × 한계세율 × 1.1
  };
}

export type CheckStatus = "data" | "check" | "na";

export interface CheckPerson {
  owner: OwnerId;
  label: string;
  status: CheckStatus;
  detail: string | null;
}

export interface CheckRow {
  item: ChecklistItem;
  rule: string;
  people: CheckPerson[];
}

export interface TaxGuideModel {
  year: number;
  isCurrent: boolean;
  isPast: boolean; // 이미 정산이 끝난 해
  rule: YearRule;
  ruleExact: boolean;
  table: { year: number; exact: boolean; brackets: Bracket[] } | null;
  people: PersonGuide[];
  checklist: CheckRow[];
  hiddenItems: string[]; // 이 연도에 없는 체크리스트 항목
}

const inRange = (year: number, from?: number, to?: number) => (from === undefined || year >= from) && (to === undefined || year <= to);

export function variantFor(item: ChecklistItem, year: number): ChecklistVariant {
  return item.variants.find((v) => inRange(year, v.from, v.to)) ?? item.variants[item.variants.length - 1];
}

function monthlySum(s: Snapshot, owner: OwnerId, year: number, metric: string): { sum: number; last: number | null } {
  let sum = 0;
  let last: number | null = null;
  for (const r of s.year_end_monthly ?? []) {
    if (r.year !== year || r.owner !== owner || r.metric !== metric) continue;
    sum += r.amount;
    last = Math.max(last ?? 0, r.month);
  }
  return { sum, last };
}

function annualRow(s: Snapshot, owner: OwnerId, year: number): YearEndAnnualRow | null {
  const rows = (s.year_end_annual ?? []).filter((r) => r.year === year && r.owner === owner);
  if (!rows.length) return null;
  const out = { ...rows[0] };
  for (const r of rows.slice(1)) {
    for (const k of Object.keys(out) as (keyof YearEndAnnualRow)[]) {
      if (typeof out[k] === "number" && typeof r[k] === "number" && k !== "year") (out[k] as number) += r[k] as number;
    }
  }
  return out;
}

/** 가계부 지출 합계 (expense_item 대분류·중분류 패턴) */
export function expenseFor(s: Snapshot, owner: OwnerId, year: number, key: DetectKey): number {
  const d = DETECT[key];
  if (d.source !== "expense") return 0;
  const prefix = `${year}-`;
  let sum = 0;
  for (const r of s.expense_item ?? []) {
    if (r.owner !== owner || !r.ym.startsWith(prefix)) continue;
    if (d.main && !d.main.test(r.main)) continue;
    if (d.sub && !d.sub.test(r.sub)) continue;
    sum += r.amount;
  }
  return Math.max(0, Math.round(sum));
}

/** 자산 보유 여부 — 그 해 마지막 달 잔액 */
export function assetFor(s: Snapshot, owner: OwnerId, year: number, key: DetectKey): number {
  const d = DETECT[key];
  if (d.source !== "asset") return 0;
  const rows = (s.asset_class ?? []).filter((r) => r.owner === owner && r.ym.startsWith(`${year}-`));
  if (!rows.length) return 0;
  const lastYm = rows.reduce((m, r) => (r.ym > m ? r.ym : m), "");
  return rows.filter((r) => r.ym === lastYm && d.assetClass.test(r.asset_class)).reduce((a, r) => a + r.amount, 0);
}

const won = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}원`;
const man = (v: number) => `${Math.round(v / M).toLocaleString("ko-KR")}만 원`;

function buildPerson(s: Snapshot, owner: OwnerId, label: string, year: number, nowYear: number, rule: YearRule, table: TaxGuideModel["table"]): PersonGuide {
  const annual = annualRow(s, owner, year);
  const prevAnnual = annualRow(s, owner, year - 1);
  const pay = monthlySum(s, owner, year, "gross");
  const taxPaid = monthlySum(s, owner, year, "tax_paid");

  let gross: number | null = null;
  let grossBasis: GrossBasis | null = null;
  if (annual && annual.gross_pay > 0) {
    gross = annual.gross_pay;
    grossBasis = "annual";
  } else if (pay.sum > 0 && pay.last !== null) {
    const partial = year === nowYear && pay.last < 12;
    gross = partial ? Math.round((pay.sum / pay.last) * 12) : pay.sum;
    grossBasis = partial ? "annualized" : "monthly";
  }
  const settled = !!annual;
  const brackets = table?.brackets ?? [];

  // 과세표준 — 정산 후는 실제, 전이면 (총급여 − 근로소득공제 − 전년 그 밖의 소득공제) 추정
  let taxBase: number | null = null;
  let taxBaseEstimated = false;
  const flow: FlowStep[] = [];
  if (annual) {
    const earned = annual.earned_income_deduction ?? earnedIncomeDeduction(annual.gross_pay);
    const other = annual.income_deduction - earned;
    taxBase = annual.tax_base;
    flow.push(
      { key: "gross", label: "총급여", value: annual.gross_pay },
      { key: "earned", label: "− 근로소득공제", value: earned, tone: "deduct", note: annual.earned_income_deduction === undefined ? "법정 산식" : undefined },
      { key: "other", label: "− 소득공제 (인적·카드·주택 등)", value: other, tone: "deduct" },
      { key: "base", label: "= 과세표준", value: annual.tax_base, tone: "result" },
      { key: "calc", label: "× 세율 − 누진공제 = 산출세액", value: annual.calculated_tax },
      { key: "credit", label: "− 세액감면·세액공제", value: annual.tax_reduction + annual.tax_credit, tone: "deduct" },
      { key: "determined", label: "= 결정세액 (지방세 10% 포함)", value: annual.determined_tax, tone: "result" },
      {
        key: "refund",
        label: annual.refund_or_additional > 0 ? "기납부 대비 추가 납부" : "기납부 대비 환급",
        value: Math.abs(annual.refund_or_additional),
        tone: annual.refund_or_additional > 0 ? "warn" : "good",
        note: `기납부 ${won(annual.tax_paid)}`,
      },
    );
  } else if (gross !== null) {
    const earned = earnedIncomeDeduction(gross);
    const prevOther = prevAnnual ? prevAnnual.income_deduction - (prevAnnual.earned_income_deduction ?? earnedIncomeDeduction(prevAnnual.gross_pay)) : null;
    const other = prevOther ?? 150 * M; // 전년 자료가 없으면 본인 기본공제 150만 원만
    taxBase = Math.max(0, gross - earned - other);
    taxBaseEstimated = true;
    const calc = calcTax(brackets, taxBase);
    flow.push(
      { key: "gross", label: grossBasis === "annualized" ? `총급여 (1~${pay.last}월 → 12개월 환산)` : "총급여", value: gross },
      { key: "earned", label: "− 근로소득공제", value: earned, tone: "deduct", note: "법정 산식" },
      { key: "other", label: "− 소득공제 (인적·카드·주택 등)", value: other, tone: "deduct", note: prevOther !== null ? `${year - 1}년 실적 적용` : "본인 기본공제만" },
      { key: "base", label: "= 과세표준 (추정)", value: taxBase, tone: "result" },
      { key: "calc", label: "× 세율 − 누진공제 = 산출세액 (추정)", value: calc },
      { key: "credit", label: "− 세액감면·세액공제", value: null, note: "정산 전" },
      { key: "determined", label: "= 결정세액", value: null, note: "정산 전" },
      { key: "paid", label: "기납부 세액 (급여명세서)", value: taxPaid.sum || null, note: taxPaid.last ? `1~${taxPaid.last}월` : undefined },
    );
  }
  const bracket = taxBase !== null && brackets.length ? bracketIndex(brackets, taxBase) : null;
  const marginalRate = bracket !== null ? brackets[bracket].rate : null;

  // 카드
  const credit = monthlySum(s, owner, year, "credit");
  const debit = monthlySum(s, owner, year, "debit");
  const legacy = monthlySum(s, owner, year, "card_legacy");
  const transit = expenseFor(s, owner, year, "transit");
  const cardLast = Math.max(credit.last ?? 0, debit.last ?? 0, legacy.last ?? 0) || null;
  const result = gross !== null ? cardDeduction(rule.card, { gross, credit: credit.sum + legacy.sum, debit: debit.sum, transit }) : null;

  return {
    owner,
    label,
    settled,
    hasPay: gross !== null,
    gross,
    grossBasis,
    throughMonth: year === nowYear ? Math.max(pay.last ?? 0, cardLast ?? 0) || null : null,
    annual,
    taxBase,
    taxBaseEstimated,
    bracket,
    marginalRate,
    flow,
    card: {
      credit: credit.sum,
      debit: debit.sum,
      legacy: legacy.sum,
      transit,
      throughMonth: year === nowYear ? cardLast : null,
      result,
      saving: result && marginalRate !== null ? Math.round(result.total * marginalRate * 1.1) : null,
    },
  };
}

function checkFor(s: Snapshot, item: ChecklistItem, v: ChecklistVariant, p: PersonGuide, year: number): CheckPerson {
  const base = { owner: p.owner, label: p.label };
  if (v.maxGross !== undefined && p.gross !== null && p.gross > v.maxGross)
    return { ...base, status: "na", detail: `총급여 ${man(v.maxGross)} 초과로 대상 아님` };

  if (item.tab === "card" && item.id === "card") {
    const r = p.card.result;
    if (!r) return { ...base, status: "check", detail: "총급여 데이터가 없어 계산 불가" };
    if (r.used <= r.threshold) return { ...base, status: "check", detail: `문턱까지 ${man(r.threshold - r.used)} 남음` };
    return { ...base, status: "data", detail: `예상 공제 ${man(r.total)}${r.reachedBase ? " · 기본한도 도달" : ""}` };
  }
  if (!item.detect) return { ...base, status: "check", detail: null };

  const d = DETECT[item.detect];
  if (d.source === "asset") {
    const amt = assetFor(s, p.owner, year, item.detect);
    return amt > 0 ? { ...base, status: "data", detail: `${d.label} 보유` } : { ...base, status: "check", detail: null };
  }
  const amt = expenseFor(s, p.owner, year, item.detect);
  if (amt <= 0) return { ...base, status: "check", detail: null };
  if (item.id === "medical" && p.gross !== null) {
    const floor = Math.round(p.gross * 0.03);
    return amt > floor
      ? { ...base, status: "data", detail: `${d.label} ${man(amt)} · 문턱(총급여 3%) ${man(floor)} 초과` }
      : { ...base, status: "na", detail: `${d.label} ${man(amt)} · 문턱(총급여 3%) ${man(floor)} 미달 예상` };
  }
  return { ...base, status: "data", detail: `${d.label} ${amt >= M ? man(amt) : won(amt)}` };
}

export function buildTaxGuide(s: Snapshot, year: number, owner: OwnerFilter, nowYear: number): TaxGuideModel {
  const { rule, exact } = ruleFor(year);
  const table = taxTable(s, year);
  const owners = s.owners.filter((o) => owner === "all" || o.id === owner);
  const people = owners.map((o) => buildPerson(s, o.id, o.label, year, nowYear, rule, table));

  const checklist: CheckRow[] = [];
  const hiddenItems: string[] = [];
  for (const item of CHECKLIST) {
    if (!inRange(year, item.from, item.to)) {
      hiddenItems.push(item.title);
      continue;
    }
    const v = variantFor(item, year);
    checklist.push({ item, rule: v.rule, people: people.map((p) => checkFor(s, item, v, p, year)) });
  }
  return { year, isCurrent: year === nowYear, isPast: year < nowYear, rule, ruleExact: exact, table, people, checklist, hiddenItems };
}
