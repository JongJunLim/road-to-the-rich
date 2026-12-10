"use client";

import { useMemo, useState } from "react";
import type { OwnerFilter, Snapshot } from "@/lib/schema";
import { buildTaxGuide, deductionMismatches, type CheckStatus, type PersonGuide, type TaxGuideModel } from "@/lib/taxGuide";
import { CHECKLIST_GROUPS, RULES_CHECKED_AT } from "@/lib/taxRules";
import { formatWon } from "@/lib/format";

/**
 * Year End 연말정산 가이드 (v2.6) — 헤더 아래에 펼쳐지는 참고용 패널
 * 귀속연도·사용자 필터를 그대로 받아 5개 탭 내용이 모두 다시 계산됨 (체크 상태 저장 없음)
 */

const TABS = [
  { id: "flow", label: "계산 흐름" },
  { id: "table", label: "과세표준표" },
  { id: "card", label: "카드 공제" },
  { id: "check", label: "공제 체크리스트" },
  { id: "schedule", label: "일정·팁" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const M = 10_000;
const man = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${Math.round(v / M).toLocaleString("ko-KR")}만`);
const pct = (r: number) => `${Math.round(r * 1000) / 10}%`;

export default function TaxGuidePanel({
  snapshot,
  year,
  owner,
  nowYear,
}: {
  snapshot: Snapshot;
  year: number;
  owner: OwnerFilter;
  nowYear: number;
}) {
  const [tab, setTab] = useState<TabId>("flow");
  const g = useMemo(() => buildTaxGuide(snapshot, year, owner, nowYear), [snapshot, year, owner, nowYear]);
  const who = owner === "all" ? "전체" : (snapshot.owners.find((o) => o.id === owner)?.label ?? owner);

  return (
    <section id="tax-guide" aria-label="연말정산 가이드" className="card mt-3 overflow-hidden p-0">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2 pt-4 sm:px-5">
        <h2 className="text-[15px] font-semibold">연말정산 가이드</h2>
        <span className="text-xs text-ink-3">
          {g.year}년 귀속 · {who} · {g.isCurrent ? "정산 전 (추정 포함)" : "참고용"}
        </span>
        <span className="ml-auto text-[11px] text-ink-3">세법 확인 {RULES_CHECKED_AT}</span>
      </header>
      {!g.ruleExact && (
        <p className="mx-4 mb-2 rounded-xl bg-[color-mix(in_srgb,var(--delta-bad)_10%,transparent)] px-3 py-2 text-xs text-bad sm:mx-5">
          {g.year}년 세법 규칙이 아직 반영되지 않아 {g.rule.year}년 규칙으로 보여드려요. (web/lib/taxRules.ts 에 {g.year}년 추가 필요)
        </p>
      )}
      <div role="tablist" aria-label="가이드 항목" className="flex gap-1.5 overflow-x-auto px-4 pb-3 sm:px-5">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tg-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`tg-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`h-8 shrink-0 rounded-full px-3 text-xs font-medium transition ${
              tab === t.id ? "bg-[var(--accent)] text-[var(--surface)]" : "border border-line text-ink-2 hover:text-ink"
            }`}
          >
            {i + 1}. {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`tg-panel-${tab}`} aria-labelledby={`tg-tab-${tab}`} className="border-t border-line px-4 py-4 sm:px-5">
        {tab === "flow" && <FlowTab g={g} />}
        {tab === "table" && <TableTab g={g} />}
        {tab === "card" && <CardTab g={g} />}
        {tab === "check" && <CheckTab g={g} />}
        {tab === "schedule" && <ScheduleTab g={g} />}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
function NoPay({ p }: { p: PersonGuide }) {
  return (
    <p className="rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">
      {p.label}: 이 연도의 급여명세서·원천징수영수증이 없어 급여·세금 계산은 비어 있어요.
    </p>
  );
}

function PersonTitle({ p, children }: { p: PersonGuide; children?: React.ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
      <h3 className="text-[13px] font-semibold">{p.label}</h3>
      {children}
    </div>
  );
}

/* ① 계산 흐름 ------------------------------------------------------- */
function FlowTab({ g }: { g: TaxGuideModel }) {
  const rate = g.people.find((p) => p.marginalRate !== null)?.marginalRate ?? null;
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-sunken/70 p-3">
          <p className="text-[13px] font-semibold">소득공제 — 세금 매기는 '소득'을 줄임</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            카드·주택자금·청약·인적공제 등. 과세표준이 줄어드니 효과는 공제액 × 내 세율.
            {rate !== null && (
              <>
                {" "}
                지금 구간({pct(rate)})이면 100만 원 공제 → 세금 약 <b className="tnum">{man(1_000_000 * rate * 1.1)}</b> 원 (지방세 포함).
              </>
            )}
          </p>
        </div>
        <div className="rounded-xl bg-sunken/70 p-3">
          <p className="text-[13px] font-semibold">세액공제 — '세금'에서 바로 뺌</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            연금저축·IRP·보험료·의료비·교육비·기부금·월세·결혼 등. 100만 원 세액공제 = 세금 100만 원 감소. 같은 금액이면 세액공제가 훨씬 강해요.
          </p>
        </div>
      </div>
      {g.people.map((p) =>
        p.flow.length === 0 ? (
          <NoPay key={p.owner} p={p} />
        ) : (
          <div key={p.owner}>
            <PersonTitle p={p}>
              <span className="text-[11px] text-ink-3">{p.settled ? `${g.year}년 원천징수영수증 기준` : "연말정산 전 — 추정치 포함"}</span>
            </PersonTitle>
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {p.flow.map((s) => (
                <li
                  key={s.key}
                  className={`rounded-xl p-2.5 ${
                    s.tone === "deduct"
                      ? "bg-[color-mix(in_srgb,var(--ye-net)_12%,transparent)]"
                      : s.tone === "warn"
                        ? "bg-[color-mix(in_srgb,var(--delta-bad)_12%,transparent)]"
                        : s.tone === "good"
                          ? "bg-[color-mix(in_srgb,var(--delta-good)_12%,transparent)]"
                          : "bg-sunken/70"
                  }`}
                >
                  <p className="text-[11px] leading-snug text-ink-2">{s.label}</p>
                  <p className={`tnum mt-0.5 text-[15px] font-bold ${s.value === null ? "text-ink-3" : s.tone === "warn" ? "text-bad" : s.tone === "good" ? "text-good" : ""}`}>
                    {s.value === null ? "–" : formatWon(s.value)}
                  </p>
                  {s.note && <p className="text-[10px] text-ink-3">{s.note}</p>}
                </li>
              ))}
            </ol>
          </div>
        ),
      )}
    </div>
  );
}

