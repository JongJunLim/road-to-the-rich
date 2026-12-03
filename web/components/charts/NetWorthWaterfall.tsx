"use client";

import { useMemo } from "react";
import EChart, { type ThemeTokens } from "./EChart";
import type { NetChange } from "@/lib/summary";
import { formatCompactKRW, formatWon } from "@/lib/format";

/** 보기 좋은 아래쪽 경계 (유효숫자 2자리로 내림) */
function niceFloor(v: number): number {
  if (v <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.floor(v / p) * p;
}

/** 세로축을 0이 아닌 곳에서 시작하는지 (안내문용) */
export function netWaterfallZoomed(w: NetChange): boolean {
  const levels = levelsOf(w);
  const lo = Math.min(...levels);
  return lo > 0 && Math.max(...levels) - lo < lo * 0.2;
}

function levelsOf(w: NetChange): number[] {
  const out = [w.start];
  let acc = w.start;
  for (const s of w.steps) out.push((acc += s.value));
  return out;
}

/**
 * 순자산 변동 분해 (폭포) — 전월 순자산(회색) → 분류별 증감(+ 늘림 파랑 / − 줄임 빨강) → 부채 → 이번 달 순자산(회색)
 * 증감이 순자산에 비해 작으면 막대가 안 보이므로 세로축을 0이 아닌 곳에서 시작 (폭포 차트 관례)
 */
export default function NetWorthWaterfall({
  tokens: t,
  change,
  prevLabel,
  curLabel,
  compact,
  height,
}: {
  tokens: ThemeTokens | null;
  change: NetChange;
  prevLabel: string;
  curLabel: string;
  compact: boolean;
  height: number;
}) {
  const option = useMemo(() => {
    if (!t) return null;
    const cats = [`${prevLabel}`, ...change.steps.map((s) => s.label), `${curLabel}`];
    // [받침, 막대 높이, 실제 값, 색]
    const bars: [number, number, number, string][] = [[0, change.start, change.start, t.text3]];
    let acc = change.start;
    for (const s of change.steps) {
      const next = acc + s.value;
      bars.push([Math.min(acc, next), Math.abs(s.value), s.value, s.value >= 0 ? t.good : t.bad]);
      acc = next;
    }
    bars.push([0, change.end, change.end, t.text3]);
    const levels = levelsOf(change);
    const lo = Math.min(...levels);
    const hi = Math.max(...levels);
    const span = hi - lo;
    const zoom = lo > 0 && span < lo * 0.2;
    const yMin = zoom ? Math.max(0, niceFloor(lo - Math.max(span * 1.2, hi * 0.01))) : 0;
    const last = bars.length - 1;
    const label = (v: number, i: number) => (i === 0 || i === last ? formatCompactKRW(v) : `${v >= 0 ? "+" : "−"}${formatCompactKRW(Math.abs(v))}`);
    return {
      animationDuration: 500,
      grid: { left: 8, right: 8, top: 28, bottom: 4, containLabel: true },
      xAxis: {
        type: "category",
        data: cats,
        axisLine: { lineStyle: { color: t.axis } },
        axisTick: { show: false },
        axisLabel: { color: t.text2, fontSize: 11, interval: 0, rotate: compact && cats.length > 4 ? 35 : 0 },
      },
      yAxis: {
        type: "value",
        min: yMin,
        scale: zoom,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: t.text3, fontSize: 11, formatter: formatCompactKRW },
        splitLine: { lineStyle: { color: t.grid } },
      },
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: t.surface,
        borderColor: t.axis,
        textStyle: { color: t.text1, fontSize: 12 },
        extraCssText: "border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.12);",
        formatter: (p: { dataIndex: number }) => {
          const v = bars[p.dataIndex][2];
          const mid = p.dataIndex > 0 && p.dataIndex < last;
          return `<div style="color:${t.text3};font-size:11px">${cats[p.dataIndex]}${mid ? " (순자산 영향)" : ""}</div><b style="font-variant-numeric:tabular-nums">${mid ? (v >= 0 ? "+" : "−") : ""}${formatWon(Math.abs(v))}원</b>`;
        },
      },
      series: [
        {
          type: "bar",
          stack: "w",
          data: bars.map((b) => b[0]),
          itemStyle: { color: "transparent" },
          emphasis: { disabled: true },
          tooltip: { show: false },
          silent: true,
        },
        {
          type: "bar",
          stack: "w",
          barMaxWidth: 48,
          data: bars.map((b) => ({ value: b[1], itemStyle: { color: b[3], borderRadius: 6 } })),
          label: {
            show: true,
            position: "top",
            color: t.text1,
            fontSize: compact ? 10 : 12,
            fontWeight: 700,
            formatter: (p: { dataIndex: number }) => label(bars[p.dataIndex][2], p.dataIndex),
          },
          emphasis: { disabled: true },
        },
      ],
    };
  }, [t, change, prevLabel, curLabel, compact]);

  return <EChart option={option} height={height} ariaLabel="전월 대비 순자산 변동을 자산 분류와 부채로 나눈 폭포 차트" />;
}
