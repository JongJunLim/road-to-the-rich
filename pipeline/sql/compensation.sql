-- Year End 연봉·인센티브 히스토리 (v2.7) — 연도 × owner × 회사
--
-- 원천: banksalad_prd.prd_compensation_history (사람이 직접 입력하는 기준표 → PRD 에만 있음, DEV 실행에서도 PRD 표를 읽음)
-- 한 해에 이직하면 2줄 (start_date 로 순서), 빈칸(NULL)은 그대로 null 로 내보냄 → 화면에서 '미정/빈칸'
-- 배우자 데이터는 owner = 'bbyak' 행만 추가하면 됨 (이 SQL 수정 불필요)
SELECT
  year,
  owner,
  company,
  FORMAT_DATE('%Y-%m-%d', start_date) AS start_date,
  career_year,
  age,
  position,
  grade,
  CAST(contract_salary AS INT64) AS contract_salary,   -- 계약연봉 (원)
  CAST(net_monthly_pay AS INT64) AS net_monthly_pay,   -- 세후 월소득 (원)
  CAST(incentive_amount AS INT64) AS incentive_amount, -- 그 해 인센티브 합계 (원), 구성은 note
  note
FROM `{project}.banksalad_prd.prd_compensation_history`
ORDER BY owner, year, start_date
