/**
 * 📌 연말정산 가이드 — 연도별 세법 규칙 (사람이 직접 고치는 파일, v2.6)
 *
 * 화면의 연말정산 가이드는 "선택한 귀속연도"의 규칙을 이 파일에서 찾아 보여줍니다.
 *  - 세율표(과세표준 구간)는 여기 없음 → BigQuery banksalad_prd.prd_comprehensive_income_tax_rate_table 에 행 추가
 *  - 카드 공제율·한도, 올해 달라진 점, 다음 해 예고 → YEAR_RULES 에 연도 하나 추가 (직전 연도 블록 복사 후 수정)
 *  - 체크리스트 항목 → CHECKLIST 의 from / to (적용 귀속연도) 와 variants (연도별 문구)
 *    예) 결혼세액공제가 2027년까지 연장되면 marriage 항목의 to: 2026 → 2027 로 바꾸고 문구만 수정
 *  - 가계부 자동 확인 기준 → DETECT (가계부 대분류·중분류 / 자산 분류 이름 패턴)
 *
 * 규칙이 없는 연도를 고르면 가장 가까운 이전 연도 규칙을 쓰고, 화면에 "규칙 미반영" 안내를 띄웁니다.
 * 고친 뒤에는 npm test → npm run build → 웹 배포 (데이터 Job 재실행은 필요 없음)
 */

export const RULES_CHECKED_AT = "2026-12-10"; // 마지막으로 세법을 확인한 날 (화면 표시용)

const M = 10_000; // 만 원

export interface CardRule {
  /** 공제율 (0.15 = 15%) — gym 이 null 이면 해당 연도에 없는 항목 */
  rates: { credit: number; debit: number; culture: number; market: number; transit: number; gym: number | null };
  /** 기본 공제한도 — 총급여 7천만 원 이하 / 초과 (2022년까지는 1.2억 초과 구간이 따로 있음) */
  baseLimit: { upTo70m: number; over70m: number; over120m?: number };
  /** 자녀 1명당 기본한도 상향 (2026~) */
  perChild?: { upTo70m: number; over70m: number; maxChildren: number };
  /** 추가 공제한도(전통시장·대중교통·문화비 합산) — null 이면 항목별 한도(2022년까지, 대중교통 기준 100만으로 계산) */
  extraLimit: { upTo70m: number; over70m: number } | null;
  notes: string[]; // 그 해 한시 특례 등 계산에 반영하지 않은 내용
}

export interface YearRule {
  year: number;
  card: CardRule;
  changes: string[]; // 이 해에 달라진 점
  preview?: { year: number; status: string; items: string[] }; // 다음 해 예고 (확정 전이면 status 에 표시)
}

const BASE_RATES = { credit: 0.15, debit: 0.3, culture: 0.3, market: 0.4, transit: 0.4, gym: null };

