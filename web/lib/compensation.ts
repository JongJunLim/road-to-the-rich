import type { CompensationRow, OwnerFilter, OwnerId, Snapshot } from "./schema";

/**
 * Year End 연봉·인센티브 히스토리 (v2.7)
 *
 *  - 한 해에 여러 줄(이직)이면 start_date 순서, 그 해 대표값은 '연말 기준' = 마지막 줄의 계약연봉
 *  - 인상률: 차트·KPI 는 연말 기준끼리(전년 대비), 표는 바로 앞 줄 대비 (회사가 바뀌면 '이직')
 *  - 빈칸(null)은 그대로 빈칸 — 0 으로 보지 않음, 차트에서도 빠짐 (목표 연봉 점선 없음)
 *  - 사람별로 따로 계산, 둘 이상이 같은 해 연봉이 있으면 가구 합계도 계산 (배우자 데이터 추가 대비)
 */

export interface CompTableRow extends CompensationRow {
  ownerLabel: string;
  raise: number | null; // 바로 앞 줄(같은 사람) 대비
  raiseKind: "yoy" | "move" | null; // move = 회사가 바뀜
  isYearEnd: boolean; // 그 해 마지막 줄 (연말 기준)
  empty: boolean; // 연봉이 빈칸인 줄 (미래 연도 등)
  actualGross: number | null; // 원천징수영수증 총급여 (그 해 마지막 줄에만)
  actualPending: boolean; // 급여 데이터는 있지만 아직 연말정산 전
}

export interface CompSeries {
  owner: OwnerId;
  label: string;
  salary: (number | null)[]; // years 축 기준, 연말 기준 계약연봉
  prevCompany: (number | null)[]; // 같은 해 이직 전 회사 연봉 (그 해 첫 줄)
  moveNote: (string | null)[]; // '6월 이직' 등
  incentive: (number | null)[];
  raise: (number | null)[]; // 연말 기준 전년 대비
}

export interface CompKpi {
  owner: OwnerId;
  label: string;
  year: number;
  salary: number | null;
  yoy: number | null;
  cagr: number | null;
  cagrFrom: number | null; // 연평균 인상률 시작 연도
  incentive: number | null;
  incentiveRatio: number | null; // 인센티브 ÷ 연봉
  cumIncentive: number; // 첫 해 ~ 선택 연도 누적
  firstYear: number | null;
}

export interface CompModel {
  hasData: boolean; // 선택한 사람 중 한 명이라도 행이 있는지
  years: number[]; // 차트 축 — 연봉이 있는 첫 해 ~ 마지막 해
  series: CompSeries[];
  rows: CompTableRow[];
  kpis: CompKpi[]; // 사람별 (선택 연도)
  household: { salary: number; incentive: number; people: number } | null; // 두 사람 이상 연봉이 있을 때만
  missingOwners: string[]; // 선택했지만 데이터가 없는 사람 이름
}

const byStart = (a: CompensationRow, b: CompensationRow) =>
  a.year - b.year || (a.start_date ?? "9999").localeCompare(b.start_date ?? "9999");

/** 그 해 연말 기준 연봉 = 연봉이 있는 마지막 줄 */
export function yearEndSalary(rows: CompensationRow[], year: number): number | null {
  const ys = rows.filter((r) => r.year === year && r.contract_salary !== null).sort(byStart);
  return ys.length ? ys[ys.length - 1].contract_salary : null;
}

export function incentiveOf(rows: CompensationRow[], year: number): number | null {
  const vals = rows.filter((r) => r.year === year && r.incentive_amount !== null).map((r) => r.incentive_amount as number);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
}

export function cagr(from: number, to: number, years: number): number | null {
  if (years <= 0 || from <= 0) return null;
  return Math.pow(to / from, 1 / years) - 1;
}

function grossFor(s: Snapshot, owner: OwnerId, year: number): { gross: number | null; pending: boolean } {
  const annual = (s.year_end_annual ?? []).filter((r) => r.owner === owner && r.year === year);
  if (annual.length) return { gross: annual.reduce((a, r) => a + r.gross_pay, 0), pending: false };
  const monthly = (s.year_end_monthly ?? []).some((r) => r.owner === owner && r.year === year && r.metric === "gross" && r.amount > 0);
  return { gross: null, pending: monthly };
}

const MONTH = (d: string | null) => (d ? Number(d.slice(5, 7)) : null);

