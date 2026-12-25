# CLAUDE.md — Road To The Rich (rttr)

부부 가계부·자산 웹앱. 이 파일은 공개 저장소에 올라가므로 **실제 금액·계정·회사·프로젝트 ID를 적지 않는다** (`<PROJECT_ID>` 처럼 표기).
설명·주석·UI 문구는 한국어. 대화에서 확인되지 않은 내용은 "확인 필요"로 표시했다.

## 1. 목적과 핵심 기능
- 목적: 뱅크샐러드 내보내기 데이터로 부부(owner `bbang` / `bbyak`)의 자산·가계부·투자·연말정산을 한 곳에서 본다. Tableau 대시보드를 대체한 웹앱.
- 운영 루틴: 매월 1~2일 뱅크샐러드 ZIP 업로드 → 데이터 Job 실행 → 웹에서 전달 소비·자산 점검. 급여명세서는 매월 급여일에 BigQuery 적재(payslip 스킬).
- 화면 (탭 6개)

| 경로 | 화면 | 주요 내용 |
|---|---|---|
| `/` | Road To The Rich | 이번 달 요약 3문장, 순자산 KPI, 자산 구성 도넛, 순자산 변동 폭포, 자산·투자·가계부 추이 (v2.5) |
| `/year-end` | Year End Tax Settlement | 급여·실수령·세금·카드 KPI, Tax 영역, 연말정산 가이드 ON/OFF 5탭 (v2.6), 연봉·인센티브 히스토리 (v2.7) |
| `/investment` | Investment | 종목별 원금·평가금·수익률, 변동 분해, 트리맵, 표 |
| `/expense` | Expense Analysis | 지출 Drill down, 증감 분해, 히트맵, Top 표, 일별 달력 (v2.4) |
| `/plan` | Monthly Plan | 월 고정 수지 계획표 — 웹에서 직접 편집, GCS `plan.json` 읽기/쓰기 (편집자만) |
| `/guide` | Data Guide | 데이터 상태, 결제수단 매핑(Unmapped 경고), 품질 체크 |

- 두 버전: 운영 `rttr-web`(Google 로그인 필수, 실데이터) / 공개 데모 `rttr-demo`(로그인 없음, 합성 데이터).

## 2. 기술 스택과 폴더 구조
- web: Next.js 16 App Router, React 19, TypeScript, Tailwind v4, ECharts 6, Firebase Auth(Google), Cloud Run(standalone). 테스트는 `tsx` 로 `lib/*.test.ts` 실행.
- pipeline: Python 3.11(Job 이미지), google-cloud-bigquery / storage, Cloud Run Job.
- 저장: BigQuery(DEV `banksalad.*`, PRD `banksalad_prd.prd_*`), GCS(스냅샷 JSON, 계획표).

```
pipeline/
  sql/*.sql                 스냅샷 섹션별 집계 (플레이스홀더 {project} {dataset} {prefix})
  sql/setup/*.sql           기준표 스키마 + 예시(가짜 값): payment_method_map, asset_class_map, compensation_history
  export_snapshot.py        SECTIONS 실행 → 검증(validate_rows) → JSON → 파일/GCS
  publish.py                월간 Job 본체: DEV→PRD 트랜잭션 반영 + export_snapshot
  generate_demo.py          합성 데모 스냅샷 (seed 42, 실행한 달 기준 24개월)
web/
  app/                      화면(page.tsx, guardedPage 관문) · api/session · api/plan
  lib/                      계산(화면별 .ts + .test.ts), schema.ts(데이터 계약), data.ts(스냅샷 읽기·10분 캐시), auth.ts, guard.tsx
  lib/taxRules.ts           연말정산 세법 규칙 — 사람이 직접 고치는 파일 (RULES_CHECKED_AT)
  components/               화면 조각, charts/(ECharts), yearend/·expense/·summary/·invest/·guide/·plan/
  scripts/                  dev-real · fetch-real-data · demo-data
  data/                     demo-snapshot.json · demo-plan.json (합성, 공개 가능)
  deploy/private.env.yaml   운영 환경변수 (Git 제외)
```
- `web/AGENTS.md`, `web/CLAUDE.md` 는 Next.js 도구가 자동 생성한 파일 (이 파일과 별개).

