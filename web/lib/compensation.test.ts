// 실행: npm test — 연봉·인센티브 히스토리 계산 회귀 테스트 (v2.7)
import assert from "node:assert/strict";
import { buildCompensation, cagr, incentiveOf, yearEndSalary } from "./compensation";
import type { CompensationRow, Snapshot } from "./schema";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}
console.log("compensation");

const M = 10_000;
const row = (year: number, company: string | null, start: string | null, salary: number | null, incentive: number | null = null, owner: "bbang" | "bbyak" = "bbang"): CompensationRow => ({
  year,
  owner,
  company,
  start_date: start,
  career_year: null,
  age: null,
  position: null,
  grade: null,
  contract_salary: salary === null ? null : salary * M,
  net_monthly_pay: null,
  incentive_amount: incentive === null ? null : incentive * M,
  note: null,
});

// 실데이터와 같은 모양 (만 원 단위로 적고 원으로 변환)
const rows: CompensationRow[] = [
  row(2021, "A", "2021-08-09", 2800),
  row(2022, "A", "2022-01-01", 3300),
  row(2023, "A", "2023-01-01", 3798, 250),
  row(2024, "A", "2024-01-01", 4325, 200),
  row(2025, "B", "2025-06-16", 5000, 670), // 일부러 순서를 섞어 넣음
  row(2025, "A", "2025-01-01", 4785, 100),
  row(2026, "B", "2026-01-01", 5290, 250),
  row(2027, null, null, null),
  row(2030, null, null, null),
];

const snap = (comp: CompensationRow[]): Snapshot => ({
  version: 3,
  source: "demo",
  generated_at: "2026-12-11T00:00:00",
  data_updated_at: null,
  owners: [
    { id: "bbang", label: "빵준" },
    { id: "bbyak", label: "또용" },
  ],
  asset: [],
  investment: [],
  ledger: [],
  compensation: comp,
  year_end_annual: [
    { year: 2025, owner: "bbang", gross_pay: 34_720_336, tax_paid: 0, income_deduction: 0, tax_base: 0, calculated_tax: 0, tax_reduction: 0, tax_credit: 0, determined_tax: 0, refund_or_additional: 0 },
    { year: 2025, owner: "bbang", gross_pay: 28_538_180, tax_paid: 0, income_deduction: 0, tax_base: 0, calculated_tax: 0, tax_reduction: 0, tax_credit: 0, determined_tax: 0, refund_or_additional: 0 },
  ],
  year_end_monthly: [{ year: 2026, month: 11, owner: "bbang", metric: "gross", amount: 4_000_000 }],
});

test("연말 기준 연봉 = 그 해 마지막 줄 (start_date 순서), 인센티브는 그 해 합계", () => {
  assert.equal(yearEndSalary(rows, 2025), 5000 * M);
  assert.equal(incentiveOf(rows, 2025), 770 * M);
  assert.equal(incentiveOf(rows, 2022), null); // 빈칸은 0 이 아니라 null
  assert.equal(yearEndSalary(rows, 2027), null);
});

test("연평균 인상률 2021 → 2026 = 13.6%", () => {
  assert.equal(Math.round(cagr(2800, 5290, 5)! * 1000) / 10, 13.6);
  const k = buildCompensation(snap(rows), "bbang", 2026).kpis[0];
  assert.equal(Math.round(k.cagr! * 1000) / 10, 13.6);
  assert.equal(Math.round(k.yoy! * 1000) / 10, 5.8);
  assert.equal(k.cumIncentive, 1470 * M);
  assert.equal(Math.round(k.incentiveRatio! * 1000) / 10, 4.7);
});

test("차트 축은 연봉 있는 해만 (2027·2030 빈칸 제외), 이직한 해는 전 회사 점 + 'N월 이직'", () => {
  const m = buildCompensation(snap(rows), "bbang", 2026);
  assert.deepEqual(m.years, [2021, 2022, 2023, 2024, 2025, 2026]);
  const sr = m.series[0];
  assert.equal(sr.salary[4], 5000 * M);
  assert.equal(sr.prevCompany[4], 4785 * M);
  assert.equal(sr.moveNote[4], "6월 이직");
  assert.equal(sr.prevCompany[3], null);
  assert.equal(Math.round(sr.raise[4]! * 1000) / 10, 15.6); // 연말끼리 4,325 → 5,000
});

test("표: 바로 앞 줄 대비 인상률, 회사가 바뀌면 이직, 실제 총급여는 그 해 마지막 줄에만", () => {
  const t = buildCompensation(snap(rows), "bbang", 2026).rows;
  const r25a = t.find((r) => r.year === 2025 && r.company === "A")!;
  const r25b = t.find((r) => r.year === 2025 && r.company === "B")!;
  assert.equal(Math.round(r25a.raise! * 1000) / 10, 10.6);
  assert.equal(r25a.raiseKind, "yoy");
  assert.equal(Math.round(r25b.raise! * 1000) / 10, 4.5);
  assert.equal(r25b.raiseKind, "move");
  assert.equal(r25a.isYearEnd, false);
  assert.equal(r25b.actualGross, 34_720_336 + 28_538_180);
  assert.equal(r25a.actualGross, null);
  const r26 = t.find((r) => r.year === 2026)!;
  assert.equal(r26.actualGross, null);
  assert.equal(r26.actualPending, true); // 급여는 있지만 정산 전
  const r27 = t.find((r) => r.year === 2027)!;
  assert.equal(r27.empty, true);
  assert.equal(r27.raise, null);
});

test("사용자 필터: 데이터 없는 사람은 안내, 두 사람 다 있으면 가구 합계", () => {
  const onlyMe = buildCompensation(snap(rows), "bbyak", 2026);
  assert.equal(onlyMe.hasData, false);
  assert.deepEqual(onlyMe.missingOwners, ["또용"]);
  const all = buildCompensation(snap(rows), "all", 2026);
  assert.equal(all.series.length, 1);
  assert.equal(all.household, null);
  assert.deepEqual(all.missingOwners, ["또용"]);

  const both = buildCompensation(snap([...rows, row(2026, "C", "2026-01-01", 4000, 100, "bbyak"), row(2025, "C", "2025-01-01", 3800, null, "bbyak")]), "all", 2026);
  assert.equal(both.series.length, 2);
  assert.deepEqual(both.household, { salary: 9290 * M, incentive: 350 * M, people: 2 });
  assert.equal(Math.round(both.kpis[1].yoy! * 1000) / 10, 5.3);
  // 선택 연도에 한 명만 연봉이 있으면 가구 합계 없음
  assert.equal(buildCompensation(snap([...rows, row(2026, "C", "2026-01-01", 4000, null, "bbyak")]), "all", 2024).household, null);
});

test("선택 연도가 빈칸(미래)이면 KPI 도 빈칸", () => {
  const k = buildCompensation(snap(rows), "bbang", 2027).kpis[0];
  assert.equal(k.salary, null);
  assert.equal(k.yoy, null);
  assert.equal(k.cagr, null);
  assert.equal(k.cumIncentive, 1470 * M);
});

console.log(`compensation: ${passed} passed`);