export const YEAR_RULES: YearRule[] = [
  {
    year: 2021,
    card: {
      rates: BASE_RATES,
      baseLimit: { upTo70m: 300 * M, over70m: 250 * M, over120m: 200 * M },
      extraLimit: null,
      notes: [
        "전통시장·대중교통·문화비(총급여 7천만 원 이하)는 항목별로 각각 추가 한도가 있었어요 (총급여 구간별 차등).",
        "그 해 한시 특례는 이 화면 계산에 반영하지 않았어요 — 국세청 해당 연도 안내를 함께 보세요.",
      ],
    },
    changes: ["이 연도는 기본 규칙만 정리되어 있어요."],
  },
  {
    year: 2022,
    card: {
      rates: BASE_RATES,
      baseLimit: { upTo70m: 300 * M, over70m: 250 * M, over120m: 200 * M },
      extraLimit: null,
      notes: [
        "2022년 7~12월 대중교통 공제율 80% (상반기 40%) — 화면 계산은 40% 기준이라 실제 공제가 더 클 수 있어요.",
        "전년보다 늘어난 카드 사용분 추가공제(최대 100만 원)는 계산에 반영하지 않았어요.",
        "전통시장·대중교통·문화비는 항목별로 각각 추가 한도가 있었어요.",
      ],
    },
    changes: ["하반기 대중교통 공제율 80% 한시 상향", "카드 사용 증가분 추가공제 (최대 100만 원)"],
  },
  {
    year: 2023,
    card: {
      rates: { ...BASE_RATES, transit: 0.8 },
      baseLimit: { upTo70m: 300 * M, over70m: 250 * M },
      extraLimit: { upTo70m: 300 * M, over70m: 200 * M },
      notes: [
        "대중교통 80%는 2023년 1년 내내 적용됐어요.",
        "전통시장 50%·문화비 40%는 2023년 4~12월 사용분 (화면 계산에는 대중교통만 반영).",
      ],
    },
    changes: [
      "과세표준 구간 상향 (1,200만 → 1,400만, 4,600만 → 5,000만 원)",
      "카드 기본한도 2단계로 단순화 (총급여 7천만 원 기준) · 추가 한도 합산 300만/200만 원으로 통합",
      "연금계좌 세액공제 한도 상향 (연금저축 600만 · IRP 합산 900만 원)",
      "월세 세액공제율 15~17%로 상향",
    ],
  },
  {
    year: 2024,
    card: {
      rates: BASE_RATES,
      baseLimit: { upTo70m: 300 * M, over70m: 250 * M },
      extraLimit: { upTo70m: 300 * M, over70m: 200 * M },
      notes: ["2023년보다 5% 넘게 더 쓴 금액의 10% 추가공제(최대 100만 원, 2024년 한시)는 계산에 반영하지 않았어요."],
    },
    changes: [
      "결혼세액공제 신설 (2024~2026년 혼인신고, 1인 50만 원)",
      "카드 사용 증가분 추가공제 (2024년 한시, 최대 100만 원)",
      "월세 세액공제 대상·한도 확대 (총급여 8천만 원 이하, 연 1,000만 원)",
    ],
  },
  {
    year: 2025,
    card: {
      rates: { ...BASE_RATES, gym: 0.3 },
      baseLimit: { upTo70m: 300 * M, over70m: 250 * M },
      extraLimit: { upTo70m: 300 * M, over70m: 200 * M },
      notes: ["수영장·체력단련장 30%는 2025년 7월 1일 이후 결제분부터 (총급여 7천만 원 이하)."],
    },
    changes: [
      "수영장·체력단련장 이용료 30% 공제 (2025.7.1 이후 결제분)",
      "주택청약 소득공제 대상에 무주택 세대주의 배우자 추가",
      "자녀세액공제 상향 (첫째 25만 · 둘째 30만 · 셋째부터 40만 원)",
    ],
  },
  {
    year: 2026,
    card: {
      rates: { ...BASE_RATES, gym: 0.3 },
      baseLimit: { upTo70m: 300 * M, over70m: 250 * M },
      perChild: { upTo70m: 50 * M, over70m: 25 * M, maxChildren: 2 },
      extraLimit: { upTo70m: 300 * M, over70m: 200 * M },
      notes: [],
    },
    changes: [
      "카드 기본한도 자녀 1명당 50만 원 상향 (총급여 7천만 원 초과는 25만 원, 최대 2명) · 2028년까지 연장",
      "전세대출: 대출기관이 임대인에게 바로 지급한 대출도 원리금 상환액 공제 인정",
      "결혼세액공제 마지막 해 (2026.12.31 혼인신고분까지)",
    ],
    preview: {
      year: 2027,
      status: "정부 세법개정안 기준 · 국회 확정 전",
      items: [
        "대중교통 40% 추가공제 폐지 추진",
        "문화비 공제의 소득요건(총급여 7천만 원 이하) 폐지",
        "카드 추가 공제한도 축소",
        "결혼세액공제는 2026년 신고분으로 종료 — 정부는 보조금 방식 전환 검토",
      ],
    },
  },
];

/** 선택 연도 규칙 — 없으면 가장 가까운 이전 연도 (그것도 없으면 가장 오래된 연도) */
export function ruleFor(year: number): { rule: YearRule; exact: boolean } {
  const sorted = [...YEAR_RULES].sort((a, b) => a.year - b.year);
  const exact = sorted.find((r) => r.year === year);
  if (exact) return { rule: exact, exact: true };
  const before = sorted.filter((r) => r.year < year).pop();
  return { rule: before ?? sorted[0], exact: false };
}

