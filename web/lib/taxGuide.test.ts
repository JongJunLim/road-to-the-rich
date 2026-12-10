// 실행: npm test — 연말정산 가이드 계산 규칙 회귀 테스트 (v2.6)
import assert from "node:assert/strict";
import { bracketIndex, bracketsFrom, deductionMismatches, parseKrw, buildTaxGuide, calcTax, cardDeduction, earnedIncomeDeduction, variantFor } from "./taxGuide";
import { CHECKLIST, ruleFor } from "./taxRules";
import type { Snapshot, TaxRateRow } from "./schema";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}
console.log("taxGuide");

const t = (year: number, label: string, rate: number, deduction: number): TaxRateRow => ({ year, label, rate, deduction });
const rate2026 = [
  t(2026, "1,400만원 이하", 6, 0),
  t(2026, "1,400만원 초과 ~ 5,000만원 이하", 15, 1_260_000),
  t(2026, "5,000만원 초과 ~ 8,800만원 이하", 24, 5_760_000),
  t(2026, "8,800만원 초과 ~ 1억5천만원 이하", 35, 15_440_000),
  t(2026, "1억5천만원 초과 ~ 3억원 이하", 38, 19_440_000),
  t(2026, "3억원 초과 ~ 5억원 이하", 40, 25_940_000),
  t(2026, "5억원 초과 ~ 10억원 이하", 42, 35_940_000),
  t(2026, "10억원 초과", 45, 65_940_000),
];
const rate2022 = [
  t(2022, "1,200만원 이하", 6, 0),
  t(2022, "1,200만원 초과 ~ 4,600만원 이하", 15, 1_080_000),
  t(2022, "4,600만원 초과 ~ 8,800만원 이하", 24, 5_220_000),
  t(2022, "8,800만원 초과 ~ 1억5천만원 이하", 35, 14_900_000),
];

test("구간 문구 → 금액 (1억5천만원 · 1,400만원 · 10억원)", () => {
  assert.equal(parseKrw("1억5천만원"), 150_000_000);
  assert.equal(parseKrw("1,400만원"), 14_000_000);
  assert.equal(parseKrw("10억원"), 1_000_000_000);
  assert.equal(parseKrw("abc"), null);
});

test("실제 BigQuery 표의 38% 누진공제(19,440,000)는 법정값(19,940,000)과 달라 '확인 필요'로 잡힘", () => {
  const bad = deductionMismatches(bracketsFrom(rate2026));
  assert.deepEqual(bad.map((b) => [b.rate, b.expectedDeduction]), [[0.38, 19_940_000]]);
  const fixed = rate2026.map((r) => (r.rate === 38 ? { ...r, deduction: 19_940_000 } : r));
  assert.equal(deductionMismatches(bracketsFrom(fixed)).length, 0);
  assert.equal(calcTax(bracketsFrom(rate2026), 200_000_000), 200_000_000 * 0.38 - 19_940_000); // 계산은 법정값
});

test("구간 경계는 문구에서 (2026: 1,400만 · 5,000만 · 8,800만 · 1.5억 · 3억 · 5억 · 10억)", () => {
  const b = bracketsFrom(rate2026);
  assert.deepEqual(b.map((x) => x.lower), [0, 14_000_000, 50_000_000, 88_000_000, 150_000_000, 300_000_000, 500_000_000, 1_000_000_000]);
  assert.equal(b[7].upper, null);
  assert.deepEqual(bracketsFrom(rate2022).map((x) => x.lower), [0, 12_000_000, 46_000_000, 88_000_000]);
});

test("실데이터 2025: 과세표준 41,893,687 → 15% 구간, 산출세액 5,024,053", () => {
  const b = bracketsFrom(rate2026);
  assert.equal(bracketIndex(b, 41_893_687), 1);
  assert.equal(calcTax(b, 41_893_687), 5_024_053);
  assert.equal(bracketIndex(b, 50_000_000), 1); // 경계는 '이하'
  assert.equal(bracketIndex(b, 50_000_001), 2);
});

