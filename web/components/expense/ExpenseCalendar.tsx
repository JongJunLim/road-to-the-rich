"use client";

import type { CalDay, CalWeek, DayLine, MonthCalendar } from "@/lib/calendar";
import { expenseLevel, weekLabel } from "@/lib/calendar";
import { formatMonthLong } from "@/lib/format";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const won = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });

/** 지출 강도 배경 (단계 1~4) — 지출 색(--series-2)을 옅게 섞음 */
const LEVEL_MIX = [0, 6, 12, 19, 28];
const levelBg = (lv: number) => (lv ? `color-mix(in srgb, var(--series-2) ${LEVEL_MIX[lv]}%, transparent)` : undefined);

/** 금액 표시 — 좁은 화면(compact)은 5자 안팎으로 축약: 940 · 4.4천 · 3.3만 · 27만 · 649만 · 1.2억 */
function amt(v: number, compact: boolean): string {
  const abs = Math.abs(v);
  if (!compact) return won.format(abs);
  if (abs >= 1e8) return `${Number((abs / 1e8).toFixed(1))}억`;
  if (abs >= 1e5) return `${won.format(Math.round(abs / 1e4))}만`;
  if (abs >= 1e4) return `${Number((abs / 1e4).toFixed(1))}만`;
  if (abs >= 1e3) return `${Number((abs / 1e3).toFixed(1))}천`;
  return won.format(abs);
}

/** 지출은 −, 수입은 + (환불이 더 큰 날의 음수 지출은 +로 보임) */
const expText = (v: number, c: boolean) => `${v > 0 ? "−" : "+"}${amt(v, c)}`;
const incText = (v: number, c: boolean) => `${v < 0 ? "−" : "+"}${amt(v, c)}`;

/** 긴 금액은 한 단계 작게 (칸 안에 다 보이게) — 넓은 화면 '+6,484,535', 좁은 화면 '+648만' */
const fit = (text: string, compact: boolean) =>
  compact
    ? text.length >= 5 && !text.includes(".")
      ? "text-[9px] tracking-tight"
      : ""
    : text.length >= 10
      ? "text-[10px] tracking-tight"
      : "";

interface Props {
  model: MonthCalendar;
  compact: boolean;
  firstDate: string | null; // 일별 데이터 첫 날 (안내용)
  mains: string[]; // 적용 중인 대분류 필터 (표시용)
  hasDetail: boolean; // 스냅샷에 일 × 항목 상세(expense_daily)가 있음
  selected: string | null; // 펼친 날짜
  onSelect: (date: string | null) => void;
  lines: DayLine[]; // 펼친 날짜의 지출 상세
  ownerLabel: (id: string) => string;
  showOwner: boolean; // '전체'일 때 상세에 사람 표시
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  onPickLine: (l: DayLine) => void; // 상세 줄 → Drill down
}

/**
 * 일별 수입·지출 달력 — 일요일 시작, 줄마다 ISO 주차(W1~W53), 오른쪽 끝에 주 합계
 * 칸 배경 = 지출 강도, 날짜를 누르면 그날 지출 상세가 아래에 펼쳐짐 (상세 줄을 누르면 Drill down)
 */
