"use client";

import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import { BarChart, HeatmapChart, LineChart, PieChart, ScatterChart, TreemapChart } from "echarts/charts";
import {
  GridComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
  AxisPointerComponent,
  VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

// 필요한 모듈만 등록 (번들 크기 최소화)
echarts.use([
  LineChart,
  ScatterChart,
  TreemapChart, // Investment 화면 종목 구성
  BarChart, // Investment 화면 변동 분해 · 평가손익, Expense 증감 분해
  HeatmapChart, // Expense 화면 대분류 × 월
  PieChart, // Road To The Rich 자산 구성 도넛 (v2.5)
  VisualMapComponent, // 히트맵 색 눈금
  GridComponent,
  TooltipComponent,
  AxisPointerComponent,
  MarkPointComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

/** CSS 토큰 → 차트 색. 라이트/다크 전환 시 자동 갱신 */
export interface ThemeTokens {
  surface: string;
  text1: string;
  text2: string;
  text3: string;
  grid: string;
  axis: string;
  s1: string;
  s2: string;
  s3: string;
  s4: string;
  s1Wash: string;
  good: string;
  bad: string;
  // 화면 2 (Year End) 지표 색
  yeGross: string;
  yeNet: string;
  yeCard: string;
  yeCredit: string;
  yeDebit: string;
}

function readTokens(): ThemeTokens {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    surface: v("--surface"),
    text1: v("--text-primary"),
    text2: v("--text-secondary"),
    text3: v("--text-muted"),
    grid: v("--grid"),
    axis: v("--axis"),
    s1: v("--series-1"),
    s2: v("--series-2"),
    s3: v("--series-3"),
    s4: v("--series-4"),
    s1Wash: v("--series-1-wash"),
    good: v("--delta-good"),
    bad: v("--delta-bad"),
    yeGross: v("--ye-gross"),
    yeNet: v("--ye-net"),
    yeCard: v("--ye-card"),
    yeCredit: v("--ye-credit"),
    yeDebit: v("--ye-debit"),
  };
}

export function useThemeTokens(): ThemeTokens | null {
  const [tokens, setTokens] = useState<ThemeTokens | null>(null);
  useEffect(() => {
    const update = () => setTokens(readTokens());
    update();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    const obs = new MutationObserver(update); // data-theme 토글 대응
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mq.removeEventListener("change", update);
      obs.disconnect();
    };
  }, []);
  return tokens;
}

/** 클릭한 데이터 정보 (Drill down 용) */
export interface ChartClick {
  seriesIndex?: number;
  dataIndex: number;
  name: string;
  data?: unknown;
}

interface Props {
  option: EChartsCoreOption | null;
  height: number;
  ariaLabel: string;
  onClick?: (p: ChartClick) => void;
}

export default function EChart({ option, height, ariaLabel, onClick }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: "canvas" });
    chartRef.current = chart;
    chart.on("click", (p) => clickRef.current?.(p as unknown as ChartClick));
    // 카드 폭이 바뀌면(회전·창 크기·레이아웃 전환) 다시 그림
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (option && chartRef.current) chartRef.current.setOption(option, { notMerge: true });
  }, [option]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={ariaLabel}
      style={{ width: "100%", height, cursor: onClick ? "pointer" : undefined }}
    />
  );
}