/* ② 과세표준표 ------------------------------------------------------ */
function TableTab({ g }: { g: TaxGuideModel }) {
  if (!g.table) {
    return (
      <p className="text-xs text-ink-2">
        세율표 데이터가 스냅샷에 없어요. rttr-publish 를 새 버전으로 배포·실행하거나 로컬에서 <code>npm run data:real</code> 로 다시 받아 주세요.
      </p>
    );
  }
  const b = g.table.brackets;
  const bad = deductionMismatches(b);
  const marks = g.people.filter((p) => p.bracket !== null);
  return (
    <div className="space-y-3">
      <p className="text-[11px] text-ink-3">
        BigQuery prd_comprehensive_income_tax_rate_table · {g.table.year}년{!g.table.exact && ` (${g.year}년 표가 없어 가장 가까운 연도)`}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-xs">
          <thead className="text-[11px] text-ink-3">
            <tr className="border-b border-line">
              <th className="py-1.5 font-medium">과세표준</th>
              <th className="py-1.5 text-right font-medium">세율</th>
              <th className="py-1.5 text-right font-medium">누진공제</th>
            </tr>
          </thead>
          <tbody>
            {b.map((row, i) => {
              const here = marks.filter((p) => p.bracket === i);
              const off = Math.abs(row.deduction - row.expectedDeduction) > 1;
              return (
                <tr
                  key={row.label}
                  className={`border-b border-line ${here.length ? "bg-[color-mix(in_srgb,var(--ye-net)_12%,transparent)] font-semibold" : ""}`}
                >
                  <td className="py-1.5 pl-1">
                    {row.label}
                    {here.map((p) => (
                      <span key={p.owner} className="ml-1.5 whitespace-nowrap rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-medium text-[var(--surface)]">
                        {p.label} {man(p.taxBase)}
                        {p.taxBaseEstimated ? " (추정)" : ""}
                      </span>
                    ))}
                  </td>
                  <td className="tnum py-1.5 text-right">{pct(row.rate)}</td>
                  <td className={`tnum py-1.5 pr-1 text-right ${off ? "text-bad" : ""}`}>
                    {formatWon(row.deduction)}
                    {off && <span className="block text-[10px] font-normal">법정 {formatWon(row.expectedDeduction)}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {bad.length > 0 && (
        <p className="rounded-xl bg-[color-mix(in_srgb,var(--delta-bad)_10%,transparent)] px-3 py-2 text-xs text-bad">
          표의 누진공제가 앞 구간과 이어지지 않아요 ({bad.map((x) => pct(x.rate)).join(", ")} 구간) — BigQuery 기준표 확인 필요. 화면 계산은 법정 산식으로 해요.
        </p>
      )}
      {marks.map((p) => {
        const row = b[p.bracket!];
        const room = row.upper !== null ? row.upper - p.taxBase! : null;
        return (
          <p key={p.owner} className="text-xs leading-relaxed text-ink-2">
            <b className="text-ink">{p.label}</b> · 산출세액 = {formatWon(p.taxBase)} × {pct(row.rate)} − {formatWon(row.expectedDeduction)} ={" "}
            <b className="tnum text-ink">{formatWon(Math.max(0, Math.round(p.taxBase! * row.rate - row.expectedDeduction)))}</b>
            {room !== null && <> · 다음 구간({pct(b[p.bracket! + 1].rate)})까지 {man(room)} 원 여유</>}
            {p.taxBaseEstimated && " (정산 전 추정)"}
          </p>
        );
      })}
      {g.people.filter((p) => p.bracket === null).map((p) => <NoPay key={p.owner} p={p} />)}
    </div>
  );
}

/* ③ 카드 공제 ------------------------------------------------------- */
function CardTab({ g }: { g: TaxGuideModel }) {
  const c = g.rule.card;
  const r = c.rates;
  const kids = c.perChild ? ` (자녀 1명당 +${man(c.perChild.upTo70m)}, 최대 ${c.perChild.maxChildren}명)` : "";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {[
          `신용카드 ${pct(r.credit)}`,
          `체크·현금영수증 ${pct(r.debit)}`,
          `문화비 ${pct(r.culture)} (7천 이하)`,
          `전통시장 ${pct(r.market)}`,
          `대중교통 ${pct(r.transit)}`,
          ...(r.gym !== null ? [`헬스·수영 ${pct(r.gym)} (7천 이하)`] : []),
        ].map((t) => (
          <span key={t} className="rounded-full bg-sunken px-2.5 py-1 text-ink-2">
            {t}
          </span>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-ink-2">
        문턱 = 총급여 25% · 기본한도 총급여 7천만 원 이하 {man(c.baseLimit.upTo70m)} / 초과 {man(c.baseLimit.over70m)}
        {c.baseLimit.over120m !== undefined && ` / 1.2억 초과 ${man(c.baseLimit.over120m)}`}
        {kids} · 추가한도(전통시장·대중교통·문화비){" "}
        {c.extraLimit ? `${man(c.extraLimit.upTo70m)} / ${man(c.extraLimit.over70m)}` : "항목별"}
      </p>
      {g.people.map((p) => (
        <CardPerson key={p.owner} p={p} year={g.year} />
      ))}
      <ul className="list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-ink-3">
        <li>가계부 결제수단(신용/체크) 기준 추정이에요. 현금영수증·전통시장·문화비는 구분되지 않아 계산에서 빠져요.</li>
        <li>대중교통은 가계부 분류(대중교통·철도·버스, 택시 제외) 금액을 신용카드 결제분으로 보고 추가 공제를 계산해요.</li>
        {c.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

function CardPerson({ p, year }: { p: PersonGuide; year: number }) {
  const k = p.card;
  const total = k.credit + k.legacy + k.debit;
  const period = k.throughMonth ? `1~${k.throughMonth}월` : `${year}년`;
  if (!k.result) {
    return (
      <div>
        <PersonTitle p={p}>
          <span className="text-[11px] text-ink-3">{period} 카드 {man(total)} 원</span>
        </PersonTitle>
        <p className="rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">총급여 데이터가 없어 문턱(총급여 25%)과 공제액은 계산할 수 없어요. 카드 사용액만 표시해요.</p>
      </div>
    );
  }
  const res = k.result;
  const scale = Math.max(total, res.threshold, 1);
  const w = (v: number) => `${Math.max(0, Math.min(100, (v / scale) * 100))}%`;
  const tip = res.used < res.threshold
    ? `문턱까지 ${man(res.toThreshold)} 원 남았어요. 이 구간은 어떤 카드를 써도 공제가 없으니 혜택 좋은 신용카드가 유리해요.`
    : res.reachedBase
      ? "기본한도를 이미 채웠어요. 더 쓰는 카드값은 공제가 늘지 않고, 대중교통·전통시장(·문화비)만 추가 한도로 더 받아요."
      : `기본한도까지 남은 공제 ${man(res.baseLimit - res.raw)} 원 — 남은 기간은 체크카드·현금영수증(30%)이 유리해요. 체크로 약 ${man(res.debitToFill)} 원 더 쓰면 채워져요.`;
  return (
    <div>
      <PersonTitle p={p}>
        <span className="text-[11px] text-ink-3">
          {period} · 총급여 {man(p.gross)} 원{p.grossBasis === "annualized" ? " (12개월 환산)" : ""} → 문턱 {man(res.threshold)} 원
        </span>
      </PersonTitle>
      <div className="relative h-5 overflow-hidden rounded-md bg-sunken" role="img" aria-label={`카드 사용 ${man(total)}원, 문턱 ${man(res.threshold)}원`}>
        <div className="absolute inset-0 flex">
          <span style={{ width: w(k.credit + k.legacy), background: "var(--ye-credit)" }} />
          <span style={{ width: w(k.debit), background: "var(--ye-debit)" }} />
        </div>
        <span className="absolute inset-y-0 w-0.5 bg-[var(--text-primary)]" style={{ left: w(res.threshold) }} />
      </div>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-[11px] text-ink-3">
        <span>
          <span className="mr-1 inline-block h-2 w-2 rounded-full bg-[var(--ye-credit)]" />
          신용 {man(k.credit + k.legacy)}
          {k.legacy > 0 && " (구분 전 포함)"}
          <span className="ml-2 mr-1 inline-block h-2 w-2 rounded-full bg-[var(--ye-debit)]" />
          체크 {man(k.debit)}
          {k.transit > 0 && ` · 그중 대중교통 ${man(k.transit)}`}
        </span>
        <span>│ 문턱 {man(res.threshold)}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="계산상 공제 (한도 전)" value={man(res.raw)} />
        <Stat label={`기본한도 ${man(res.baseLimit)}`} value={res.reachedBase ? "도달" : `${man(res.basic)}`} good={res.reachedBase} />
        <Stat label="대중교통 추가" value={man(res.extra)} />
        <Stat label={`예상 절세 (세율 ${p.marginalRate !== null ? pct(p.marginalRate) : "–"})`} value={k.saving !== null ? `약 ${man(k.saving)}` : "–"} />
      </div>
      <p className="mt-2 text-xs text-ink-2">{tip}</p>
    </div>
  );
}

function Stat({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div className={`rounded-xl p-2.5 ${good ? "bg-[color-mix(in_srgb,var(--delta-good)_12%,transparent)]" : "bg-sunken/70"}`}>
      <p className="text-[11px] text-ink-3">{label}</p>
      <p className={`tnum text-[15px] font-bold ${good ? "text-good" : ""}`}>{value}</p>
    </div>
  );
}

/* ④ 공제 체크리스트 ------------------------------------------------- */
const STATUS: Record<CheckStatus, { text: string; cls: string }> = {
  data: { text: "데이터 확인", cls: "bg-[color-mix(in_srgb,var(--delta-good)_14%,transparent)] text-good" },
  check: { text: "직접 확인", cls: "bg-sunken text-ink-2" },
  na: { text: "해당 없음", cls: "bg-sunken text-ink-3 line-through decoration-1" },
};

function CheckTab({ g }: { g: TaxGuideModel }) {
  const multi = g.people.length > 1;
  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
        {(["data", "check", "na"] as CheckStatus[]).map((s) => (
          <span key={s} className={`rounded-full px-2 py-0.5 ${STATUS[s].cls}`}>
            {STATUS[s].text}
          </span>
        ))}
        <span>가계부·자산에서 자동으로 찾아본 참고 표시예요 (저장되지 않음).</span>
      </p>
      {CHECKLIST_GROUPS.map((grp) => {
        const rows = g.checklist.filter((r) => r.item.group === grp);
        if (!rows.length) return null;
        return (
          <div key={grp}>
            <h3 className="mb-1 text-[12px] font-semibold text-ink-2">{grp}</h3>
            <ul className="divide-y divide-[var(--border)] border-y border-line">
              {rows.map((r) => (
                <li key={r.item.id} className="grid gap-1.5 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">
                      {r.item.title}
                      <span className="ml-1.5 text-[10px] font-normal text-ink-3">{r.item.kind}</span>
                    </p>
                    <p className="text-xs leading-relaxed text-ink-2">{r.rule}</p>
                    {(r.item.docs || r.item.note) && (
                      <p className="text-[11px] leading-relaxed text-ink-3">
                        {r.item.docs && <>서류 · {r.item.docs}</>}
                        {r.item.docs && r.item.note && " · "}
                        {r.item.note}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap content-start gap-1 sm:max-w-[260px] sm:justify-end">
                    {/* 자동으로 찾은 내용이 있는 사람만 표시, 없으면 '직접 확인' 하나 */}
                    {r.people.some((p) => p.status !== "check" || p.detail) ? (
                      r.people.map((p) => (
                        <span key={p.owner} className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS[p.status].cls}`} title={p.detail ?? undefined}>
                          {multi && `${p.label} `}
                          {p.detail ?? STATUS[p.status].text}
                        </span>
                      ))
                    ) : r.item.kind === "서류" ? null : (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS.check.cls}`}>직접 확인</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {g.hiddenItems.length > 0 && <p className="text-[11px] text-ink-3">{g.year}년에는 없는 항목이라 숨김: {g.hiddenItems.join(", ")}</p>}
    </div>
  );
}

/* ⑤ 일정·팁 --------------------------------------------------------- */
function ScheduleTab({ g }: { g: TaxGuideModel }) {
  const y = g.year;
  const done = g.isPast;
  const steps = [
    { when: `${y}.12.31`, what: "연금저축·IRP 납입, 기부, 체크카드 전환 마감" },
    { when: `${y + 1}.1.15경`, what: "홈택스 간소화 서비스 개통 (자료 확정 1.20경)" },
    { when: `${y + 1}.1~2월`, what: "회사 제출 · 무주택확인서 · 혼인관계증명서 등" },
    { when: `${y + 1}.2~3월`, what: "급여에 환급 / 추가 납부 반영" },
  ];
  return (
    <div className="space-y-4">
      {done ? (
        <p className="rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">
          {y}년 귀속 연말정산은 {y + 1}년 초에 끝났어요. 놓친 공제는 {y + 6}년 5월 말까지 홈택스 경정청구로 돌려받을 수 있어요.
        </p>
      ) : (
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {steps.map((s) => (
            <li key={s.when} className="rounded-xl bg-sunken/70 p-2.5">
              <p className="tnum text-[11px] font-semibold text-ink-2">{s.when}</p>
              <p className="mt-0.5 text-xs leading-snug">{s.what}</p>
            </li>
          ))}
        </ol>
      )}

      <div>
        <h3 className="mb-1 text-[12px] font-semibold text-ink-2">맞벌이 부부 배분 팁</h3>
        <ul className="divide-y divide-[var(--border)] border-y border-line text-xs">
          {[
            ["카드 사용액", "총급여가 낮은 쪽이 25% 문턱을 넘기 쉬워요. 단, 한쪽이 기본한도를 이미 채웠다면 다른 쪽으로."],
            ["의료비", "총급여 3% 문턱이 낮은 쪽으로 모으기 (가족 의료비는 공제받는 사람 쪽으로)."],
            ["주택 공제", "세대주·대출 명의자 기준이라 명의를 미리 확인하세요."],
            ["세액공제 항목", "결정세액보다 세액공제가 크면 남는 부분은 사라져요. 세금이 많은 쪽에 몰아주기."],
          ].map(([k, v]) => (
            <li key={k} className="grid grid-cols-[88px_minmax(0,1fr)] gap-2 py-1.5">
              <span className="font-medium">{k}</span>
              <span className="text-ink-2">{v}</span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="mb-1 text-[12px] font-semibold text-ink-2">{g.rule.year}년 달라진 점</h3>
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-2">
          {g.rule.changes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
      {g.rule.preview && g.ruleExact && (
        <div className="rounded-xl border border-line p-3">
          <p className="text-[12px] font-semibold">
            {g.rule.preview.year}년 예고 <span className="ml-1 text-[11px] font-normal text-ink-3">{g.rule.preview.status}</span>
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
            {g.rule.preview.items.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
