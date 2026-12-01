-- Expense Analysis 달력 상세 : 거래일 × owner × 대분류 × 중분류 × 항목(description) 지출 순액
--
-- - 달력의 '대분류 필터'와 '날짜를 누르면 그날 지출 펼치기'에 사용
-- - 금액 규칙은 ledger_daily.sql 의 expense 와 동일 → 날짜 × owner 합계가 ledger_daily.expense 와 원 단위로 일치
--     · -SUM(amount) : 지출 양수, 환불 차감 (같은 날 환불이 더 크면 음수)
-- - 2025-02-01 부터 (그 전은 월 합계 1행만 있어 일별 의미 없음)
-- - 빈 값: 대분류·중분류 → '미분류', 항목 → '(내용 없음)'
SELECT
  FORMAT_DATE('%Y-%m-%d', txn_date)                       AS date,
  owner,
  COALESCE(NULLIF(TRIM(category_main), ''), '미분류')     AS main,
  COALESCE(NULLIF(TRIM(category_sub), ''), '미분류')      AS sub,
  COALESCE(NULLIF(TRIM(description), ''), '(내용 없음)')  AS item,
  SUM(-amount)                                            AS amount
FROM `{project}.{dataset}.{prefix}ledger_detail`
WHERE txn_date >= DATE '2025-02-01'
  AND owner IS NOT NULL
  AND txn_type = '지출'
  AND amount != 0
GROUP BY date, owner, main, sub, item
HAVING amount != 0
ORDER BY date, owner, main, sub, item