## 3. 데이터 흐름과 스키마
```
뱅크샐러드 ZIP(암호) → GCS raw/ (bbyak: raw_bbyak/) → ETL(main.py) → BQ DEV banksalad.*
  → rttr-publish Job: publish.py (DEV→PRD, etl_run_log 기록된 파일만, 이미 PRD에 있으면 건너뜀)
  → export_snapshot.py → GCS snapshot/latest.json → rttr-web (10분 캐시)
```
- ETL 은 Cloud Run Job `banksalad-etl-job` (수동 실행, 트리거·스케줄 없음). 대상 월 = ZIP 업로드 시각(KST)의 전월. 소스 `main.py` 의 위치: **확인 필요** (이 저장소 밖).
- 월간 갱신·배포·Git 작업은 `.claude/skills/` 의 `rttr-monthly` · `rttr-deploy` · `rttr-git` 절차를 따른다 (공용 스크립트 `.claude/scripts/rttr_ops.py`).
- PRD 원천 테이블: `prd_finance_status`, `prd_investment_status`, `prd_ledger_detail`, `prd_etl_run_log`(ETL), `prd_pay_slip`(payslip 스킬), `prd_tax_withholding_summary`, `prd_comprehensive_income_tax_rate_table`, 기준표 `payment_method_map` · `asset_class_map` · `prd_compensation_history`(사람이 직접 입력).
- `prd_ledger_detail`: txn_date DATE, txn_time STRING, txn_type(수입/지출/이체), category_main, category_sub, description, amount INT64(지출 음수), unit, payment_method, memo, snapshot_datetime DATETIME, message_id, owner.
- 스냅샷 계약 `version: 3` — `web/lib/schema.ts` ↔ `pipeline/export_snapshot.py` 는 **항상 한 쌍으로** 고친다.
  - 필수: owners, asset, investment, ledger
  - 선택(없어도 화면 동작): year_end_monthly, year_end_annual, investment_product, expense_item, payment_method, payment_method_expense, ledger_daily, expense_daily(v2.4), asset_class(v2.5), tax_rate(v2.6), compensation(v2.7)
- 데이터 모드(`DATA_MODE`): demo = `web/data/demo-snapshot.json` / private = 로컬 `web/.private/snapshot.json` 또는 GCS. 운영 환경 + 로그인 꺼짐이면 실데이터를 서버가 거부.

## 4. 배포 (Windows 명령 프롬프트 기준)
```bat
set PROJECT=<PROJECT_ID>
set REGION=asia-northeast3
set BUCKET=%PROJECT%-rttr-snapshot
:: 웹 (web 폴더)
gcloud run deploy rttr-web --source . --region %REGION% --service-account rttr-web@%PROJECT%.iam.gserviceaccount.com --env-vars-file deploy/private.env.yaml --allow-unauthenticated --memory 512Mi --max-instances 2
:: 데이터 Job (pipeline 폴더) — SQL·publish·export 수정 시 재배포, 데이터만 바뀌면 execute 만
gcloud run jobs deploy rttr-publish --source . --region %REGION% --service-account rttr-publish@%PROJECT%.iam.gserviceaccount.com --set-env-vars SNAPSHOT_GCS_URI=gs://%BUCKET%/snapshot/latest.json,BQ_PROJECT=%PROJECT% --max-retries 0 --task-timeout 600
gcloud run jobs execute rttr-publish --region %REGION% --wait
:: 데모 — 운영 배포 직후 같은 이미지 재사용 (먼저 web 에서 npm run demo:data)
for /f "delims=" %i in ('gcloud run services describe rttr-web --region %REGION% "--format=value(spec.template.spec.containers[0].image)"') do set IMAGE=%i
gcloud run deploy rttr-demo --image %IMAGE% --region %REGION% --service-account rttr-demo@%PROJECT%.iam.gserviceaccount.com --set-env-vars DATA_MODE=demo,AUTH_ENABLED=false --allow-unauthenticated --min-instances 0 --max-instances 1 --memory 512Mi
```
- 스냅샷 모양이 바뀌는 변경: ① `latest.json` 백업 → ② 웹 먼저 배포(새 섹션은 선택 항목이라 안전) → ③ Job 재배포·실행 → ④ 데모.
- 버전 배포 시 순서: `npm run demo:data` → `npm test` → `npm run build` → rttr-web → (Job) → rttr-demo → 커밋 → 태그 `vX.Y`.
- `gcloud ... --source .` 는 Git 커밋이 아니라 **실행한 폴더의 파일**을 올린다. 새 터미널에서는 `set` 변수를 다시 설정.
- 로컬: `npm run dev`(데모, :3000) / `npm run data:real` → `npm run dev:real`(실데이터+로그인, :3001). 회사망 SSL 검사 이슈 있음.
- 서버 스냅샷 캐시 10분 — Job 직후 바로 안 보이면 기다린다. 로컬은 `data:real` 다시 실행.

