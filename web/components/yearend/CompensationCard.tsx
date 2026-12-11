"use client";

import { useMemo, useState } from "react";
import type { OwnerFilter, Snapshot } from "@/lib/schema";
import { buildCompensation, type CompModel } from "@/lib/compensation";
import EChart, { type ThemeTokens } from "../charts/EChart";
import { tooltipBase, tooltipHtml } from "../charts/base";

/**
 * Year End — 연봉·인센티브 히스토리 카드 (v2.7)
 * 위: 연말 기준 계약연봉 선 (+ 이직 전 회사 빈 점), 아래: 인센티브 막대 — 축을 겹치지 않게 두 칸
 * 귀속연도 필터 = 강조할 해 / KPI 기준, 사용자 필터 = 사람별 선 (전체면 둘 다)
 */

const M = 10_000;
const man = (v: number | null | undefined) => (v === null || v === undefined ? "" : Math.round(v / M).toLocaleString("ko-KR"));
const pct = (v: number | null | undefined, sign = true) =>
  v === null || v === undefined ? "–" : `${sign && v > 0 ? "+" : ""}${(Math.round(v * 1000) / 10).toFixed(1)}%`;

export default function CompensationCard({
  snapshot,
  owner,
  year,
  tokens,
}: {
  snapshot: Snapshot;
  owner: OwnerFilter;
  year: number;
  tokens: ThemeTokens | null;
}) {
  const [asTable, setAsTable] = useState(false);
  const m = useMemo(() => buildCompensation(snapshot, owner, year), [snapshot, owner, year]);
  if (!snapshot.compensation) return null; // 예전 스냅샷 (섹션 없음) → 카드 자체를 숨김

  return (
    <section className="card mt-3 p-4 sm:p-5" aria-label="연봉·인센티브 히스토리">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">
            Compensation <span className="ml-1 text-xs font-medium text-ink-3">연봉 · 인센티브 히스토리</span>
          </h2>
          <p className="text-xs text-ink-3">계약연봉은 연말 기준 · {year}년 강조 · 단위 만 원</p>
        </div>
        {m.hasData && (
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            aria-pressed={asTable}
            className="rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-2 transition hover:bg-sunken"
          >
            {asTable ? "차트" : "표"}
          </button>
        )}
      </header>

      {!m.hasData ? (
        <p className="mt-3 rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">
          {m.missingOwners.join(", ")}의 연봉 정보가 아직 없어요. BigQuery <code>prd_compensation_history</code> 에 행을 넣고 Job 을 실행하면 표시돼요.
        </p>
      ) : (
        <>
          <Kpis m={m} year={year} />
          {m.missingOwners.length > 0 && <p className="mt-2 text-[11px] text-ink-3">{m.missingOwners.join(", ")}: 입력된 연봉 정보 없음</p>}
          <div className="mt-3">{asTable ? <CompTable m={m} year={year} multi={m.series.length > 1 || owner === "all"} /> : <CompChart m={m} year={year} t={tokens} />}</div>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" }) {
  return (
    <div className="rounded-xl bg-sunken/70 p-3">
      <p className="text-[11px] text-ink-3">{label}</p>
      <p className="tnum text-lg font-bold">{value}</p>
      {sub && <p className={`text-[11px] ${tone === "good" ? "text-good" : "text-ink-3"}`}>{sub}</p>}
    </div>
  );
}

function Kpis({ m, year }: { m: CompModel; year: number }) {
  const ks = m.kpis;
  if (ks.length === 1) {
    const k = ks[0];
    return (
      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi label={`${year} 계약연봉`} value={k.salary !== null ? `${man(k.salary)}만` : "–"} sub={k.yoy !== null ? `전년 대비 ${pct(k.yoy)}` : k.salary === null ? "빈칸" : "전년 없음"} tone={k.yoy !== null && k.yoy > 0 ? "good" : undefined} />
        <Kpi label="연평균 인상률" value={pct(k.cagr, false)} sub={k.cagr !== null ? `${k.cagrFrom} → ${year} (${year - (k.cagrFrom ?? year)}년)` : "비교할 기간 없음"} />
        <Kpi label={`${year} 인센티브`} value={k.incentive !== null ? `${man(k.incentive)}만` : "–"} sub={k.incentiveRatio !== null ? `연봉 대비 ${pct(k.incentiveRatio, false)}` : undefined} />
        <Kpi label="누적 인센티브" value={`${man(k.cumIncentive)}만`} sub={`${k.firstYear ?? ""} ~ ${year}`} />
      </div>
    );
  }
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
      {m.household && <Kpi label={`${year} 가구 계약연봉`} value={`${man(m.household.salary)}만`} sub={`${m.household.people}명 합계`} />}
      {ks.map((k) => (
        <Kpi
          key={k.owner}
          label={`${year} ${k.label}`}
          value={k.salary !== null ? `${man(k.salary)}만` : "–"}
          sub={k.yoy !== null ? `전년 대비 ${pct(k.yoy)} · 연평균 ${pct(k.cagr, false)}` : undefined}
          tone={k.yoy !== null && k.yoy > 0 ? "good" : undefined}
        />
      ))}
      {m.household && <Kpi label={`${year} 가구 인센티브`} value={`${man(m.household.incentive)}만`} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function CompChart({ m, year, t }: { m: CompModel; year: number; t: ThemeTokens | null }) {
  const multi = m.series.length > 1;
  const option = useMemo(() => {
    if (!t) return null;
    const cats = m.years.map(String);
    const sel = m.years.indexOf(year);
    const colors = [t.s1, t.s2, t.s3, t.s4];
    const incColor = (i: number) => (multi ? colors[i % colors.length] : t.yeDebit);
    const series: object[] = [];
    m.series.forEach((s, i) => {
      const c = colors[i % colors.length];
      series.push({
        name: s.label,
        type: "line",
        xAxisIndex: 0,
        yAxisIndex: 0,
        data: s.salary.map((v, j) => ({ value: v, symbolSize: j === sel ? 11 : 6 })),
        connectNulls: true,
        symbol: "circle",
        itemStyle: { color: c, borderColor: t.surface, borderWidth: 2 },
        lineStyle: { width: 2.25, color: c },
        label: {
          show: true,
          position: "top",
          distance: 6,
          formatter: (p: { dataIndex: number; value: number | null }) =>
            p.value === null ? "" : `{v|${man(p.value)}}${s.raise[p.dataIndex] !== null ? `\n{p|${pct(s.raise[p.dataIndex])}}` : ""}`,
          rich: {
            v: { color: t.text1, fontSize: 11, fontWeight: 600, lineHeight: 14 },
            p: { color: t.good, fontSize: 10, lineHeight: 12 },
          },
        },
        labelLayout: { hideOverlap: true },
        emphasis: { disabled: true },
        z: 3,
      });
      if (s.prevCompany.some((v) => v !== null)) {
        series.push({
          name: `${s.label} 이직 전`,
          type: "scatter",
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: s.prevCompany,
          symbolSize: 8,
          itemStyle: { color: t.surface, borderColor: t.text3, borderWidth: 1.5 },
          label: {
            show: true,
            position: "bottom",
            color: t.text3,
            fontSize: 10,
            formatter: (p: { dataIndex: number; value: number }) => `${man(p.value)} · ${s.moveNote[p.dataIndex] ?? "이직"}`,
          },
          labelLayout: { hideOverlap: true },
          z: 4,
        });
      }
      series.push({
        name: `${s.label} 인센티브`,
        type: "bar",
        xAxisIndex: 1,
        yAxisIndex: 1,
        data: s.incentive.map((v, j) => ({ value: v, itemStyle: { opacity: j === sel ? 1 : 0.55 } })),
        barMaxWidth: 26,
        itemStyle: { color: incColor(i), borderRadius: [3, 3, 0, 0] },
        label: { show: true, position: "top", color: t.text2, fontSize: 10, formatter: (p: { value: number | null }) => (p.value ? man(p.value) : "") },
        emphasis: { disabled: true },
      });
    });

    const axisX = (gridIndex: number, show: boolean) => ({
      type: "category" as const,
      data: cats,
      gridIndex,
      axisLine: { lineStyle: { color: t.axis } },
      axisTick: { show: false },
      axisLabel: {
        show,
        color: t.text3,
        fontSize: 11,
        formatter: (v: string) => (Number(v) === year ? `{s|${v}}` : v),
        rich: { s: { color: t.text1, fontWeight: 700, fontSize: 11 } },
      },
    });
    const axisY = (gridIndex: number, split: number) => ({
      type: "value" as const,
      gridIndex,
      scale: gridIndex === 0,
      splitNumber: split,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: t.text3, fontSize: 10, formatter: (v: number) => man(v) },
      splitLine: { lineStyle: { color: t.grid } },
    });

    return {
      animationDuration: 500,
      grid: [
        { left: 8, right: 14, top: 34, height: "52%", containLabel: true },
        { left: 8, right: 14, top: "72%", bottom: 4, containLabel: true },
      ],
      xAxis: [axisX(0, false), axisX(1, true)],
      yAxis: [axisY(0, 3), axisY(1, 2)],
      tooltip: {
        ...tooltipBase(t),
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0].dataIndex;
          const items = m.series.flatMap((s, k) => {
            const out = [{ name: `${s.label} 계약연봉`, color: colors[k % colors.length], value: s.salary[i] !== null ? `${man(s.salary[i])}만 (${pct(s.raise[i])})` : "–" }];
            if (s.prevCompany[i] !== null) out.push({ name: "이직 전 회사", color: t.text3, value: `${man(s.prevCompany[i])}만` });
            out.push({ name: "인센티브", color: incColor(k), value: s.incentive[i] !== null ? `${man(s.incentive[i])}만` : "–" });
            return out;
          });
          return tooltipHtml(t, `${m.years[i]}년`, items);
        },
      },
      series,
    };
  }, [m, year, t, multi]);

  return (
    <>
      <div className="mb-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">
        {m.series.map((s, i) => (
          <span key={s.owner}>
            <span className="mr-1 inline-block h-0.5 w-3 align-middle" style={{ background: `var(--series-${(i % 4) + 1})` }} />
            {multi ? `${s.label} ` : ""}계약연봉 (연말 기준)
          </span>
        ))}
        {m.series.some((s) => s.prevCompany.some((v) => v !== null)) && (
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-full border-[1.5px] border-[var(--text-muted)] align-middle" />
            이직 전 회사
          </span>
        )}
        <span>
          <span className="mr-1 inline-block h-2 w-2.5 rounded-sm align-middle" style={{ background: multi ? "var(--series-1)" : "var(--ye-debit)" }} />
          인센티브
        </span>
      </div>
      <EChart option={option} height={300} ariaLabel="연도별 계약연봉과 인센티브" />
    </>
  );
}

/* ------------------------------------------------------------------ */
function CompTable({ m, year, multi }: { m: CompModel; year: number; multi: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="tnum w-full min-w-[760px] text-right text-xs">
        <thead className="bg-sunken text-ink-2">
          <tr>
            <th className="px-2.5 py-2 text-left font-medium">연도</th>
            {multi && <th className="px-2.5 py-2 text-left font-medium">사람</th>}
            <th className="px-2.5 py-2 text-left font-medium">회사</th>
            <th className="px-2.5 py-2 text-left font-medium">직급 · 등급</th>
            <th className="px-2.5 py-2 font-medium">년차</th>
            <th className="px-2.5 py-2 font-medium">나이</th>
            <th className="px-2.5 py-2 font-medium">계약연봉</th>
            <th className="px-2.5 py-2 font-medium">인상률</th>
            <th className="px-2.5 py-2 font-medium">세후 월</th>
            <th className="px-2.5 py-2 font-medium">인센티브</th>
            <th className="px-2.5 py-2 font-medium">실제 총급여</th>
            <th className="px-2.5 py-2 text-left font-medium">메모</th>
          </tr>
        </thead>
        <tbody>
          {m.rows.map((r, i) => (
            <tr
              key={`${r.owner}-${r.year}-${r.start_date ?? i}`}
              className={`border-t border-line ${r.year === year ? "bg-[color-mix(in_srgb,var(--series-1)_10%,transparent)] font-medium" : ""} ${r.empty ? "text-ink-3" : ""}`}
            >
              <td className="px-2.5 py-1.5 text-left">{r.year}</td>
              {multi && <td className="px-2.5 py-1.5 text-left">{r.ownerLabel}</td>}
              <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{r.company ?? ""}</td>
              <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{[r.position, r.grade].filter(Boolean).join(" · ")}</td>
              <td className="px-2.5 py-1.5">{r.career_year ?? ""}</td>
              <td className="px-2.5 py-1.5">{r.age ?? ""}</td>
              <td className="px-2.5 py-1.5">{man(r.contract_salary)}</td>
              <td className={`whitespace-nowrap px-2.5 py-1.5 ${r.raise !== null && r.raise > 0 ? "text-good" : r.raise !== null && r.raise < 0 ? "text-bad" : ""}`}>
                {r.raise !== null ? `${pct(r.raise)}${r.raiseKind === "move" ? " 이직" : ""}` : ""}
              </td>
              <td className="px-2.5 py-1.5">{man(r.net_monthly_pay)}</td>
              <td className="px-2.5 py-1.5">{man(r.incentive_amount)}</td>
              <td className="whitespace-nowrap px-2.5 py-1.5">{r.actualGross !== null ? man(r.actualGross) : r.actualPending ? <span className="text-ink-3">정산 전</span> : ""}</td>
              <td className="max-w-[260px] px-2.5 py-1.5 text-left text-ink-2">{r.note ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-3 py-2 text-left text-[11px] text-ink-3">
        단위 만 원 · 인상률 = 바로 앞 줄 대비 (회사가 바뀌면 '이직') · 실제 총급여 = 원천징수영수증 (이직한 해는 두 회사 합, 그 해 마지막 줄에 표시) · 빈칸 = 미정
      </p>
    </div>
  );
}
