"use client";

import type { ThemeTokens } from "../charts/EChart";
import AssetDonut, { classColor } from "../charts/AssetDonut";
import type { AssetComposition } from "@/lib/summary";
import { formatCompactKRW, formatMonthLong, formatPct, formatWon } from "@/lib/format";

/**
 * 자산 구성 — 도넛(금액 기준) + 분류별 표(금액 · 비중 · 전월 대비)
 * 도넛은 1% 미만을 '기타'로 묶지만 표에는 모든 분류를 보여줌. 부채·순자산은 표 아래 요약 줄
 */
export default function AssetMixCard({
  tokens,
  comp,
  compact,
  excludedNote,
}: {
  tokens: ThemeTokens | null;
  comp: AssetComposition;
  compact: boolean;
  excludedNote?: string;
}) {
  const onlyLegacy = comp.lines.length > 0 && comp.lines.every((l) => l.cls === "분류 전");
  return (
    <section className="card flex min-w-0 flex-col p-4 sm:p-5" aria-labelledby="mix-title">
      <header>
        <h2 id="mix-title" className="text-[15px] font-semibold">
          자산 구성
        </h2>
        <p className="text-xs text-ink-3">{formatMonthLong(comp.ym)} · 금액 기준 · 분류는 BigQuery 자산 분류표</p>
      </header>
      {!comp.hasData ? (
        <p className="flex-1 py-16 text-center text-sm text-ink-3">이 달에는 자산 분류 데이터가 없어요</p>
      ) : (
        <div className="mt-3 grid flex-1 items-center gap-4 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]">
          <AssetDonut tokens={tokens} lines={comp.lines} total={comp.asset} height={compact ? 180 : 200} />
          <div className="min-w-0">
            <table className="tnum w-full text-right text-[12.5px]">
              <caption className="sr-only">자산 분류별 금액·비중·전월 대비</caption>
              <thead className="text-[11px] text-ink-3">
                <tr>
                  <th className="pb-1 text-left font-medium">분류</th>
                  <th className="pb-1 font-medium">금액</th>
                  <th className="pb-1 font-medium">비중</th>
                  <th className="pb-1 font-medium">전월 대비</th>
                </tr>
              </thead>
              <tbody>
                {comp.lines.map((l) => (
                  <tr key={l.cls} className="border-t border-line">
                    <td className="py-1.5 text-left">
                      <span className="flex items-center gap-1.5">
                        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: classColor(l.cls) }} />
                        <span className="truncate">{l.cls}</span>
                      </span>
                    </td>
                    <td className="py-1.5" title={`${formatWon(l.amount)}원`}>
                      {formatCompactKRW(l.amount)}
                    </td>
                    <td className="py-1.5 text-ink-2">{l.share === null ? "–" : l.share < 0.001 ? "<0.1%" : formatPct(l.share)}</td>
                    <td className={`py-1.5 ${!l.diff ? "text-ink-3" : l.diff > 0 ? "text-good" : "text-bad"}`}>
                      {l.diff === null ? "–" : l.diff === 0 ? "변동 없음" : `${l.diff > 0 ? "▲" : "▼"}${formatCompactKRW(Math.abs(l.diff))}`}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="text-ink-2">
                <tr className="border-t border-line">
                  <td className="pt-1.5 text-left">부채</td>
                  <td className="pt-1.5">{comp.debt ? `−${formatCompactKRW(comp.debt)}` : "0"}</td>
                  <td colSpan={2} />
                </tr>
                <tr>
                  <td className="pt-0.5 text-left font-semibold text-ink">순자산</td>
                  <td className="pt-0.5 font-semibold text-ink">{formatCompactKRW(comp.net)}</td>
                  <td colSpan={2} className="pt-0.5 text-[11px] text-ink-3">
                    {excludedNote ?? ""}
                  </td>
                </tr>
              </tfoot>
            </table>
            {onlyLegacy && <p className="mt-2 text-[11px] text-ink-3">2026년 1월 이전은 상품 구분 없이 합계만 적재되어 '분류 전'으로 보여요.</p>}
            {comp.lines.some((l) => l.cls === "Unmapped") && (
              <p className="mt-2 text-[11px] text-bad">분류표에 없는 자산이 있어요 — Data Guide ⑤에서 확인 후 asset_class_map 에 규칙을 추가하세요.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
