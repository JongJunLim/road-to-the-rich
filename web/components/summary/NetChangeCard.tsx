"use client";

import { forwardRef } from "react";
import type { ThemeTokens } from "../charts/EChart";
import NetWorthWaterfall, { netWaterfallZoomed } from "../charts/NetWorthWaterfall";
import type { NetChange } from "@/lib/summary";
import { formatCompactKRW } from "@/lib/format";

/** 순자산 변동 분해 카드 — 비교할 전월이 없으면 안내 문구 */
const NetChangeCard = forwardRef<
  HTMLElement,
  { tokens: ThemeTokens | null; change: NetChange | null; ym: string; compact: boolean; excludedNote?: string }
>(function NetChangeCard({ tokens, change, ym, compact, excludedNote }, ref) {
  const prevM = Number(ym.slice(5)) === 1 ? 12 : Number(ym.slice(5)) - 1;
  const curM = Number(ym.slice(5));
  const diff = change ? change.end - change.start : 0;
  return (
    <section ref={ref} className="card flex min-w-0 scroll-mt-4 flex-col p-4 sm:p-5" aria-labelledby="chg-title">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3">
        <div className="min-w-0">
          <h2 id="chg-title" className="text-[15px] font-semibold">
            순자산 변동 분해
          </h2>
          <p className="text-xs text-ink-3">
            {prevM}월 → {curM}월 · 늘린 분류 파랑, 줄인 분류 빨강
            {change && netWaterfallZoomed(change) ? " · 변동을 보이게 세로축을 0이 아닌 곳에서 시작" : ""}
          </p>
        </div>
        {change && diff !== 0 && (
          <span className={`tnum text-sm font-semibold ${diff > 0 ? "text-good" : "text-bad"}`}>
            {diff > 0 ? "▲" : "▼"}
            {formatCompactKRW(Math.abs(diff))}
          </span>
        )}
      </header>
      {change ? (
        <div className="mt-2 min-w-0 flex-1">
          <NetWorthWaterfall
            tokens={tokens}
            change={change}
            prevLabel={`${prevM}월 순자산`}
            curLabel={`${curM}월 순자산`}
            compact={compact}
            height={compact ? 240 : 250}
          />
          {excludedNote && <p className="mt-1 text-[11px] text-ink-3">{excludedNote} — 두 달 모두 데이터가 있는 사람끼리 비교</p>}
        </div>
      ) : (
        <p className="flex-1 py-16 text-center text-sm text-ink-3">전월 자산 분류 데이터가 없어 비교할 수 없어요</p>
      )}
    </section>
  );
});

export default NetChangeCard;