test("근로소득공제 법정 산식 = 원천징수영수증 (2025 총급여 63,258,516 → 12,912,925)", () => {
  assert.ok(Math.abs(earnedIncomeDeduction(63_258_516) - 12_912_925) <= 1);
  assert.ok(Math.abs(earnedIncomeDeduction(46_075_368) - 12_053_768) <= 1);
  assert.equal(earnedIncomeDeduction(500_000_000), 20_000_000); // 한도 2,000만
});

test("카드 공제: 문턱 → 신용 15% · 체크 30% · 기본한도 300만 · 대중교통 추가", () => {
  const { rule } = ruleFor(2026);
  // 총급여 5,540만 → 문턱 1,385만. 신용 3,634만(대중교통 199만 포함) · 체크 1,098만
  const r = cardDeduction(rule.card, { gross: 55_400_000, credit: 36_344_703, debit: 10_980_579, transit: 1_994_498 });
  assert.equal(r.threshold, 13_850_000);
  assert.equal(r.baseLimit, 3_000_000);
  assert.equal(r.basic, 3_000_000);
  assert.ok(r.reachedBase);
  assert.equal(r.extra, Math.round(1_994_498 * 0.4)); // 대중교통 전액 문턱 위 → 40%
  // 문턱 미달
  const low = cardDeduction(rule.card, { gross: 55_400_000, credit: 10_000_000, debit: 0, transit: 0 });
  assert.equal(low.total, 0);
  assert.equal(low.toThreshold, 3_850_000);
  // 자녀 2명 → 2026 기본한도 400만, 7천 초과면 300만
  assert.equal(cardDeduction(rule.card, { gross: 50_000_000, credit: 0, debit: 0, transit: 0, kids: 2 }).baseLimit, 4_000_000);
  assert.equal(cardDeduction(rule.card, { gross: 80_000_000, credit: 0, debit: 0, transit: 0, kids: 3 }).baseLimit, 3_000_000);
  // 2022년은 1.2억 초과 구간 200만
  assert.equal(cardDeduction(ruleFor(2022).rule.card, { gross: 130_000_000, credit: 0, debit: 0, transit: 0 }).baseLimit, 2_000_000);
});

test("연도별 규칙: 없는 연도는 이전 연도 규칙 + exact=false", () => {
  assert.equal(ruleFor(2026).exact, true);
  const f = ruleFor(2027);
  assert.equal(f.rule.year, 2026);
  assert.equal(f.exact, false);
  assert.equal(ruleFor(2023).rule.card.rates.transit, 0.8);
});

test("체크리스트 문구·대상이 연도에 맞게 바뀜", () => {
  const item = (id: string) => CHECKLIST.find((c) => c.id === id)!;
  assert.match(variantFor(item("housingSaving"), 2024).rule, /세대주$/);
  assert.match(variantFor(item("housingSaving"), 2025).rule, /배우자/);
  assert.equal(variantFor(item("rent"), 2023).maxGross, 70_000_000);
  assert.equal(variantFor(item("rent"), 2026).maxGross, 80_000_000);
});

// 스냅샷 기반 — 연도·사용자 필터
const snap: Snapshot = {
  version: 3,
  source: "demo",
  generated_at: "2026-12-10T00:00:00",
  data_updated_at: null,
  owners: [
    { id: "bbang", label: "빵준" },
    { id: "bbyak", label: "또용" },
  ],
  asset: [],
  investment: [],
  ledger: [],
  tax_rate: [...rate2026, ...rate2026.map((r) => ({ ...r, year: 2025 }))],
  year_end_annual: [
    {
      year: 2025, owner: "bbang", gross_pay: 63_258_516, tax_paid: 2_312_823, income_deduction: 21_364_829, earned_income_deduction: 12_912_925,
      tax_base: 41_893_687, calculated_tax: 5_024_053, tax_reduction: 0, tax_credit: 787_575, determined_tax: 4_660_125, refund_or_additional: 2_347_290,
    },
  ],
  year_end_monthly: [
    ...Array.from({ length: 11 }, (_, i) => ({ year: 2026, month: i + 1, owner: "bbang" as const, metric: "gross" as const, amount: 4_635_607 })),
    { year: 2026, month: 11, owner: "bbang", metric: "credit", amount: 36_344_703 },
    { year: 2026, month: 11, owner: "bbang", metric: "debit", amount: 10_980_579 },
    { year: 2026, month: 11, owner: "bbyak", metric: "credit", amount: 5_000_000 },
  ],
  expense_item: [
    { ym: "2026-05", owner: "bbang", main: "주거/통신", sub: "대출이자", item: "x", amount: 579_533 },
    { ym: "2026-06", owner: "bbang", main: "의료/건강", sub: "치과", item: "x", amount: 111_400 },
    { ym: "2026-06", owner: "bbang", main: "교통", sub: "대중교통", item: "x", amount: 1_994_498 },
    { ym: "2026-06", owner: "bbang", main: "교통", sub: "택시", item: "x", amount: 371_349 },
    { ym: "2026-07", owner: "bbyak", main: "의료/건강", sub: "피부과", item: "x", amount: 305_800 },
  ],
  asset_class: [{ ym: "2026-11", owner: "bbang", asset_class: "청약·적금", amount: 10_000_000 }],
};