export function buildCompensation(s: Snapshot, owner: OwnerFilter, year: number): CompModel {
  const people = s.owners.filter((o) => owner === "all" || o.id === owner);
  const all = (s.compensation ?? []).filter((r) => people.some((p) => p.id === r.owner)).sort(byStart);
  const label = (id: OwnerId) => people.find((p) => p.id === id)?.label ?? id;

  const withPay = all.filter((r) => r.contract_salary !== null);
  const years: number[] = [];
  if (withPay.length) {
    const lo = Math.min(...withPay.map((r) => r.year));
    const hi = Math.max(...withPay.map((r) => r.year));
    for (let y = lo; y <= hi; y++) years.push(y);
  }

  const series: CompSeries[] = [];
  const kpis: CompKpi[] = [];
  const rows: CompTableRow[] = [];

  for (const p of people) {
    const mine = all.filter((r) => r.owner === p.id);
    if (!mine.length) continue;

    // 표: 바로 앞 줄(연봉 있는) 대비
    let prev: CompensationRow | null = null;
    const lastIdxOfYear = new Map<number, number>();
    mine.forEach((r, i) => lastIdxOfYear.set(r.year, i));
    mine.forEach((r, i) => {
      let raise: number | null = null;
      let raiseKind: CompTableRow["raiseKind"] = null;
      if (r.contract_salary !== null && prev?.contract_salary) {
        raise = r.contract_salary / prev.contract_salary - 1;
        raiseKind = r.company && prev.company && r.company !== prev.company ? "move" : "yoy";
      }
      const isYearEnd = lastIdxOfYear.get(r.year) === i;
      const g = isYearEnd ? grossFor(s, p.id, r.year) : { gross: null, pending: false };
      rows.push({
        ...r,
        ownerLabel: p.label,
        raise,
        raiseKind,
        isYearEnd,
        empty: r.contract_salary === null,
        actualGross: g.gross,
        actualPending: g.pending,
      });
      if (r.contract_salary !== null) prev = r;
    });

    // 차트: 연말 기준
    const salary = years.map((y) => yearEndSalary(mine, y));
    const prevCompany = years.map((y) => {
      const ys = mine.filter((r) => r.year === y && r.contract_salary !== null).sort(byStart);
      return ys.length > 1 ? ys[0].contract_salary : null;
    });
    const moveNote = years.map((y) => {
      const ys = mine.filter((r) => r.year === y && r.contract_salary !== null).sort(byStart);
      if (ys.length < 2) return null;
      const m = MONTH(ys[ys.length - 1].start_date);
      return m ? `${m}월 이직` : "이직";
    });
    const raise = salary.map((v, i) => (i > 0 && v !== null && salary[i - 1] ? v / (salary[i - 1] as number) - 1 : null));
    series.push({ owner: p.id, label: p.label, salary, prevCompany, moveNote, incentive: years.map((y) => incentiveOf(mine, y)), raise });

    // KPI (선택 연도)
    const firstYear = mine.find((r) => r.contract_salary !== null)?.year ?? null;
    const sal = yearEndSalary(mine, year);
    const prevSal = yearEndSalary(mine, year - 1);
    const inc = incentiveOf(mine, year);
    kpis.push({
      owner: p.id,
      label: p.label,
      year,
      salary: sal,
      yoy: sal !== null && prevSal ? sal / prevSal - 1 : null,
      cagr: sal !== null && firstYear !== null && firstYear < year ? cagr(yearEndSalary(mine, firstYear) ?? 0, sal, year - firstYear) : null,
      cagrFrom: firstYear,
      incentive: inc,
      incentiveRatio: inc !== null && sal ? inc / sal : null,
      cumIncentive: mine.filter((r) => r.year <= year).reduce((a, r) => a + (r.incentive_amount ?? 0), 0),
      firstYear,
    });
  }

  const withSalary = kpis.filter((k) => k.salary !== null);
  const household =
    withSalary.length >= 2
      ? { salary: withSalary.reduce((a, k) => a + (k.salary ?? 0), 0), incentive: withSalary.reduce((a, k) => a + (k.incentive ?? 0), 0), people: withSalary.length }
      : null;

  rows.sort((a, b) => a.year - b.year || a.owner.localeCompare(b.owner) || (a.start_date ?? "9999").localeCompare(b.start_date ?? "9999"));
  return {
    hasData: all.length > 0,
    years,
    series,
    rows,
    kpis,
    household,
    missingOwners: people.filter((p) => !all.some((r) => r.owner === p.id)).map((p) => p.label),
  };
}
