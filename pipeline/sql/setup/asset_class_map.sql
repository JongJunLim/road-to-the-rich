-- 자산 분류 매핑 테이블 (BigQuery 콘솔에서 한 번 실행) — v2.5
--
-- - Road To The Rich 화면의 '자산 구성 · 순자산 변동 분해 · 이번 달 요약'이 쓰는 분류 기준표
-- - 뱅크샐러드 카테고리(category) + 상품명 정규식(product_pattern)으로 분류. priority 가 작은 규칙부터 보고, 처음 맞는 규칙 하나만 적용
--   product_pattern 이 NULL 이면 그 카테고리 전체. 어떤 규칙에도 안 맞는 자산은 웹에서 'Unmapped' (Data Guide 경고)
-- - 아래 기본 규칙에는 개인 상품명이 없음 (일반 키워드만). 특정 상품만 따로 빼고 싶으면 그 이름이 들어간 규칙을
--   BigQuery 에서만 추가하고 이 파일(공개 저장소)에는 적지 않기
-- - 부채(asset_liability_type = 'liability')는 이 표와 무관하게 '부채' 로 따로 집계
--
-- 규칙 추가 예 (추가 후 rttr-publish 를 실행하면 웹에 반영):
--   INSERT INTO `<프로젝트>.banksalad_prd.asset_class_map` (priority, category, product_pattern, asset_class, note, updated_at)
--   VALUES (25, '투자성 자산', r'연금저축', '연금·보험', '증권사 연금저축계좌', CURRENT_DATE('Asia/Seoul'));
--
-- 분류 이름 바꾸기 예:
--   UPDATE `<프로젝트>.banksalad_prd.asset_class_map`
--   SET asset_class = '현금', updated_at = CURRENT_DATE('Asia/Seoul') WHERE priority = 20;
CREATE TABLE IF NOT EXISTS `<프로젝트>.banksalad_prd.asset_class_map` (
  priority        INT64  NOT NULL OPTIONS (description = '작을수록 먼저 적용 (10 단위로 비워 두면 사이에 끼워 넣기 쉬움)'),
  category        STRING NOT NULL OPTIONS (description = '뱅크샐러드 finance_status.category 값 (예: 투자성 자산)'),
  product_pattern STRING          OPTIONS (description = '상품명 정규식 (RE2). NULL = 그 카테고리 전체'),
  asset_class     STRING NOT NULL OPTIONS (description = '화면에 보일 자산 분류 이름'),
  note            STRING          OPTIONS (description = '메모'),
  updated_at      DATE            OPTIONS (description = '마지막 수정일')
)
OPTIONS (description = '자산 상품 → 자산 분류 매핑 (rttr Road To The Rich 자산 구성)');

-- 기본 규칙 (처음 한 번). 다시 실행해도 중복되지 않게 MERGE
MERGE `<프로젝트>.banksalad_prd.asset_class_map` t
USING (
  SELECT * FROM UNNEST([
    STRUCT(10 AS priority, 'total' AS category, CAST(NULL AS STRING) AS product_pattern, '분류 전' AS asset_class, '2026-01 이전: 합계 1행만 적재' AS note),
    (20, '현금 자산',       NULL, '전세보증금', '빵준·또용 전세보증금 (뱅크샐러드에 현금 자산으로 직접 입력)'),
    (30, '투자성 자산',     r'ISA|CMA|종합|기본계좌|RIA|위탁|예수금', 'ISA·예수금', '증권 계좌 안의 현금 (ISA 안 ETF 는 종목으로 들어와 주식·ETF)'),
    (40, '투자성 자산',     NULL, '주식·ETF', '나머지 투자성 = 종목 (새 종목은 자동으로 여기)'),
    (50, '자유입출금 자산', NULL, '입출금', NULL),
    (51, '전자금융 자산',   NULL, '입출금', '토스머니 등 선불·페이 잔액'),
    (60, '저축성 자산',     NULL, '청약·적금', NULL),
    (70, '연금 자산',       NULL, '연금·보험', NULL),
    (71, '보험 자산',       NULL, '연금·보험', '저축성 보험 해지환급금 등')
  ])
) s
ON t.priority = s.priority
WHEN NOT MATCHED THEN
  INSERT (priority, category, product_pattern, asset_class, note, updated_at)
  VALUES (s.priority, s.category, s.product_pattern, s.asset_class, s.note, CURRENT_DATE('Asia/Seoul'));