## 5. 결정사항과 코딩 규칙
- 계산은 `lib/` 순수 함수에, 컴포넌트는 그리기만. 규칙을 바꾸면 `lib/*.test.ts` 케이스도 추가하고 `package.json` test 스크립트에 연결.
- 금액은 원 단위 정수. **빈칸(null)은 0 이 아니다** — 차트에서 빼고 표에선 빈칸(연봉 목표치도 그리지 않음).
- 전월·전년 대비는 두 기간 모두 데이터가 있는 사람끼리만(like-for-like). 사용자 필터 '전체' = 사람별로 계산 후 합계.
- 증감 색: 좋은 방향 파랑 / 나쁜 방향 빨강. 다크모드 지원. 한 차트에 이중 축 대신 위아래 두 칸.
- BigQuery: 다른 테이블을 읽는 상관 서브쿼리 금지(Job 실패 경험) → `LEFT JOIN` + `QUALIFY ROW_NUMBER() OVER (...) = 1`. SQL 검증은 실제 테이블로.
- `prd_finance_status.snapshot_datetime` 은 TIMESTAMP 지만 값이 이미 한국 시각 → `FORMAT_TIMESTAMP('%Y-%m', ...)` 로 변환 없이 월 산출 (v2.5.1). 다른 원천은 DATETIME.
- 기준표(결제수단·자산 분류·연봉)는 BigQuery 에서 INSERT/UPDATE → Job 실행만. 코드에 실제 값을 넣지 않는다.
- 세법 규칙은 `web/lib/taxRules.ts` 한 곳 (YEAR_RULES, CHECKLIST from/to, DETECT). 세율표는 BigQuery 표. 세법 수치는 출처 확인 후 날짜와 함께 반영.
- 연봉 표: 연말 기준 = 그 해 마지막 줄, 연봉 반영일 1월 1일(이직한 해만 입사일), 인센티브는 귀속 연도 합계 + 구성은 note.
- 데모는 같은 코드·같은 스키마의 합성 데이터(남편/아내, 회사 A·B·C). 데모 생성기에 새 섹션을 추가할 때 기존 섹션 난수 순서를 바꾸지 않는다.
- 기존 파일을 Prettier 로 통째로 재포맷하지 않는다(대량 diff 발생 경험). 바꾼 부분만 수정.
- 수동 백필은 임시 테이블 → 확인 → `NOT EXISTS` INSERT, `message_id` 에 출처 표시(예: `manual_backfill:bbyak:2025-12~2026-07`)로 되돌릴 수 있게.
- 커밋 메시지는 `vX.Y: 한 줄 요약` 형식, 버전마다 태그. Notion 「rttr 웹 앱 개발」·「rttr 웹앱 파일별 역할」에 기록.

## 6. 알려진 이슈와 다음 작업
- ETL `main.py` 점검 결과 보류 항목(급하지 않음, 수정 전 사용자 확인):
  1. 중간 실패 후 재실행 시 중복 적재 가능
  2. owner 별 가장 최근 ZIP 1개만 처리
  3. 대상 월을 업로드 시각으로 결정(전월) — 월초 업로드 루틴 전제
  4. 금액 FLOAT·스키마 자동 감지
  5. 키워드 필터 오타 의심 ("총 투자 원총", "평가 금총")
  6. 워크북을 3번 열고 셀 단위 루프
- 다음 작업(우선순위 순):
  1. 2027-01 성과급 지급 후 `prd_compensation_history` 2026 행 인센티브 UPDATE → Job 실행
  2. 2027 세법 확정 후 `taxRules.ts` 2027 규칙 + 세율표 2027 행 (정부안: 대중교통 40% 폐지, 문화비 소득요건 폐지, 추가한도 축소, 결혼세액공제 종료)
  3. 배우자 동의 시 bbyak 연봉 히스토리 입력 (코드 변경 없음)
  4. 와이프 계정 `ALLOWED_EMAILS` 추가 여부: **확인 필요**
  5. 예전 비공개 저장소 삭제, Artifact Registry 정리 정책: **확인 필요**
  6. ETL 보류 항목 2–7

## 7. 건드리면 안 되는 것
- `web/deploy/private.env.yaml`, `web/.env.local`, `web/.private/` — 비밀값·실데이터. 읽거나 커밋하지 않는다. `web/.env.example` 에 실제 값 금지.
- 공개 저장소에 실데이터·실명 카드/계좌/회사·연봉·프로젝트 ID·버킷 이름을 넣지 않는다. 계좌번호·주민번호는 어디에도 쓰지 않는다.
- BigQuery PRD 테이블 쓰기(INSERT/UPDATE/DELETE/DROP)는 사용자가 명시적으로 요청할 때만. DEV→PRD 반영은 `publish.py` 경로로.
- ETL `main.py` 는 사용자 승인 없이 수정하지 않는다 (매월 운영 중).
- `rttr-demo` 서비스 계정은 권한 0개 유지(GCS·BigQuery 접근 불가가 데모 안전장치).
- GCS `plan.json` 은 사용자 편집 데이터 — 코드로 덮어쓰지 않는다 (낙관적 잠금 유지).
- 운영 배포(`gcloud run deploy`, Job execute)와 `git push`/태그는 사용자가 직접 실행하거나 요청할 때만.
- `finance_status` 월 산출에 `Asia/Seoul` 변환을 다시 넣지 않는다.