/* ------------------------------------------------------------------ */
/* 가계부·자산에서 자동으로 찾아보는 기준                                */
/* ------------------------------------------------------------------ */
export type DetectKey = "loanInterest" | "housingSaving" | "pension" | "insurance" | "medical" | "education" | "donation" | "transit" | "gym";

export type Detect =
  | { source: "expense"; label: string; main?: RegExp; sub?: RegExp } // expense_item 대분류·중분류
  | { source: "asset"; label: string; assetClass: RegExp }; // asset_class 자산 분류 (연말 잔액 보유 여부)

export const DETECT: Record<DetectKey, Detect> = {
  loanInterest: { source: "expense", label: "가계부 대출이자", main: /금융|주거/, sub: /이자|대출/ },
  housingSaving: { source: "asset", label: "청약·적금 자산", assetClass: /청약/ },
  pension: { source: "asset", label: "연금·보험 자산", assetClass: /연금/ },
  insurance: { source: "expense", label: "가계부 보험료", main: /금융/, sub: /보험/ },
  medical: { source: "expense", label: "가계부 의료비", main: /의료/, sub: /^(?!건강용품|건강식품)/ },
  education: { source: "expense", label: "가계부 교육비", main: /교육/ },
  donation: { source: "expense", label: "가계부 기부금", sub: /기부|헌금|후원/ },
  transit: { source: "expense", label: "가계부 대중교통", main: /교통/, sub: /대중교통|지하철|버스|철도|기차/ },
  gym: { source: "expense", label: "가계부 헬스·수영", sub: /헬스|피트니스|수영/ },
};

/* ------------------------------------------------------------------ */
/* 공제 체크리스트 (참고용 — 체크 상태는 저장하지 않음)                   */
/* ------------------------------------------------------------------ */
export type ChecklistGroup = "주거" | "결혼·가족" | "카드·소비" | "노후·보험" | "의료·교육·기부" | "서류·마무리";
export const CHECKLIST_GROUPS: ChecklistGroup[] = ["주거", "결혼·가족", "카드·소비", "노후·보험", "의료·교육·기부", "서류·마무리"];

export interface ChecklistVariant {
  from?: number; // 이 문구가 적용되는 첫 귀속연도
  to?: number; // 마지막 귀속연도
  rule: string;
  maxGross?: number; // 총급여 상한 — 넘으면 '대상 아님'
}

export interface ChecklistItem {
  id: string;
  group: ChecklistGroup;
  title: string;
  kind: "소득공제" | "세액공제" | "서류";
  from?: number; // 항목 자체가 있는 귀속연도 범위 (밖이면 숨김)
  to?: number;
  variants: ChecklistVariant[]; // 연도별 문구 — 선택 연도에 맞는 첫 번째 것
  docs?: string; // 준비 서류
  note?: string; // 함께 볼 메모
  detect?: DetectKey;
  tab?: "card"; // 자세한 내용이 있는 탭
}

