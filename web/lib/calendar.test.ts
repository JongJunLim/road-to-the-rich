// 실행: npm test — Expense Analysis 달력 계산 규칙 회귀 테스트
import assert from "node:assert/strict";
import { adjacentMonth, dailyFirstDate, dayItems, expenseLevel, isoWeek, monthCalendar, weekLabel } from "./calendar";
import type { ExpenseDailyRow, LedgerDailyRow } from "./schema";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}
console.log("calendar");

test("ISO 주차: 연말·연초 경계와 W53", () => {
  assert.deepEqual(isoWeek("2026-01-01"), { year: 2026, week: 1 }); // 목요일 → 그 해 W1
  assert.deepEqual(isoWeek("2025-12-29"), { year: 2026, week: 1 }); // 월요일이지만 다음 해 W1
  assert.deepEqual(isoWeek("2026-11-02"), { year: 2026, week: 45 });
  assert.deepEqual(isoWeek("2026-12-28"), { year: 2026, week: 53 }); // 2026 은 53주
  assert.deepEqual(isoWeek("2027-01-03"), { year: 2026, week: 53 }); // 일요일은 앞 주
  assert.deepEqual(isoWeek("2027-01-04"), { year: 2027, week: 1 });
  assert.deepEqual(isoWeek("2021-01-03"), { year: 2020, week: 53 });
});

const row = (
  date: string,
  owner: "bbang" | "bbyak",
  income: number,
  expense: number,
): LedgerDailyRow => ({ date, owner, income, expense });
// 2026-11 실데이터(빵준) 일부 — 뱅크샐러드 달력 캡처와 같은 값
const rows: LedgerDailyRow[] = [
  row("2026-11-01", "bbang", 368, 127_814),
  row("2026-11-03", "bbang", 12, 0),
  row("2026-11-07", "bbang", 57, 589_923),
  row("2026-11-25", "bbang", 3_226_202, 21_020),
  row("2026-11-30", "bbang", 216, 431_676),
  row("2026-11-09", "bbyak", 0, -114_950), // 환불이 더 큰 날
  row("2026-11-13", "bbyak", 2_316_012, 9_570),
  row("2026-10-31", "bbang", 999, 999), // 다른 달 — 제외
];

test("2026-11: 일요일 시작 5줄, 주 번호는 그 줄 월요일 기준 (W45~W49)", () => {
  const c = monthCalendar(rows, "2026-11", "bbang");
  assert.equal(c.weeks.length, 5);
  assert.deepEqual(c.weeks.map(weekLabel), ["W45", "W46", "W47", "W48", "W49"]);
  assert.equal(c.weeks[0].days[0]?.date, "2026-11-01"); // 11/1 은 일요일
  assert.deepEqual(
    c.weeks[4].days.map((d) => d?.day ?? null),
    [29, 30, null, null, null, null, null],
  );
});

test("일·주·월 합계 — 그 달 날짜만, 다른 달은 빈 칸", () => {
  const c = monthCalendar(rows, "2026-11", "bbang");
  assert.equal(c.weeks[0].income, 368 + 12 + 57);
  assert.equal(c.weeks[0].expense, 127_814 + 589_923);
  assert.equal(c.income, 368 + 12 + 57 + 3_226_202 + 216);
  assert.equal(c.expense, 127_814 + 589_923 + 21_020 + 431_676);
  assert.equal(c.maxExpense, 589_923);
  const d3 = c.weeks[0].days[2]!;
  assert.equal(d3.hasData, true); // 지출 0 이어도 수입이 있으면 데이터 있음
  assert.equal(c.weeks[0].days[1]!.hasData, false); // 11/2 행 없음
});

test("전체 = 두 사람 합, 환불이 더 큰 날은 음수 지출", () => {
  const all = monthCalendar(rows, "2026-11", "all");
  const bbyak = monthCalendar(rows, "2026-11", "bbyak");
  assert.equal(
    all.income,
    monthCalendar(rows, "2026-11", "bbang").income + bbyak.income,
  );
  const nov9 = bbyak.weeks[1].days[1]!;
  assert.equal(nov9.date, "2026-11-09");
  assert.equal(nov9.expense, -114_950);
});

