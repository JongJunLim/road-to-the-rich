"use client";

import Link from "next/link";
import type { SummaryLine, Tone } from "@/lib/summary";

const ICON: Record<SummaryLine["id"], string> = { asset: "◆", saving: "₩", expense: "≡" };
const TONE_TEXT: Record<Tone, string> = { good: "text-good", bad: "text-bad", neutral: "text-ink" };
const TONE_MARK: Record<Tone, string> = { good: "▲", bad: "▼", neutral: "" };

/**
 * 이번 달 한 줄 요약 — 순자산 · 저축 · 지출 3문장
 * 문장을 누르면 근거가 있는 곳으로 이동 (변동 분해 / 가계부 추이 카드로 스크롤, 지출은 Expense 탭)
 */
export default function MonthSummary({
  lines,
  basis,
  onJump,
}: {
  lines: SummaryLine[];
  basis: string; // 예: '자산 12/01 · 가계부 11월 기준'
  onJump: (target: "change" | "ledger") => void;
}) {
  if (!lines.length) return null;
  return (
    <section className="card mt-3 p-3.5 sm:p-4" aria-labelledby="sum-title">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-2">
        <h2 id="sum-title" className="text-sm font-semibold">
          이번 달 요약
        </h2>
        <span className="text-[11px] text-ink-3">{basis}</span>
      </header>
      <ul className="grid gap-1.5 lg:grid-cols-3">
        {lines.map((l) => {
          const body = (
            <>
              <span aria-hidden className={`mt-px w-4 shrink-0 text-center text-[13px] ${TONE_TEXT[l.tone]}`}>
                {ICON[l.id]}
              </span>
              <span className="min-w-0 flex-1 leading-snug">
                <b className={`font-semibold ${TONE_TEXT[l.tone]}`}>
                  {TONE_MARK[l.tone] && <span aria-hidden>{TONE_MARK[l.tone]} </span>}
                  {l.lead}
                </b>
                {l.detail && <span className="block text-xs text-ink-3">{l.detail}</span>}
              </span>
              <span aria-hidden className="shrink-0 self-center text-xs text-ink-3">
                {l.target === "expense" ? "→" : "↓"}
              </span>
            </>
          );
          const cls = "flex w-full items-start gap-2 rounded-xl bg-sunken px-3 py-2 text-left text-[13px] transition hover:bg-[var(--grid)]";
          return (
            <li key={l.id}>
              {l.target === "expense" ? (
                <Link href="/expense" className={cls} aria-label={`${l.lead}. ${l.detail} — 지출 분석으로 이동`}>
                  {body}
                </Link>
              ) : (
                <button type="button" className={cls} onClick={() => onJump(l.target as "change" | "ledger")}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
