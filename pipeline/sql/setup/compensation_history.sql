-- 연봉·인센티브 히스토리 기준표 (Year End 화면, v2.7) — 스키마 + 입력 예시
-- 실제 값(회사·연봉)은 BigQuery 에만 넣고, 이 공개 파일에는 적지 않습니다.
-- 실행: BigQuery 콘솔에서 your-project-id 를 실제 프로젝트로 바꿔 실행 → 이후 rttr-publish Job 실행만 하면 화면 반영
--
-- 규칙
--  · 한 줄 = 연도 × owner × 회사. 같은 해에 이직하면 2줄 (start_date 로 순서 · 화면은 '연말 기준' = 마지막 줄)
--  · start_date: 연봉 반영 1월 1일 (평가 후 소급 지급이라 1월로 봄), 입사·이직한 해는 실제 입사일
--  · 금액은 원 단위. 모르는/미정 값은 NULL (화면에서 빈칸, 차트에서 제외)
--  · 인센티브는 그 해 합계 한 칸, 2건 이상이면 note 에 구성 (예: '인센 250만 (7월) + 성과 420만 (1월)')
--  · 배우자: owner = 'bbyak' 행만 추가 (스키마 변경 없음)

CREATE TABLE IF NOT EXISTS `your-project-id.banksalad_prd.prd_compensation_history` (
  year             INT64     NOT NULL OPTIONS(description = '연도'),
  owner            STRING    NOT NULL OPTIONS(description = 'bbang / bbyak'),
  company          STRING             OPTIONS(description = '회사 (표시용 이름)'),
  start_date       DATE               OPTIONS(description = '이 조건이 시작된 날 — 연봉 반영 1월 1일, 입사·이직한 해는 입사일'),
  career_year      INT64              OPTIONS(description = '년차'),
  age              INT64              OPTIONS(description = '나이 (표에 적은 그대로)'),
  position         STRING             OPTIONS(description = '직급'),
  grade            STRING             OPTIONS(description = '평가 등급'),
  contract_salary  INT64              OPTIONS(description = '계약연봉 (원)'),
  net_monthly_pay  INT64              OPTIONS(description = '세후 월소득 (원)'),
  incentive_amount INT64              OPTIONS(description = '그 해 인센티브 합계 (원) — 2건 이상이면 note 에 구성'),
  note             STRING             OPTIONS(description = '메모 (인센티브 구성 등)'),
  updated_at       TIMESTAMP          OPTIONS(description = '입력·수정 시각')
)
OPTIONS(description = '연도별 연봉·인센티브 히스토리 (rttr Year End)');

-- 새 연도 추가 예시 (가짜 값)
-- INSERT INTO `your-project-id.banksalad_prd.prd_compensation_history`
--   (year, owner, company, start_date, career_year, age, position, grade, contract_salary, net_monthly_pay, incentive_amount, note, updated_at)
-- VALUES (2027, 'bbang', '회사 A', DATE '2027-01-01', 7, 32, '매니저', NULL, 55000000, 3800000, NULL, NULL, CURRENT_TIMESTAMP());

-- 미정이던 연도 채우기 / 성과급 반영 예시
-- UPDATE `your-project-id.banksalad_prd.prd_compensation_history`
-- SET incentive_amount = 2500000 + 4000000, note = '인센 250만 (7월) + 성과 400만 (다음 해 1월)', updated_at = CURRENT_TIMESTAMP()
-- WHERE owner = 'bbang' AND year = 2026;
