-- Asset (자산) : 월 × owner 별 마지막 스냅샷 기준 자산 합계
-- KPI 정의서: asset_liability_type = 'asset' 의 월 합계
-- 두 사람의 내보내기 시점이 다를 수 있으므로 "마지막 스냅샷"은 owner 별로 따로 고른다
-- [시간대] finance_status.snapshot_datetime 은 ETL 이 '한국 시각(시간대 정보 없음)'을 TIMESTAMP 컬럼에 넣어
--   BigQuery 가 UTC 로 저장함. 여기서 'Asia/Seoul' 로 다시 바꾸면 9시간이 더해져, 말일 15시 이후 업로드분이
--   다음 달로 넘어감 (투자·가계부는 DATETIME 이라 영향 없음 → 달이 어긋남). 그래서 저장된 값 그대로 월을 뽑음 (v2.5.1)
WITH latest_snapshot AS (
  SELECT
    owner,
    FORMAT_TIMESTAMP('%Y-%m', snapshot_datetime) AS ym,  -- 값이 이미 한국 시각이라 시간대 변환 없이 (위 설명)
    MAX(snapshot_datetime) AS snapshot_datetime
  FROM `{project}.{dataset}.{prefix}finance_status`
  WHERE owner IS NOT NULL
  GROUP BY 1, 2
)
SELECT
  l.ym,
  l.owner,
  SUM(f.amount) AS asset
FROM `{project}.{dataset}.{prefix}finance_status` f
JOIN latest_snapshot l USING (owner, snapshot_datetime)
WHERE f.asset_liability_type = 'asset'
GROUP BY 1, 2
ORDER BY 1, 2