export default function ExpenseCalendar(p: Props) {
  const { model, compact, firstDate } = p;
  const before = firstDate !== null && `${model.ym}-31` < firstDate;
  const selDay = p.selected ? model.weeks.flatMap((w) => w.days).find((d) => d?.date === p.selected) ?? null : null;

  const navBtn = (label: string, onClick: (() => void) | null, text: string) => (
    <button
      type="button"
      onClick={onClick ?? undefined}
      disabled={!onClick}
      aria-label={label}
      className="grid h-7 w-7 place-items-center rounded-full border border-line text-sm text-ink-2 transition hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-30"
    >
      {text}
    </button>
  );

  return (
    <section className="card flex min-w-0 flex-col p-4 sm:p-5" aria-labelledby="cal-title">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 id="cal-title" className="text-[15px] font-semibold">
              일별 수입 · 지출
            </h2>
            <div className="flex items-center gap-1">
              {navBtn("이전 달", p.onPrev, "‹")}
              <span className="tnum min-w-[78px] text-center text-[13px] font-semibold">{formatMonthLong(model.ym)}</span>
              {navBtn("다음 달", p.onNext, "›")}
            </div>
          </div>
          <p className="mt-0.5 text-xs text-ink-3">
            일요일 시작 · W = ISO 주차 · 이체 제외 ·{" "}
            {model.filtered ? (
              <b className="font-semibold text-ink-2">대분류 {p.mains.join("·")}만 (수입 제외)</b>
            ) : (
              "날짜를 누르면 그날 지출"
            )}
          </p>
        </div>
        {model.hasData && (
          <div className="tnum flex items-baseline gap-3 text-xs">
            {!model.filtered && (
              <span className="text-ink-3">
                수입 <b className="text-[13px] text-[var(--series-1)]">{incText(model.income, false)}</b>
              </span>
            )}
            <span className="text-ink-3">
              지출 <b className="text-[13px] text-ink">{expText(model.expense, false)}</b>
            </span>
          </div>
        )}
      </header>

      {before ? (
        <p className="flex-1 py-16 text-center text-sm text-ink-3">
          일별 데이터는 {firstDate!.slice(0, 4)}년 {Number(firstDate!.slice(5, 7))}월부터 있어요 (그 전은 월 합계만 적재)
        </p>
      ) : !model.hasData ? (
        <p className="flex-1 py-16 text-center text-sm text-ink-3">{model.filtered ? "이 달에는 고른 대분류 지출이 없어요" : "이 달에는 일별 거래가 없어요"}</p>
      ) : (
        <div className="mt-3 overflow-hidden rounded-xl border border-line">
          <table className="tnum w-full table-fixed border-collapse text-right">
            <caption className="sr-only">{formatMonthLong(model.ym)} 일별 수입·지출과 주 합계</caption>
            <colgroup>
              {WEEKDAYS.map((d) => (
                <col key={d} />
              ))}
              <col className={compact ? "w-[16%]" : "w-[15%]"} />
            </colgroup>
            <thead>
              <tr className="bg-sunken text-[11px] text-ink-3">
                {WEEKDAYS.map((d, i) => (
                  <th key={d} scope="col" className={`py-1.5 text-center font-medium ${i === 0 ? "text-bad" : i === 6 ? "text-[var(--series-1)]" : ""}`}>
                    {d}
                  </th>
                ))}
                <th scope="col" className="py-1.5 pr-2 text-right font-semibold text-ink-2">
                  주간
                </th>
              </tr>
            </thead>
            <tbody>
              {model.weeks.map((w) => (
                <WeekRows
                  key={`${w.isoYear}-${w.isoWeek}`}
                  week={w}
                  compact={compact}
                  max={model.maxExpense}
                  selected={p.selected}
                  onSelect={p.onSelect}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selDay && (
        <DayDetail
          day={selDay}
          filtered={model.filtered}
          hasDetail={p.hasDetail}
          lines={p.lines}
          ownerLabel={p.ownerLabel}
          showOwner={p.showOwner}
          onClose={() => p.onSelect(null)}
          onPick={p.onPickLine}
        />
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-3">
        <p>
          <span className="text-ink-2">−지출</span>
          {!model.filtered && (
            <>
              {" "}
              · <span className="text-[var(--series-1)]">+수입</span>
            </>
          )}{" "}
          · 주간 합계는 이 달 날짜만{model.filtered ? "" : " · 왼쪽 대분류 필터를 고르면 달력도 그 지출만"}
        </p>
        <span className="flex items-center gap-1.5">
          지출 적음
          {[1, 2, 3, 4].map((lv) => (
            <span key={lv} aria-hidden className="h-2.5 w-3.5 rounded-sm border border-line" style={{ background: levelBg(lv) }} />
          ))}
          많음
        </span>
      </div>
    </section>
  );
}

function WeekRows({
  week,
  compact,
  max,
  selected,
  onSelect,
}: {
  week: CalWeek;
  compact: boolean;
  max: number;
  selected: string | null;
  onSelect: (date: string | null) => void;
}) {
  const cellPad = compact ? "px-0.5 py-1.5" : "px-1.5 py-2";
  const numSize = compact ? "text-[10px]" : "text-[11.5px]";
  const line = (text: string, cls: string) => <div className={`truncate ${cls} ${fit(text, compact)}`}>{text}</div>;

  return (
    <>
      {/* 주 머리줄 — 일요일 위에 ISO 주차 */}
      <tr className="border-t border-line bg-[var(--page)]">
        <th scope="rowgroup" colSpan={8} className="px-1.5 py-0.5 text-left text-[10.5px] font-semibold text-ink-3">
          {weekLabel(week)}
        </th>
      </tr>
      <tr className="align-top">
        {week.days.map((d, i) =>
          d ? (
            <td
              key={d.date}
              className="border-l border-line p-0 first:border-l-0"
              style={{ background: levelBg(expenseLevel(d.expense, max)) }}
            >
              <button
                type="button"
                disabled={!d.hasData}
                onClick={() => onSelect(selected === d.date ? null : d.date)}
                aria-pressed={selected === d.date}
                aria-label={`${d.date} 수입 ${incText(d.income, false)}원 지출 ${expText(d.expense, false)}원${d.hasData ? " · 눌러서 지출 상세" : ""}`}
                className={`block h-full w-full text-right ${cellPad} outline-none transition enabled:hover:bg-[var(--surface-sunken)]/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] ${
                  selected === d.date ? "ring-2 ring-inset ring-[var(--accent)]" : ""
                }`}
              >
                <div className={`text-center text-[12px] font-medium ${i === 0 ? "text-bad" : i === 6 ? "text-[var(--series-1)]" : "text-ink-2"}`}>{d.day}</div>
                <div className={`mt-0.5 min-h-[2.4em] leading-tight ${numSize}`}>
                  {d.expense !== 0 && line(expText(d.expense, compact), "text-ink")}
                  {d.income !== 0 && line(incText(d.income, compact), "text-[var(--series-1)]")}
                </div>
              </button>
            </td>
          ) : (
            <td key={`e${i}`} className="border-l border-line bg-[var(--page)]/40 first:border-l-0" aria-hidden />
          ),
        )}
        <td className={`${cellPad} border-l border-line bg-sunken align-middle`}>
          <div className={`leading-tight ${numSize}`}>
            {week.expense !== 0 && line(expText(week.expense, compact), "font-semibold text-ink")}
            {week.income !== 0 && line(incText(week.income, compact), "font-semibold text-[var(--series-1)]")}
            {week.expense === 0 && week.income === 0 && <div className="text-ink-3">–</div>}
          </div>
        </td>
      </tr>
    </>
  );
}

/** 펼친 날짜의 지출 상세 — 줄을 누르면 그 분류로 Drill down */
function DayDetail({
  day,
  filtered,
  hasDetail,
  lines,
  ownerLabel,
  showOwner,
  onClose,
  onPick,
}: {
  day: CalDay;
  filtered: boolean;
  hasDetail: boolean;
  lines: DayLine[];
  ownerLabel: (id: string) => string;
  showOwner: boolean;
  onClose: () => void;
  onPick: (l: DayLine) => void;
}) {
  return (
    <div className="mt-3 rounded-xl border border-line bg-[var(--page)] p-3" role="region" aria-label={`${day.date} 지출 상세`}>
      <div className="flex items-center justify-between gap-2">
        <p className="tnum text-[13px] font-semibold">
          {Number(day.date.slice(5, 7))}월 {day.day}일 ({WEEKDAYS[day.weekday]})
          <span className="ml-2 font-normal text-ink-3">
            지출 <b className="text-ink">{expText(day.expense, false)}</b>
            {!filtered && day.income !== 0 && (
              <>
                {" "}
                · 수입 <b className="text-[var(--series-1)]">{incText(day.income, false)}</b>
              </>
            )}
          </span>
        </p>
        <button type="button" onClick={onClose} aria-label="상세 닫기" className="grid h-6 w-6 place-items-center rounded-full text-ink-3 hover:bg-sunken">
          ✕
        </button>
      </div>
      {!hasDetail ? (
        <p className="mt-2 text-xs text-ink-3">이 스냅샷에는 날짜별 상세가 없어요. rttr-publish 를 새 버전으로 실행하면 보여요.</p>
      ) : lines.length ? (
        <ul className="mt-2 max-h-[240px] divide-y divide-[var(--border)] overflow-y-auto">
          {lines.map((l, i) => (
            <li key={`${l.owner}-${l.main}-${l.sub}-${l.item}-${i}`}>
              <button
                type="button"
                onClick={() => onPick(l)}
                title={`${l.main} › ${l.sub} 로 Drill down`}
                className="flex w-full items-center gap-2 py-1.5 text-left text-[12px] hover:bg-sunken"
              >
                <span className="w-[42%] shrink-0 truncate text-ink-3">
                  {l.main} › {l.sub}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink">{l.item}</span>
                {showOwner && <span className="shrink-0 rounded-full border border-line px-1.5 text-[10.5px] text-ink-2">{ownerLabel(l.owner)}</span>}
                <b className="tnum shrink-0 text-ink">{expText(l.amount, false)}</b>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-ink-3">이날 지출은 없어요{day.income !== 0 ? " (수입만 있음)" : ""}.</p>
      )}
    </div>
  );
}
