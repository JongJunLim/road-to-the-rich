// 실행: npm test — Road To The Rich 요약 계산 규칙 회귀 테스트 (v2.5)
import assert from "node:assert/strict";
import { assetComposition, assetLine, expenseLine, netChange, savingLine, savingStats } from "./summary";
import type { AssetClassRow, ExpenseItemRow, LedgerRow } from "./schema";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}
console.log("summary");

const a = (ym: string, owner: "bbang" | "bbyak", asset_class: string, amount: number): AssetClassRow => ({ ym, owner, asset_class, amount });
const rows: AssetClassRow[] = [
  a("2026-11", "bbang", "입출금", 40_000_000),
  a("2026-11", "bbang", "청약·적금", 10_000_000),
  a("2026-11", "bbang", "전세보증금", 100_000_000),
  a("2026-11", "bbang", "주식·ETF", 5_000_000),
  a("2026-11", "bbang", "부채", 75_000_000),
  a("2026-11", "bbyak", "주식·ETF", 350_000_000),
  a("2026-11", "bbyak", "전세보증금", 175_000_000),
  a("2026-12", "bbang", "입출금", 37_000_000),
  a("2026-12", "bbang", "청약·적금", 10_600_000),
  a("2026-12", "bbang", "전세보증금", 100_000_000),
  a("2026-12", "bbang", "주식·ETF", 4_000_000),
  a("2026-12", "bbang", "부채", 75_000_000),
  a("2026-12", "bbyak", "주식·ETF", 312_000_000),
  a("2026-12", "bbyak", "전세보증금", 175_000_000),
  a("2026-12", "bbyak", "ISA·예수금", 400_000),
];

test("자산 구성: 자산·부채·순자산, 고정 순서, 비중은 자산 기준", () => {
  const c = assetComposition(rows, "2026-12", "all");
  assert.equal(c.asset, 639_000_000);
  assert.equal(c.debt, 75_000_000);
  assert.equal(c.net, 564_000_000);
  assert.deepEqual(c.lines.map((l) => l.cls), ["주식·ETF", "ISA·예수금", "전세보증금", "입출금", "청약·적금"]);
  assert.equal(c.lines[0].amount, 316_000_000);
  assert.ok(Math.abs(c.lines.reduce((s, l) => s + (l.share ?? 0), 0) - 1) < 1e-9);
  assert.equal(c.lines[0].diff, 316_000_000 - 355_000_000);
  assert.equal(c.lines[1].diff, 400_000); // 새로 생긴 분류
});

test("순자산 전월 대비 = 분류 증감 합 − 부채 증감", () => {
  const c = assetComposition(rows, "2026-12", "all");
  assert.equal(c.prevNet, 605_000_000);
  assert.equal(c.netDiff, -41_000_000);
  const w = netChange(c)!;
  assert.equal(w.start + w.steps.reduce((s, x) => s + x.value, 0), w.end);
  assert.deepEqual(w.steps.map((s) => s.label), ["주식·ETF", "입출금", "청약·적금", "ISA·예수금"]);
});

test("분해: topN 밖은 '기타 n개', 부채가 늘면 순자산에 − 로", () => {
  const more = [...rows, a("2026-12", "bbang", "부채", 5_000_000)];
  const w = netChange(assetComposition(more, "2026-12", "all"), 2)!;
  assert.deepEqual(w.steps.map((s) => s.label), ["주식·ETF", "입출금", "기타 2개", "부채 증가"]);
  assert.equal(w.steps.at(-1)!.value, -5_000_000);
  assert.equal(w.start + w.steps.reduce((s, x) => s + x.value, 0), w.end);
});

test("늦게 합류한 사람은 전월 비교에서 빠짐 (like-for-like)", () => {
  const joined = rows.filter((r) => !(r.owner === "bbyak" && r.ym === "2026-11"));
  const c = assetComposition(joined, "2026-12", "all");
  assert.deepEqual(c.excluded, ["bbyak"]);
  assert.equal(c.netDiff, (37_000_000 + 10_600_000 + 100_000_000 + 4_000_000 - 75_000_000) - (40_000_000 + 10_000_000 + 100_000_000 + 5_000_000 - 75_000_000));
  assert.equal(c.net, 564_000_000); // 금액은 두 사람 모두
  assert.match(assetLine(c)!.detail, /비교에서 뺌/);
  assert.equal(assetComposition(rows, "2026-11", "all").netDiff, null); // 10월 없음
});

test("순자산 문장: 감소 + 가장 큰 원인 비중", () => {
  const l = assetLine(assetComposition(rows, "2026-12", "all"))!;
  assert.equal(l.tone, "bad");
  assert.equal(l.lead, "순자산 5.64억, 전월보다 4,100만 감소");
  assert.equal(l.detail, "주식·ETF −3,900만이 95%");
  const solo = assetLine(assetComposition(rows, "2026-12", "bbang"))!;
  assert.equal(solo.lead, "순자산 7,660만, 전월보다 340만 감소");
  assert.equal(solo.detail, "입출금 −300만이 88%");
});

const lg = (ym: string, owner: "bbang" | "bbyak", kind: LedgerRow["kind"], amount: number): LedgerRow => ({ ym, owner, kind, category: "x", amount });

test("저축률: 전체 수입 − 전체 지출 (이체 제외), 12개월 평균", () => {
  const ledger = [
    lg("2026-11", "bbang", "income", 5_000_000),
    lg("2026-11", "bbang", "expense", 4_000_000),
    lg("2026-11", "bbang", "transfer_out", 9_000_000),
    lg("2026-10", "bbang", "income", 5_000_000),
    lg("2026-10", "bbang", "expense", 2_000_000),
    lg("2026-11", "bbyak", "income", 1_000_000),
  ];
  const s = savingStats(ledger, "2026-11", "bbang");
  assert.equal(s.net, 1_000_000);
  assert.equal(s.rate, 0.2);
  assert.equal(s.avgRate, 0.4);
  const l = savingLine(s)!;
  assert.equal(l.lead, "11월 순저축 +100만 · 저축률 20.0%");
  assert.equal(l.tone, "neutral"); // 평균보다 낮음
  const deficit = savingLine(savingStats([lg("2026-11", "bbang", "income", 1_000_000), lg("2026-11", "bbang", "expense", 1_500_000)], "2026-11", "all"))!;
  assert.equal(deficit.tone, "bad");
  assert.equal(deficit.lead, "11월 적자 −50만");
  assert.equal(savingLine(savingStats([], "2026-11", "all")), null);
});

test("지출 문장: 전월 대비 + 점검 포인트(중분류까지만)", () => {
  const it = (ym: string, amount: number, sub = "아울렛/몰"): ExpenseItemRow => ({ ym, owner: "bbang", main: "패션/쇼핑", sub, item: "가게", amount });
  const items = [it("2026-05", 20_000), it("2026-06", 20_000), it("2026-07", 20_000), it("2026-11", 500_000)];
  const l = expenseLine({ current: 5_267_139, diff: -324_094 }, "2026-11", items, "all")!;
  assert.equal(l.tone, "good");
  assert.equal(l.lead, "11월 지출 527만, 전월보다 32만 감소");
  assert.equal(l.detail, "점검 포인트 1건 · 가장 큰 것 패션/쇼핑 › 아울렛/몰 +48만");
  assert.equal(expenseLine({ current: 100, diff: 50 }, "2026-11", [], "all")!.detail, "");
  assert.equal(expenseLine({ current: null, diff: null }, "2026-11", items, "all"), null);
});

console.log(`summary: ${passed}개 통과`);