test("월 시작이 토요일·데이터 없는 달", () => {
  const c = monthCalendar([], "2025-02", "all"); // 2025-02-01 은 토요일, 28일
  assert.equal(c.weeks.length, 5);
  assert.deepEqual(c.weeks[0].days.slice(0, 6), [
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  assert.equal(c.weeks[0].days[6]?.day, 1);
  assert.equal(c.hasData, false);
  assert.equal(monthCalendar([], "2026-08", "all").weeks.length, 6); // 8/1 토요일, 31일 → 6줄
});

test("일별 데이터 첫 날", () => {
  assert.equal(dailyFirstDate(rows), "2026-10-31");
  assert.equal(dailyFirstDate([]), null);
});

const item = (date: string, owner: "bbang" | "bbyak", main: string, it: string, amount: number): ExpenseDailyRow => ({
  date,
  owner,
  main,
  sub: "기타",
  item: it,
  amount,
});
const items: ExpenseDailyRow[] = [
  item("2026-11-07", "bbang", "식비", "고깃집", 89_923),
  item("2026-11-07", "bbang", "여행/숙박", "호텔", 500_000),
  item("2026-11-01", "bbang", "식비", "마트", 127_814),
  item("2026-11-09", "bbyak", "온라인쇼핑", "반품 환불", -114_950),
  item("2026-11-25", "bbang", "카페/간식", "커피", 21_020),
];

test("대분류 필터: 고른 대분류 지출만, 수입은 0", () => {
  const c = monthCalendar(rows, "2026-11", "bbang", items, ["식비"]);
  assert.equal(c.filtered, true);
  assert.equal(c.income, 0);
  assert.equal(c.expense, 89_923 + 127_814);
  assert.equal(c.weeks[0].days[6]!.expense, 89_923);
  assert.equal(c.weeks[3].days[3]!.hasData, false); // 11/25 식비 없음
  // 필터 없음 / 상세 데이터 없음 → 일별 합계 그대로
  assert.equal(monthCalendar(rows, "2026-11", "bbang", items, []).filtered, false);
  assert.equal(monthCalendar(rows, "2026-11", "bbang", [], ["식비"]).expense, 127_814 + 589_923 + 21_020 + 431_676);
});

test("그날 지출 상세: 큰 순, 사람·대분류 필터", () => {
  assert.deepEqual(dayItems(items, "2026-11-07", "all").map((l) => l.item), ["호텔", "고깃집"]);
  assert.deepEqual(dayItems(items, "2026-11-07", "all", ["식비"]).map((l) => l.item), ["고깃집"]);
  assert.equal(dayItems(items, "2026-11-07", "bbyak").length, 0);
  assert.equal(dayItems(items, "2026-11-09", "bbyak")[0].amount, -114_950);
});

test("지출 강도 단계 (제곱근 비율)", () => {
  assert.equal(expenseLevel(0, 100), 0);
  assert.equal(expenseLevel(-5, 100), 0);
  assert.equal(expenseLevel(100, 100), 4);
  assert.equal(expenseLevel(30, 100), 3); // √0.3 ≈ 0.55
  assert.equal(expenseLevel(10, 100), 2); // √0.1 ≈ 0.32
  assert.equal(expenseLevel(1, 100), 1);
});

test("이전·다음 달 이동은 데이터가 있는 달 안에서만", () => {
  const ms = ["2026-09", "2026-10", "2026-11"];
  assert.equal(adjacentMonth(ms, "2026-10", -1), "2026-09");
  assert.equal(adjacentMonth(ms, "2026-11", 1), null);
  assert.equal(adjacentMonth(ms, "2026-09", -1), null);
});

console.log(`calendar: ${passed}개 통과`);
