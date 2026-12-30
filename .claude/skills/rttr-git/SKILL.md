---
name: rttr-git
description: rttr 저장소의 GitHub pull, 커밋, push, 버전 태그. "푸시해줘", "풀 받아줘", "커밋해줘", "태그 달아줘" 요청에 사용. 공개 저장소라 올리기 전에 민감값을 검사한다.
---

# GitHub pull / commit / push

`gh` 없이 `git` 만 쓴다. 기본 브랜치 `main` 에 직접 커밋하는 저장소다.

## 인증 (PC 에서 직접 · 원격 SSH 세션 공통)
- pull 은 HTTPS(공개 저장소라 로그인 불필요), push 는 SSH Deploy key 를 쓴다. 두 환경 모두 `git push origin main` 그대로다.
- 이 설정은 저장소가 아니라 PC 에 있다: `~/.ssh/config` 의 `github-rttr`, 키 `~/.ssh/id_ed25519_rttr`, `remote.origin.pushurl`.
- push 주소를 HTTPS 로 되돌리지 않는다. SSH 세션에서는 Windows 자격 증명 관리자를 열 수 없어 push 가 실패한다.
- 인증 오류가 나면 `ssh -T github-rttr` 와 `git remote get-url --push origin` 을 확인하고 사용자에게 알린다.
- 다른 컴퓨터에서 push 하려면 그 컴퓨터에서 키를 새로 만들고, 사용자가 GitHub Deploy keys 에 쓰기 권한으로 등록한다.
  비밀키는 복사하거나 열어 보거나 커밋하지 않는다.

## Pull
`git status` 확인 → `git pull --ff-only`. 갈라졌거나 로컬 변경과 겹치면 멈추고 사용자에게 묻는다.

## Commit · Push
1. `git fetch` 후 뒤처져 있으면 먼저 Pull.
2. `python .claude/scripts/rttr_ops.py scan` 실행. 걸리면 커밋하지 않는다.
3. `git diff` 를 직접 읽어 실제 금액·회사·카드/계좌 이름이 없는지 본다(스캔이 못 잡는다).
4. 관련 파일만 이름으로 `git add` 한다. `git add -A` 는 쓰지 않는다.
5. 메시지: 버전은 `vX.Y: 한 줄 요약`, 그 외는 `docs:`·`demo:` 처럼.
6. push 를 요청받았을 때만 `git push origin main`. 커밋만 요청받았으면 커밋까지만.
7. 버전이면 `git tag vX.Y` → `git push origin vX.Y`. 이미 있는 태그는 옮기지 않는다.

force push, 원격 이력 수정, `--no-verify` 는 하지 않는다.
이미 push 된 커밋에서 민감값을 찾으면 고쳐서 덮지 말고 사용자에게 바로 알린다.
