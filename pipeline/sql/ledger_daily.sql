-- Expense Analysis 달력 : 거래일(txn_date) × owner 수입·지출 합계
--
-- - 금액 규칙은 ledger_monthly.sql 과 동일 → 월 × owner 합계가 화면 1 수입·지출과 원 단위로 일치
--     · income  : txn_type = '수입' 의 SUM(amount)
--     · expense : txn_type = '지출' 의 -SUM(amount) (환불 차감된 순액, 환불이 더 큰 날은 음수)
--     · 이체는 제외 (뱅크샐러드 달력과 같은 기준)
-- - 2021-08 ~ 2025-01 은 월 합계 1행만 적재되어 있어 일별 의미가 없으므로 2025-02-01 부터만 내보냄
SELECT
  FORMAT_DATE('%Y-%m-%d', txn_date)                                AS date,
  owner,
  SUM(IF(txn_type = '수입', amount, 0))                             AS income,
  SUM(IF(txn_type = '지출', -amount, 0))                            AS expense
FROM `{project}.{dataset}.{prefix}ledger_detail`
WHERE txn_date >= DATE '2025-02-01'
  AND owner IS NOT NULL
  AND txn_type IN ('수입', '지출')
  AND amount != 0
GROUP BY date, owner
HAVING income != 0 OR expense != 0
ORDER BY date, owner
