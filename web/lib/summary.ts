/**
 * Road To The Rich 요약 계산 (v2.5) — 순자산 KPI · 자산 구성 · 순자산 변동 분해 · 이번 달 한 줄 요약
 *
 * 규칙
 *  - 원천은 스냅샷 asset_class (월 × owner × 자산 분류, '부채' 포함). 자산 분류 합계 = asset 섹션 금액
 *  - 순자산 = 자산 − 부채. 부채 행이 없는 사람·달은 부채 0
 *  - 전월 대비는 화면 1 KPI 와 같이 '두 달 모두 데이터가 있는 사람끼리' (like-for-like)
 *  - 구성 비율은 자산(부채 제외) 기준, 금액이 0 이하인 분류는 비율에서 뺌
 *  - 한 줄 요약의 저축률은 카테고리 필터와 무관하게 전체 수입 − 전체 지출 (이체 제외)
 */
import { DEFAULT_ALERT_RULE, spendAlerts } from "./expense";
import { formatCompactKRW, formatPct } from "./format";
import { monthsEndingAt, shiftMonth } from "./metrics";
import type { AssetClassRow, ExpenseItemRow, LedgerRow, OwnerFilter, OwnerId } from "./schema";

export const DEBT_CLASS = "부채";
/** 화면 표시 순서 (매핑 테이블에서 새 이름이 생기면 금액 순으로 뒤에 붙음) */
export const ASSET_CLASS_ORDER = ["주식·ETF", "ISA·예수금", "전세보증금", "입출금", "청약·적금", "연금·보험", "분류 전", "Unmapped"];

export interface ClassLine {
  cls: string;
  amount: number; // 이번 달 (선택한 사람 전체)
  share: number | null; // 자산 합계 대비 (0 이하인 분류는 null)
  diff: number | null; // 전월 대비 (비교 가능한 사람끼리). 비교할 사람이 없으면 null
}

export interface AssetComposition {
  ym: string;
  hasData: boolean;
  asset: number; // 자산 합계 (부채 제외)
  debt: number;
  net: number;
  lines: ClassLine[]; // ASSET_CLASS_ORDER 순
  /** 비교 가능한 사람 기준 전월·이번 달 */
  prevNet: number | null;
  curNetComparable: number | null;
  netDiff: number | null;
  debtDiff: number | null;
  excluded: OwnerId[]; // 이번 달엔 있지만 전월이 없어 비교에서 뺀 사람
}

/** '2026-11' → '11월' */
const shiftMonthLabel = (ym: string) => `${Number(ym.slice(5))}월`;

const ownerOk = (owner: OwnerFilter) => (r: { owner: string }) => owner === "all" || r.owner === owner;

function classOrder(a: string, b: string, amount: Map<string, number>): number {
  const ia = ASSET_CLASS_ORDER.indexOf(a);
  const ib = ASSET_CLASS_ORDER.indexOf(b);
  if (ia >= 0 && ib >= 0) return ia - ib;
  if (ia >= 0) return -1;
  if (ib >= 0) return 1;
  return (amount.get(b) ?? 0) - (amount.get(a) ?? 0);
}