test("정산 끝난 해(2025): 계산 흐름은 원천징수영수증 값 그대로", () => {
  const g = buildTaxGuide(snap, 2025, "bbang", 2026);
  const p = g.people[0];
  assert.equal(p.settled, true);
  assert.equal(p.taxBase, 41_893_687);
  assert.equal(p.marginalRate, 0.15);
  const step = (k: string) => p.flow.find((f) => f.key === k)!.value;
  assert.equal(step("other"), 21_364_829 - 12_912_925);
  assert.equal(step("refund"), 2_347_290);
  assert.ok(g.checklist.some((c) => c.item.id === "marriage")); // 2024~2026 항목
});

test("올해(2026, 정산 전): 1~11월 급여 12개월 환산 · 전년 소득공제로 과세표준 추정", () => {
  const p = buildTaxGuide(snap, 2026, "bbang", 2026).people[0];
  assert.equal(p.grossBasis, "annualized");
  assert.equal(p.gross, Math.round(4_635_607 * 12));
  assert.equal(p.taxBaseEstimated, true);
  assert.equal(p.taxBase, p.gross! - earnedIncomeDeduction(p.gross!) - (21_364_829 - 12_912_925));
  assert.equal(p.card.transit, 1_994_498); // 택시 제외
  assert.ok(p.card.result!.reachedBase);
});

test("사용자 필터: 전체 = 사람별, 또용은 급여 없음 → 카드 사용액만", () => {
  const all = buildTaxGuide(snap, 2026, "all", 2026);
  assert.deepEqual(all.people.map((p) => p.owner), ["bbang", "bbyak"]);
  const y = buildTaxGuide(snap, 2026, "bbyak", 2026).people;
  assert.equal(y.length, 1);
  assert.equal(y[0].hasPay, false);
  assert.equal(y[0].card.credit, 5_000_000);
  assert.equal(y[0].card.result, null);
});

test("체크리스트 자동 확인: 사람·연도별 (대출이자·청약 자산·의료비 3% 문턱)", () => {
  const g = buildTaxGuide(snap, 2026, "all", 2026);
  const row = (id: string) => g.checklist.find((c) => c.item.id === id)!;
  assert.equal(row("jeonse").people[0].status, "data");
  assert.equal(row("jeonse").people[1].status, "check");
  assert.equal(row("housingSaving").people[0].status, "data");
  assert.equal(row("medical").people[0].status, "na"); // 11만 < 총급여 3%
  assert.equal(row("medical").people[1].status, "data"); // 또용 총급여 없음 → 금액만
  // 2023년은 결혼세액공제·헬스장 항목 없음
  const g23 = buildTaxGuide(snap, 2023, "bbang", 2026);
  assert.ok(g23.hiddenItems.includes("결혼세액공제"));
  assert.ok(g23.hiddenItems.includes("수영장·체력단련장"));
  // 2027년(규칙 미반영) → 결혼세액공제 숨김, 2026 규칙 사용
  const g27 = buildTaxGuide(snap, 2027, "bbang", 2026);
  assert.equal(g27.ruleExact, false);
  assert.ok(g27.hiddenItems.includes("결혼세액공제"));
  assert.equal(g27.table!.year, 2026);
});

console.log(`taxGuide: ${passed} passed`);
