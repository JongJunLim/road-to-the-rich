---
name: rttr-deploy
description: rttr 소스 코드를 GCP Cloud Run에 배포(rttr-web, rttr-publish Job, rttr-demo)하거나 롤백. 사용자가 "배포해줘", "Job 재배포", "데모 배포", "롤백"처럼 직접 요청할 때만 사용.
---

# Cloud Run 배포

모든 명령은 저장소 루트에서 `python .claude/scripts/rttr_ops.py <명령>` 으로 실행한다.

## 무엇을 배포하나
| 바뀐 곳 | 할 일 |
|---|---|
| `web/` | `deploy web` → `deploy demo` |
| `pipeline/` 의 SQL·publish·export | `deploy job` → `publish` |
| 스냅샷 모양(`schema.ts` + `export_snapshot.py`) | `backup` → `deploy web` → `deploy job` → `publish` → `deploy demo` |

## 순서
1. 마지막 태그 이후 변경과 커밋 안 된 파일을 보고 대상을 정해 한 줄로 알린다.
2. 웹을 배포하면 `web` 폴더에서 `npm run demo:data` 를 먼저 실행한다.
3. `test` (테스트 + 빌드). 실패하면 배포하지 않는다.
4. 위 표 순서대로 배포한다. `deploy web`·`deploy job` 은 몇 분 걸리므로 백그라운드로 실행한다.
   웹·Job·데모는 순서가 있으니 동시에 돌리지 않는다.
5. 새 리비전 이름과 HTTP 상태를 확인한다. 로그인 뒤 화면은 사용자가 확인하도록 부탁한다.
6. 버전 배포면 `rttr-git` 스킬로 커밋·태그를 이어간다.

## 롤백 (사용자 요청 시)
리비전 목록에서 직전 정상 리비전을 확인한 뒤 트래픽을 돌린다.
- `gcloud run revisions list --service rttr-web --region asia-northeast3`
- `gcloud run services update-traffic rttr-web --region asia-northeast3 --to-revisions <리비전>=100`
- 롤백하면 이후 새 배포가 트래픽을 받지 않는다. 고친 뒤 배포하고 `--to-latest` 로 되돌린다.

## 규칙
- `web/deploy/private.env.yaml` 은 배포 명령에 경로로만 넘기고 열어 보지 않는다.
- `rttr-demo` 서비스 계정에 권한을 주지 않는다.
- ETL Job(`banksalad-etl-job`)은 이 저장소에서 배포하지 않는다.