/** ym 자산 구성 + 순자산 + 전월 대비 (like-for-like) */
export function assetComposition(rows: AssetClassRow[], ym: string, owner: OwnerFilter): AssetComposition {
  const prevYm = shiftMonth(ym, -1);
  const ok = ownerOk(owner);
  const cur = rows.filter((r) => r.ym === ym && ok(r));
  const prev = rows.filter((r) => r.ym === prevYm && ok(r));
  const curOwners = new Set(cur.map((r) => r.owner));
  const prevOwners = new Set(prev.map((r) => r.owner));
  const comparable = new Set([...curOwners].filter((o) => prevOwners.has(o)));
  const excluded = comparable.size ? [...curOwners].filter((o) => !prevOwners.has(o)) : [];

  const sum = (list: AssetClassRow[], pick: (r: AssetClassRow) => boolean) => list.filter(pick).reduce((a, r) => a + r.amount, 0);
  const byClass = (list: AssetClassRow[]) => {
    const m = new Map<string, number>();
    for (const r of list) if (r.asset_class !== DEBT_CLASS) m.set(r.asset_class, (m.get(r.asset_class) ?? 0) + r.amount);
    return m;
  };
  const amounts = byClass(cur);
  const curCmp = byClass(cur.filter((r) => comparable.has(r.owner)));
  const prevCmp = byClass(prev.filter((r) => comparable.has(r.owner)));

  const asset = sum(cur, (r) => r.asset_class !== DEBT_CLASS);
  const debt = sum(cur, (r) => r.asset_class === DEBT_CLASS);
  const positive = [...amounts.values()].filter((v) => v > 0).reduce((a, v) => a + v, 0);

  const classes = [...new Set([...amounts.keys(), ...prevCmp.keys()])].sort((a, b) => classOrder(a, b, amounts));
  const lines: ClassLine[] = classes.map((cls) => {
    const amount = amounts.get(cls) ?? 0;
    return {
      cls,
      amount,
      share: amount > 0 && positive > 0 ? amount / positive : null,
      diff: comparable.size ? (curCmp.get(cls) ?? 0) - (prevCmp.get(cls) ?? 0) : null,
    };
  });

  let prevNet: number | null = null;
  let curNetComparable: number | null = null;
  let debtDiff: number | null = null;
  if (comparable.size) {
    const inCmp = (r: AssetClassRow) => comparable.has(r.owner);
    const net = (list: AssetClassRow[]) =>
      sum(list, (r) => inCmp(r) && r.asset_class !== DEBT_CLASS) - sum(list, (r) => inCmp(r) && r.asset_class === DEBT_CLASS);
    prevNet = net(prev);
    curNetComparable = net(cur);
    debtDiff = sum(cur, (r) => inCmp(r) && r.asset_class === DEBT_CLASS) - sum(prev, (r) => inCmp(r) && r.asset_class === DEBT_CLASS);
  }
  return {
    ym,
    hasData: cur.length > 0,
    asset,
    debt,
    net: asset - debt,
    lines,
    prevNet,
    curNetComparable,
    netDiff: prevNet !== null && curNetComparable !== null ? curNetComparable - prevNet : null,
    debtDiff,
    excluded,
  };
}

/* ---------------- 순자산 변동 분해 (폭포) ---------------- */

export interface ChangeStep {
  label: string;
  value: number; // 순자산에 준 영향 (+ 늘림, − 줄임). 부채가 늘면 −
  kind: "class" | "debt" | "other";
}

export interface NetChange {
  start: number; // 전월 순자산 (비교 가능한 사람)
  end: number; // 이번 달 순자산 (비교 가능한 사람)
  steps: ChangeStep[];
}

/** 전월 순자산 → 분류별 증감(영향 큰 순 topN) + 기타 + 부채 → 이번 달 순자산. 비교할 수 없으면 null */
export function netChange(c: AssetComposition, topN = 5): NetChange | null {
  if (c.prevNet === null || c.curNetComparable === null) return null;
  const moves = c.lines.filter((l) => l.diff !== null && l.diff !== 0).sort((a, b) => Math.abs(b.diff!) - Math.abs(a.diff!));
  const steps: ChangeStep[] = moves.slice(0, topN).map((l) => ({ label: l.cls, value: l.diff!, kind: "class" }));
  const rest = moves.slice(topN);
  if (rest.length) steps.push({ label: `기타 ${rest.length}개`, value: rest.reduce((a, l) => a + l.diff!, 0), kind: "other" });
  if (c.debtDiff) steps.push({ label: c.debtDiff > 0 ? "부채 증가" : "부채 감소", value: -c.debtDiff, kind: "debt" });
  return { start: c.prevNet, end: c.curNetComparable, steps };
}

/* ---------------- 이번 달 한 줄 요약 ---------------- */

export type Tone = "good" | "bad" | "neutral";

export interface SummaryLine {
  id: "asset" | "saving" | "expense";
  tone: Tone;
  lead: string; // 굵게 보일 핵심
  detail: string; // 이어지는 설명
  target: "change" | "ledger" | "expense"; // 누르면 이동할 곳
}

