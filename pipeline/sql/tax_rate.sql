-- Year End Tax Settlement 연말정산 가이드 (v2.6) — 귀속연도별 종합소득세 과세표준 구간·세율·누진공제
--
-- 원천: banksalad_prd.prd_comprehensive_income_tax_rate_table (PRD 에만 있는 기준표 → DEV 실행에서도 PRD 표를 읽음)
-- 새 연도 세율은 이 표에 행을 추가하면 다음 rttr-publish 실행 때 화면에 반영됨
-- 구간의 시작 금액은 웹에서 누진공제로 계산 (앞 구간과 이어지는 값: (누진공제 차이) ÷ (세율 차이))
-- 같은 연도·세율이 여러 번 적재돼 있으면 가장 최근(extracted_at) 행만 사용
SELECT
  CAST(fiscal_year AS INT64) AS year,
  tax_base AS label,                                   -- '1,400만원 초과 ~ 5,000만원 이하' 같은 표시용 문구
  CAST(tariff AS FLOAT64) AS rate,                      -- 세율 (%) — 6, 15, 24 …
  CAST(progressive_deduction AS FLOAT64) AS deduction   -- 누진공제 (원)
FROM `{project}.banksalad_prd.prd_comprehensive_income_tax_rate_table`
WHERE fiscal_year IS NOT NULL AND tariff IS NOT NULL
QUALIFY ROW_NUMBER() OVER (PARTITION BY fiscal_year, tariff ORDER BY extracted_at DESC) = 1
ORDER BY year, rate
