"use client";

import { useMemo } from "react";
import EChart, { type ThemeTokens } from "./EChart";
import type { ClassLine } from "@/lib/summary";
import { formatCompactKRW, formatPct, formatWon } from "@/lib/format";

/** 자산 분류 색 — 라이트·다크 모두에서 읽히는 중간 톤. 주황(지출 색)은 쓰지 않음 */
export const CLASS_COLORS: Record<string, string> = {
  "주식·ETF": "#2a78d6",
  "ISA·예수금": "#7fb1ea",
  전세보증금: "#c98500",
  입출금: "#7a6fd6",
  "청약·적금": "#1baf7a",
  "연금·보험": "#d4537e",
  "분류 전": "#a8a6a0",
  Unmapped: "#d03b3b",
};
export const classColor = (cls: string) => CLASS_COLORS[cls] ?? "#898781";

/** 도넛에서 따로 보이기엔 작은 조각(1% 미만)은 '기타'로 묶음 — 범례 표에는 모두 표시 */
export const SMALL_SHARE = 0.01;

/**
 * 자산 구성 도넛 — 금액 기준, 가운데는 총자산 (HTML 로 겹쳐 그림)
 * 0 이하인 분류는 비율이 없으므로 그리지 않음
 */
export default function AssetDonut({
  tokens: t,
  lines,
  total,
  height,
}: {
  tokens: ThemeTokens | null;
  lines: ClassLine[];
  total: number;
  height: number;
}) {
  const option = useMemo(() => {
    if (!t) return null;
    const smallAll = lines.filter((l) => l.share !== null && l.share < SMALL_SHARE);
    // 작은 조각이 하나뿐이면 묶지 않고 그 이름 그대로
    const big = lines.filter((l) => (l.share ?? 0) >= SMALL_SHARE || (smallAll.length === 1 && smallAll[0] === l));
    const small = smallAll.length > 1 ? smallAll : [];
    const data = big.map((l) => ({ name: l.cls, value: l.amount, itemStyle: { color: classColor(l.cls) } }));
    if (small.length) {
      data.push({ name: `기타 (${small.map((l) => l.cls).join("·")})`, value: small.reduce((a, l) => a + l.amount, 0), itemStyle: { color: "#898781" } });
    }
    const sum = data.reduce((a, d) => a + d.value, 0);
    return {
      animationDuration: 500,
      tooltip: {
        trigger: "item",
        confine: true,
        backgroundColor: t.surface,
        borderColor: t.axis,
        textStyle: { color: t.text1, fontSize: 12 },
        extraCssText: "border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.12);",
        formatter: (p: { name: string; value: number }) =>
          `<div style="color:${t.text3};font-size:11px">${p.name}</div><b style="font-variant-numeric:tabular-nums">${formatWon(p.value)}원</b> · ${formatPct(p.value / sum)}`,
      },
      series: [
        {
          type: "pie",
          radius: ["58%", "86%"],
          center: ["50%", "50%"],
          avoidLabelOverlap: true,
          padAngle: data.length > 1 ? 1 : 0,
          itemStyle: { borderRadius: 4, borderColor: t.surface, borderWidth: 1 },
          label: { show: false },
          labelLine: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          data,
        },
      ],
    };
  }, [t, lines]);

  return (
    <div className="relative" style={{ height }}>
      <EChart option={option} height={height} ariaLabel="자산 분류별 구성 비율 도넛 차트" />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[11px] text-ink-3">총자산</span>
        <span className="tnum text-lg font-bold text-ink">{formatCompactKRW(total)}</span>
      </div>
    </div>
  );
}