export const CHECKLIST: ChecklistItem[] = [
  // 주거
  {
    id: "jeonse",
    group: "주거",
    title: "전세대출 원리금 상환액",
    kind: "소득공제",
    variants: [
      { to: 2022, rule: "상환한 원금+이자의 40%, 청약저축과 합산 연 300만 원 한도 · 무주택 세대주, 국민주택규모" },
      { from: 2023, to: 2025, rule: "상환한 원금+이자의 40%, 청약저축과 합산 연 400만 원 한도 · 무주택 세대주, 국민주택규모" },
      { from: 2026, rule: "상환한 원금+이자의 40%, 청약저축과 합산 연 400만 원 한도 · 무주택 세대주, 국민주택규모 · 대출기관이 임대인에게 바로 지급한 대출도 인정" },
    ],
    docs: "주택자금 상환증명서 (대출 은행) · 간소화에 없으면 따로 제출",
    note: "가계부에는 이자만 보여요 — 원금 상환분도 공제 대상이에요.",
    detect: "loanInterest",
  },
  {
    id: "housingSaving",
    group: "주거",
    title: "주택청약종합저축",
    kind: "소득공제",
    variants: [
      { to: 2022, rule: "납입액(연 240만 원 한도)의 40% · 무주택 세대주", maxGross: 7000 * M },
      { from: 2023, to: 2024, rule: "납입액(연 300만 원 한도)의 40% · 무주택 세대주", maxGross: 7000 * M },
      { from: 2025, rule: "납입액(연 300만 원 한도)의 40% · 무주택 세대주와 그 배우자", maxGross: 7000 * M },
    ],
    docs: "무주택확인서 (가입 은행, 다음 해 2월 말까지 · 한 번 내면 계속 인정)",
    note: "가입 5년 안에 해지하면 공제받은 세금을 다시 내야 해요.",
    detect: "housingSaving",
  },
  {
    id: "rent",
    group: "주거",
    title: "월세",
    kind: "세액공제",
    variants: [
      { to: 2022, rule: "월세액의 10~12%, 연 750만 원 한도 · 무주택 세대주", maxGross: 7000 * M },
      { from: 2023, to: 2023, rule: "월세액의 15~17%, 연 750만 원 한도 · 무주택 세대주", maxGross: 7000 * M },
      { from: 2024, rule: "월세액의 15~17%, 연 1,000만 원 한도 · 무주택 세대주", maxGross: 8000 * M },
    ],
    docs: "임대차계약서 · 월세 이체 내역",
    note: "전세면 해당 없어요.",
  },
  // 결혼·가족
  {
    id: "marriage",
    group: "결혼·가족",
    title: "결혼세액공제",
    kind: "세액공제",
    from: 2024,
    to: 2026,
    variants: [{ rule: "혼인신고한 해에 1인 50만 원 (부부 각각, 생애 1회) · 2024.1.1 ~ 2026.12.31 신고분" }],
    docs: "혼인관계증명서 (간소화에 없음 → 회사에 직접 제출)",
    note: "기준은 결혼식이 아니라 혼인신고일이에요. 2027년 이후 신고분은 현재 법으로는 대상이 아니라, 연장 여부를 그때 세법개정에서 확인해야 해요.",
  },
  {
    id: "spouse",
    group: "결혼·가족",
    title: "배우자 기본공제",
    kind: "소득공제",
    variants: [{ rule: "1인 150만 원 · 법률상 배우자(혼인신고 기준)의 연 소득금액 100만 원 이하 (근로소득만 있으면 총급여 500만 원 이하)" }],
    note: "맞벌이라면 보통 해당 없어요.",
  },
  {
    id: "dependents",
    group: "결혼·가족",
    title: "부모님 부양가족공제",
    kind: "소득공제",
    variants: [{ rule: "1인 150만 원 (+70세 이상 경로우대 100만) · 만 60세 이상, 연 소득금액 100만 원 이하 · 형제 중 한 명만" }],
    note: "따로 살아도 실제로 부양하면 가능해요.",
  },
  {
    id: "children",
    group: "결혼·가족",
    title: "자녀세액공제",
    kind: "세액공제",
    variants: [
      { to: 2024, rule: "기본공제 대상 자녀 수에 따라 정액 공제" },
      { from: 2025, rule: "첫째 25만 · 둘째 30만 · 셋째부터 1명당 40만 원 (출산·입양한 해는 별도 추가)" },
    ],
    note: "자녀가 생기면 해당돼요.",
  },
  // 카드·소비
  {
    id: "card",
    group: "카드·소비",
    title: "신용카드 등 사용액",
    kind: "소득공제",
    variants: [{ rule: "총급여 25%를 넘게 쓴 금액부터 신용 15% · 체크·현금영수증 30%" }],
    tab: "card",
  },
  {
    id: "transit",
    group: "카드·소비",
    title: "대중교통 · 전통시장",
    kind: "소득공제",
    variants: [
      { to: 2022, rule: "40% (2022년 하반기 대중교통 80%) · 항목별 추가 한도" },
      { from: 2023, to: 2023, rule: "대중교통 80% · 전통시장 40~50% · 추가 한도 합산" },
      { from: 2024, rule: "40% · 기본한도와 별도로 추가 한도 (총급여 7천만 원 이하 300만 · 초과 200만, 문화비 포함)" },
    ],
    detect: "transit",
    tab: "card",
  },
  {
    id: "culture",
    group: "카드·소비",
    title: "도서·공연·박물관·미술관·영화",
    kind: "소득공제",
    variants: [{ rule: "30% (2023년 4~12월은 40%) · 추가 한도에 포함", maxGross: 7000 * M }],
  },
  {
    id: "gym",
    group: "카드·소비",
    title: "수영장·체력단련장",
    kind: "소득공제",
    from: 2025,
    variants: [{ rule: "시설 이용료 30% · 2025.7.1 이후 결제분, 문체부 등록 시설 (PT 등 강습비 제외)", maxGross: 7000 * M }],
    detect: "gym",
  },
  // 노후·보험
  {
    id: "pension",
    group: "노후·보험",
    title: "연금저축 · IRP",
    kind: "세액공제",
    variants: [
      { to: 2022, rule: "연금저축 400만(50세 이상 600만) · IRP 합산 700만 원 · 총급여 5,500만 원 이하 16.5%, 초과 13.2%" },
      { from: 2023, rule: "연금저축 600만 · IRP 합산 900만 원 · 총급여 5,500만 원 이하 16.5%, 초과 13.2% (지방세 포함)" },
    ],
    docs: "연금납입증명서 (간소화)",
    note: "그 해 12월 31일까지 납입한 금액만 들어가요.",
    detect: "pension",
  },
  {
    id: "insurance",
    group: "노후·보험",
    title: "보장성 보험료",
    kind: "세액공제",
    variants: [{ rule: "연 100만 원 한도 12% · 본인·기본공제 대상 가족 명의 (실손·자동차·생명 등)" }],
    detect: "insurance",
  },
  {
    id: "isa",
    group: "노후·보험",
    title: "ISA 만기 → 연금계좌 이전",
    kind: "세액공제",
    variants: [{ rule: "이전 금액의 10% 추가 세액공제 대상 (300만 원 한도, 만기 60일 이내 이전)" }],
    note: "ISA 만기가 있는 해에만 해당돼요.",
  },
  // 의료·교육·기부
  {
    id: "medical",
    group: "의료·교육·기부",
    title: "의료비",
    kind: "세액공제",
    variants: [{ rule: "총급여 3%를 넘은 금액의 15% · 본인·65세 이상은 한도 없음, 그 외 700만 원 · 안경 1인 50만 원 · 실손 보험금 받은 금액은 빼기" }],
    docs: "간소화 자료 · 안경 영수증",
    note: "맞벌이면 총급여가 낮은 쪽으로 모으는 게 3% 문턱 넘기 쉬워요.",
    detect: "medical",
  },
  {
    id: "education",
    group: "의료·교육·기부",
    title: "교육비",
    kind: "세액공제",
    variants: [{ rule: "15% · 본인(대학원·직업훈련 포함)은 한도 없음 · 회사 지원분은 제외" }],
    detect: "education",
  },
  {
    id: "donation",
    group: "의료·교육·기부",
    title: "기부금 · 고향사랑기부금",
    kind: "세액공제",
    variants: [
      { to: 2022, rule: "기부금 15% (1천만 원 초과분 30%)" },
      { from: 2023, rule: "기부금 15% (1천만 원 초과분 30%) · 고향사랑기부금 10만 원까지 전액 세액공제" },
    ],
    docs: "기부금 영수증 (간소화에 없으면 단체에서 발급)",
    detect: "donation",
  },
  // 서류·마무리
  {
    id: "consent",
    group: "서류·마무리",
    title: "가족 간소화 자료 제공 동의",
    kind: "서류",
    variants: [{ rule: "부양가족·배우자 공제를 받으려면 그 가족이 홈택스에서 자료 제공 동의" }],
  },
  {
    id: "companyForm",
    group: "서류·마무리",
    title: "회사 제출",
    kind: "서류",
    variants: [{ rule: "간소화 자료 + 소득·세액공제 신고서 + 간소화에 없는 서류 (혼인관계증명서·무주택확인서 등)" }],
  },
  {
    id: "correction",
    group: "서류·마무리",
    title: "놓친 공제 경정청구",
    kind: "서류",
    variants: [{ rule: "법정 신고기한부터 5년 안에 홈택스에서 경정청구로 돌려받을 수 있어요" }],
  },
];
