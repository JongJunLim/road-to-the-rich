-- Road To The Rich 자산 구성 : 월 × owner × 자산 분류 금액 (v2.5)
--
-- - 기준은 asset_monthly.sql 과 같음: owner 별로 그 달 '마지막 스냅샷' (월은 한국 시간)
--   → asset_class 가 '부채' 가 아닌 행의 월 × owner 합계 = asset 섹션 금액 (원 단위 일치)
-- - 자산 분류는 BigQuery 매핑 테이블 banksalad_prd.asset_class_map (pipeline/sql/setup/asset_class_map.sql)
--   카테고리가 같고 상품명 정규식이 맞는 규칙 중 priority 가 가장 작은 것 하나. 없으면 'Unmapped'
-- - 부채(asset_liability_type = 'liability')는 매핑과 무관하게 asset_class = '부채', 금액은 양수
-- - 금액이 0 인 분류는 내보내지 않음
WITH latest_snapshot AS (
  SELECT
    owner,
    FORMAT_DATE('%Y-%m', DATE(snapshot_datetime, 'Asia/Seoul')) AS ym,
    MAX(snapshot_datetime) AS snapshot_datetime
  FROM `{project}.{dataset}.{prefix}finance_status`
  WHERE owner IS NOT NULL
  GROUP BY 1, 2
),
rows_ AS (
  SELECT
    ROW_NUMBER() OVER () AS rid,
    l.ym, l.owner, f.asset_liability_type, f.category, IFNULL(f.product_name, '') AS product_name, f.amount
  FROM `{project}.{dataset}.{prefix}finance_status` f
  JOIN latest_snapshot l USING (owner, snapshot_datetime)
),
-- 행마다 맞는 규칙을 JOIN 한 뒤 priority 가 가장 작은 하나만 남김
-- (BigQuery 는 다른 테이블을 읽는 상관 서브쿼리를 지원하지 않아 JOIN + QUALIFY 로 작성)
classified AS (
  SELECT
    r.ym,
    r.owner,
    r.amount,
    CASE
      WHEN r.asset_liability_type = 'liability' THEN '부채'
      ELSE IFNULL(m.asset_class, 'Unmapped')
    END AS asset_class
  FROM rows_ r
  LEFT JOIN `{project}.banksalad_prd.asset_class_map` m
    ON m.category = r.category
   AND (m.product_pattern IS NULL OR REGEXP_CONTAINS(r.product_name, m.product_pattern))
  QUALIFY ROW_NUMBER() OVER (PARTITION BY r.rid ORDER BY m.priority) = 1
)
SELECT ym, owner, asset_class, SUM(amount) AS amount
FROM classified
GROUP BY ym, owner, asset_class
HAVING amount != 0
ORDER BY ym, owner, asset_class
