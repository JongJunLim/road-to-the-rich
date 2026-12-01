/**
 * Expense Analysis 달력 — 일별 수입·지출 + 주별 합계
 *
 * 규칙
 *  - 원천은 스냅샷 ledger_daily (일 × owner, 이체 제외). 월 합계 = 화면 1 수입·지출
 *  - 한 주는 일요일 ~ 토요일. 주 합계는 '그 달에 속한 날'만 더함 (앞·뒤 달 날짜는 빈 칸)
 *  - 주 번호는 ISO 8601 주차 — ISO 주는 월요일에 시작하므로, 일요일 시작 줄은 그 줄의 월요일(일요일 + 1일) 주차를 표시
 *    (월~토 6일이 같은 ISO 주라서 그 줄을 가장 잘 대표함). 해에 따라 W53 이 있음 (예: 2026년)
 *  - 대분류 필터: expense_daily(일 × 항목)에서 고른 대분류만 더한 지출. 수입은 분류와 무관하므로 0 (화면에서 숨김)
 *  - 날짜 계산은 모두 UTC 로 해서 브라우저 시간대와 무관하게 같은 결과
 */
import type { ExpenseDailyRow, LedgerDailyRow, OwnerFilter } from "./schema";

export interface CalDay {
  date: string; // YYYY-MM-DD
  day: number; // 1 ~ 31
  weekday: number; // 0 = 일 ~ 6 = 토
  income: number;
  expense: number;
  hasData: boolean; // 그 날 거래가 한 건이라도 있음
}

export interface CalWeek {
  isoYear: number;
  isoWeek: number;
  days: (CalDay | null)[]; // 길이 7 (일~토), 다른 달 날짜는 null
  income: number;
  expense: number;
}

export interface MonthCalendar {
  ym: string;
  weeks: CalWeek[];
  income: number;
  expense: number;
  hasData: boolean; // 그 달에 (선택한 사람의) 일별 데이터가 있음
  maxExpense: number; // 그 달 하루 최대 지출 (지출 강도 색 단계용)
  filtered: boolean; // 대분류 필터 적용 (수입 제외)
}

const DAY_MS = 86_400_000;

function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fmt(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

const ownerOk = (owner: OwnerFilter) => (r: { owner: string }) => owner === "all" || r.owner === owner;

/** ISO 8601 주차 — 목요일이 속한 해가 ISO 연도 */
export function isoWeek(date: string): { year: number; week: number } {
  const t = toUtc(date);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // 월 = 0 ~ 일 = 6
  const thursday = t + (3 - dow) * DAY_MS;
  const year = new Date(thursday).getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  return { year, week: 1 + Math.floor((thursday - jan1) / DAY_MS / 7) };
}

/** 'W48' 형식 */
export function weekLabel(w: Pick<CalWeek, "isoWeek">): string {
  return `W${w.isoWeek}`;
}

/** 일별 데이터가 있는 첫 날 (없으면 null) */
export function dailyFirstDate(rows: LedgerDailyRow[]): string | null {
  let first: string | null = null;
  for (const r of rows) if (first === null || r.date < first) first = r.date;
  return first;
}

/**
 * ym 달력 — owner = 'all' 이면 두 사람 합
 * mains 를 주고 items(일 × 항목)가 있으면 그 대분류 지출만, 수입은 0
 */
export function monthCalendar(
  rows: LedgerDailyRow[],
  ym: string,
  owner: OwnerFilter,
  items: ExpenseDailyRow[] = [],
  mains: string[] = [],
): MonthCalendar {
  const filtered = mains.length > 0 && items.length > 0;
  const ok = ownerOk(owner);
  const byDate = new Map<string, { income: number; expense: number }>();
  const add = (date: string, income: number, expense: number) => {
    const cur = byDate.get(date) ?? { income: 0, expense: 0 };
    cur.income += income;
    cur.expense += expense;
    byDate.set(date, cur);
  };
  if (filtered) {
    const pick = new Set(mains);
    for (const r of items) if (r.date.startsWith(ym) && ok(r) && pick.has(r.main)) add(r.date, 0, r.amount);
  } else {
    for (const r of rows) if (r.date.startsWith(ym) && ok(r)) add(r.date, r.income, r.expense);
  }

  const first = toUtc(`${ym}-01`);
  const [y, m] = ym.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const start = first - new Date(first).getUTCDay() * DAY_MS; // 그 주 일요일

  const weeks: CalWeek[] = [];
  let income = 0;
  let expense = 0;
  let maxExpense = 0;
  for (let ws = start; ws < first + daysInMonth * DAY_MS; ws += 7 * DAY_MS) {
    const iso = isoWeek(fmt(ws + DAY_MS)); // 그 줄의 월요일
    const week: CalWeek = { isoYear: iso.year, isoWeek: iso.week, days: [], income: 0, expense: 0 };
    for (let i = 0; i < 7; i++) {
      const date = fmt(ws + i * DAY_MS);
      if (!date.startsWith(ym)) {
        week.days.push(null);
        continue;
      }
      const v = byDate.get(date);
      const day: CalDay = { date, day: Number(date.slice(8)), weekday: i, income: v?.income ?? 0, expense: v?.expense ?? 0, hasData: !!v };
      week.days.push(day);
      week.income += day.income;
      week.expense += day.expense;
      maxExpense = Math.max(maxExpense, day.expense);
    }
    income += week.income;
    expense += week.expense;
    weeks.push(week);
  }
  return { ym, weeks, income, expense, hasData: byDate.size > 0, maxExpense, filtered };
}

/** 지출 강도 단계 0~4 — 그 달 최대 지출 대비 제곱근 비율 (목돈 하루 때문에 나머지 날이 모두 흐려지지 않게) */
export function expenseLevel(expense: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (expense <= 0 || max <= 0) return 0;
  const r = Math.sqrt(expense / max);
  return r >= 0.75 ? 4 : r >= 0.5 ? 3 : r >= 0.3 ? 2 : 1;
}

export interface DayLine {
  owner: string;
  main: string;
  sub: string;
  item: string;
  amount: number;
}

/** 그날 지출 상세 (큰 순) — mains 를 주면 그 대분류만 */
export function dayItems(items: ExpenseDailyRow[], date: string, owner: OwnerFilter, mains: string[] = []): DayLine[] {
  const pick = new Set(mains);
  const ok = ownerOk(owner);
  return items
    .filter((r) => r.date === date && ok(r) && (!pick.size || pick.has(r.main)))
    .map(({ owner: o, main, sub, item, amount }) => ({ owner: o, main, sub, item, amount }))
    .sort((a, b) => b.amount - a.amount || a.main.localeCompare(b.main, "ko") || a.item.localeCompare(b.item, "ko"));
}

/** 이전·다음 달 (목록 안에서만, 없으면 null) */
export function adjacentMonth(months: string[], ym: string, step: -1 | 1): string | null {
  const i = months.indexOf(ym);
  return i < 0 ? null : (months[i + step] ?? null);
}