const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatCompactKRW(Math.abs(v))}`;
const toneOf = (v: number | null, goodWhenUp: boolean): Tone => (!v ? "neutral" : v > 0 === goodWhenUp ? "good" : "bad");

/** 순자산 문장 — 변화액 + 가장 큰 원인 분류 (같은 방향일 때만 비중 표시) */
export function assetLine(c: AssetComposition): SummaryLine | null {
  if (!c.hasData) return null;
  const head = `순자산 ${formatCompactKRW(c.net)}`;
  if (c.netDiff === null) return { id: "asset", tone: "neutral", lead: head, detail: "전월 데이터가 없어 비교하지 않았어요", target: "change" };
  if (c.netDiff === 0) return { id: "asset", tone: "neutral", lead: `${head}, 전월과 같음`, detail: "", target: "change" };
  const up = c.netDiff > 0;
  const lead = `${head}, 전월보다 ${formatCompactKRW(Math.abs(c.netDiff))} ${up ? "증가" : "감소"}`;
  const steps = netChange(c, 99)?.steps.filter((s) => s.kind !== "other") ?? [];
  const main = steps.filter((s) => s.value > 0 === up).sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  let detail = "";
  if (main) {
    const share = main.value / c.netDiff;
    detail = share > 0 && share <= 1 ? `${main.label} ${signed(main.value)}이 ${Math.round(share * 100)}%` : `가장 큰 요인은 ${main.label} ${signed(main.value)}`;
  }
  if (c.excluded.length) detail += `${detail ? " · " : ""}전월 데이터가 없는 사람은 비교에서 뺌`;
  return { id: "asset", tone: up ? "good" : "bad", lead, detail, target: "change" };
}

export interface SavingStats {
  ym: string;
  income: number;
  expense: number;
  net: number;
  rate: number | null;
  avgRate: number | null; // 최근 12개월(그 달 포함) 합계 기준 저축률
}

/** 저축 — 카테고리 필터와 무관하게 전체 수입 − 전체 지출 (이체 제외) */
export function savingStats(rows: LedgerRow[], ym: string, owner: OwnerFilter): SavingStats {
  const ok = ownerOk(owner);
  const totals = (m: string) => {
    let income = 0;
    let expense = 0;
    for (const r of rows) {
      if (r.ym !== m || !ok(r)) continue;
      if (r.kind === "income") income += r.amount;
      else if (r.kind === "expense") expense += r.amount;
    }
    return { income, expense };
  };
  const t = totals(ym);
  let inc12 = 0;
  let net12 = 0;
  for (const m of monthsEndingAt(ym, 12)) {
    const x = totals(m);
    inc12 += x.income;
    net12 += x.income - x.expense;
  }
  const net = t.income - t.expense;
  return { ym, income: t.income, expense: t.expense, net, rate: t.income > 0 ? net / t.income : null, avgRate: inc12 > 0 ? net12 / inc12 : null };
}

export function savingLine(s: SavingStats | null): SummaryLine | null {
  if (!s || (s.income === 0 && s.expense === 0)) return null;
  const m = shiftMonthLabel(s.ym);
  const avg = s.avgRate !== null ? ` · 최근 12개월 ${formatPct(s.avgRate)}` : "";
  if (s.net < 0) {
    return {
      id: "saving",
      tone: "bad",
      lead: `${m} 적자 ${signed(s.net)}`,
      detail: `지출 ${formatCompactKRW(s.expense)}이 수입 ${formatCompactKRW(s.income)}보다 많음${avg}`,
      target: "ledger",
    };
  }
  return {
    id: "saving",
    tone: s.rate !== null && s.avgRate !== null && s.rate < s.avgRate ? "neutral" : "good",
    lead: `${m} 순저축 ${signed(s.net)} · 저축률 ${formatPct(s.rate)}`,
    detail: `수입 ${formatCompactKRW(s.income)} − 지출 ${formatCompactKRW(s.expense)}${avg}`,
    target: "ledger",
  };
}

/** 지출 문장 — 전월 대비(비교 가능한 사람) + Expense 점검 포인트 1위 (중분류까지만, 항목명은 쓰지 않음) */
export function expenseLine(
  expense: { current: number | null; diff: number | null },
  ym: string | null,
  items: ExpenseItemRow[],
  owner: OwnerFilter,
): SummaryLine | null {
  if (!ym || expense.current === null) return null;
  const m = shiftMonthLabel(ym);
  const lead =
    expense.diff === null || expense.diff === 0
      ? `${m} 지출 ${formatCompactKRW(expense.current)}`
      : `${m} 지출 ${formatCompactKRW(expense.current)}, 전월보다 ${formatCompactKRW(Math.abs(expense.diff))} ${expense.diff > 0 ? "증가" : "감소"}`;
  let detail = "";
  if (items.length) {
    const subs = spendAlerts(items, ym, owner, DEFAULT_ALERT_RULE).alerts.filter((a) => a.level === "sub");
    detail = subs.length ? `점검 포인트 ${subs.length}건 · 가장 큰 것 ${subs[0].main} › ${subs[0].sub} ${signed(subs[0].diff)}` : "평소보다 크게 늘어난 지출 없음";
  }
  return { id: "expense", tone: toneOf(expense.diff, false), lead, detail, target: "expense" };
}
