"""rttr 운영 보조 스크립트 (Claude Code 스킬에서 사용, 표준 라이브러리만 필요)

  status                         서비스·Job·최신 ZIP·적재 이력·스냅샷 상태 (읽기 전용)
  upload <bbang|bbyak> <zip>     뱅크샐러드 ZIP 업로드 (--check: 검사만)
  etl                            ETL Job 실행 (--check: 검사만, --partial: 한 사람만 새 파일일 때)
  publish                        rttr-publish 실행 (--dry-run: 반영될 행 수만)
  test                           npm test 의 테스트들을 동시에 실행 → next build
  deploy <web|job|demo>          Cloud Run 배포
  backup                         snapshot/latest.json 을 snapshot/backup/ 에 복사
  scan                           커밋·푸시 전 민감값 검사 (공개 저장소)

프로젝트 ID·버킷 이름은 실행할 때 gcloud 에서 읽는다. 이 파일에 적지 않는다.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import datetime as dt
import functools
import json
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REGION = "asia-northeast3"
ETL_JOB, PUBLISH_JOB = "banksalad-etl-job", "rttr-publish"
KST = dt.timezone(dt.timedelta(hours=9))
OWNERS = {"bbang": ("GCS_PREFIX", "banksalad_export_"), "bbyak": ("GCS_PREFIX_BBYAK", "banksalad_export_bbyak_")}


class Stop(Exception):
    """안전장치에 걸려 중단."""


def run(cmd: list[str], stdin: str | None = None, cwd: Path | None = None, live: bool = False) -> str:
    exe = shutil.which(cmd[0] + ".cmd") or shutil.which(cmd[0])
    if not exe:
        raise Stop(f"{cmd[0]} 명령을 찾을 수 없습니다.")
    kw = {"input": stdin} if stdin is not None else {"stdin": subprocess.DEVNULL}
    p = subprocess.run([exe, *cmd[1:]], cwd=cwd, encoding="utf-8", errors="replace",
                       stdout=None if live else subprocess.PIPE, stderr=None if live else subprocess.PIPE, **kw)
    if p.returncode:
        raise Stop(f"{' '.join(cmd[:4])} 실패 (exit {p.returncode})\n{(p.stdout or '')[-3000:]}{(p.stderr or '')[-3000:]}")
    return p.stdout or ""


def gjson(*args: str):
    return json.loads(run(["gcloud", *args, "--format=json"]) or "null")


@functools.lru_cache(maxsize=None)
def project() -> str:
    p = run(["gcloud", "config", "get-value", "project"]).strip()
    if not p or p == "(unset)":
        raise Stop("gcloud 기본 프로젝트가 없습니다: gcloud config set project <PROJECT_ID>")
    return p


def bq(sql: str) -> list[dict]:
    out = run(["bq", f"--location={REGION}", "query", "--nouse_legacy_sql", "--format=json", "--max_rows=1000"], stdin=sql)
    return json.loads(out.strip() or "[]")


# ---------- 월간 데이터 ----------
@functools.lru_cache(maxsize=None)
def raw_folders() -> dict[str, str]:
    """ETL Job 이 실제로 보는 폴더. 다른 환경변수 값은 출력하지 않는다."""
    spec = gjson("run", "jobs", "describe", ETL_JOB, "--region", REGION)
    env = {e["name"]: e.get("value", "") for e in spec["spec"]["template"]["spec"]["template"]["spec"]["containers"][0]["env"]}
    return {o: f"gs://{env['GCS_BUCKET']}/{env[key].strip('/')}/" for o, (key, _) in OWNERS.items()}


def target_month(t: dt.datetime) -> tuple[int, int]:
    """ETL 규칙: 업로드 시각(KST)의 전월."""
    last = t.astimezone(KST).replace(day=1) - dt.timedelta(days=1)
    return last.year, last.month


def latest_zips(folders: dict[str, str]) -> dict[str, dict | None]:
    def one(url: str) -> dict | None:
        rows = json.loads(run(["gcloud", "storage", "ls", "--json", url + "**"]) or "[]")
        zips = [r for r in rows if r["url"].lower().split("#")[0].endswith(".zip")]
        if not zips:
            return None
        r = max(zips, key=lambda r: r["metadata"]["timeCreated"])
        url = r["url"].split("#")[0]
        when = dt.datetime.fromisoformat(r["metadata"]["timeCreated"].replace("Z", "+00:00"))
        return {"name": url.rsplit("/", 1)[1], "id": "gcs://" + url[len("gs://"):], "when": when}
    with cf.ThreadPoolExecutor() as ex:
        return dict(zip(folders, ex.map(one, folders.values())))


def load_log() -> list[dict]:
    p = project()
    return bq(f"""
SELECT 'dev' AS env, owner, ledger_target_year AS y, ledger_target_month AS m, message_id, loading_ledger_detail_rows AS n
FROM `{p}.banksalad.etl_run_log`
UNION ALL
SELECT 'prd', owner, ledger_target_year, ledger_target_month, message_id, loading_ledger_detail_rows
FROM `{p}.banksalad_prd.prd_etl_run_log`
""")


def loaded_month(log: list[dict], owner: str, ym: tuple[int, int]) -> bool:
    return any(r["owner"] == owner and (int(r["y"]), int(r["m"])) == ym for r in log)


def cmd_upload(a) -> None:
    src = Path(a.zip)
    if not src.is_file() or src.read_bytes()[:2] != b"PK":
        raise Stop(f"ZIP 파일이 아닙니다: {src}")
    dates = re.findall(r"20\d{2}-\d{2}-\d{2}", src.name)
    if len(dates) != 2:
        raise Stop("파일 이름에서 기간(YYYY-MM-DD~YYYY-MM-DD)을 찾지 못했습니다. 뱅크샐러드 원래 이름을 쓰거나 기간을 넣어 이름을 바꾸세요.")
    if a.owner == "bbang" and "bbyak" in src.name.lower():
        raise Stop("파일 이름은 bbyak 인데 owner 가 bbang 입니다.")
    start, end = (dt.date.fromisoformat(d) for d in dates)
    y, m = ym = target_month(dt.datetime.now(KST))
    first = dt.date(y, m, 1)
    last = (first + dt.timedelta(days=32)).replace(day=1) - dt.timedelta(days=1)
    if start > first or end < last:
        raise Stop(f"지금 올리면 ETL 은 {y}-{m:02d} 를 적재하는데, 파일 기간 {start}~{end} 이 그 달을 다 포함하지 않습니다.")
    with cf.ThreadPoolExecutor() as ex:
        f1, f2 = ex.submit(raw_folders), ex.submit(load_log)
        folder, log = f1.result()[a.owner], f2.result()
    if loaded_month(log, a.owner, ym):
        raise Stop(f"{a.owner} 의 {y}-{m:02d} 는 이미 적재됐습니다. 지금 올리고 ETL 을 돌리면 중복됩니다. "
                   "다음 달 데이터라면 다음 달 1일 이후에 올리세요.")
    name = f"{OWNERS[a.owner][1]}{start}~{end}.zip"
    print(f"{a.owner}: {src.name} → {folder}{name}  (ETL 대상 월 {y}-{m:02d})")
    if a.check:
        print("검사 통과 (--check 라 올리지 않음)")
        return
    if any(r["url"].split("#")[0] == folder + name for r in json.loads(run(["gcloud", "storage", "ls", "--json", folder + "**"]) or "[]")):
        raise Stop("같은 이름의 파일이 이미 있습니다. 덮어쓰지 않습니다.")
    with tempfile.TemporaryDirectory() as tmp:
        copy = Path(tmp) / name
        shutil.copyfile(src, copy)
        run(["gcloud", "storage", "cp", "--no-clobber", str(copy), folder + name])
    print("✅ 업로드 완료")


def cmd_etl(a) -> None:
    with cf.ThreadPoolExecutor() as ex:
        f1, f2 = ex.submit(lambda: latest_zips(raw_folders())), ex.submit(load_log)
        zips, log = f1.result(), f2.result()
    done_ids = {r["message_id"] for r in log}
    now, fresh, old = target_month(dt.datetime.now(KST)), [], []
    for owner, z in zips.items():
        if z is None or z["id"] in done_ids:
            old.append(owner)
            print(f"{owner}: 새 ZIP 없음 (최신 {z['name'] if z else '-'} 은 적재 완료)")
            continue
        ym = target_month(z["when"])
        print(f"{owner}: {z['name']} → {ym[0]}-{ym[1]:02d}")
        if ym != now:
            raise Stop(f"{owner} 의 ZIP 이 이번 달에 올린 파일이 아닙니다. 대상 월을 사용자에게 확인하세요.")
        if loaded_month(log, owner, ym):
            raise Stop(f"{owner} 의 {ym[0]}-{ym[1]:02d} 는 다른 파일로 이미 적재됐습니다. 실행하면 중복됩니다.")
        fresh.append(z["id"])
    if not fresh:
        raise Stop("새로 적재할 ZIP 이 없습니다.")
    if any("'" in i or "\\" in i for i in fresh):
        raise Stop("파일 이름에 따옴표나 역슬래시가 있습니다.")
    ids, p = ", ".join(f"'{i}'" for i in fresh), project()
    left = bq(" UNION ALL ".join(f"SELECT '{t}' AS t, COUNT(*) AS n FROM `{p}.banksalad.{t}` WHERE message_id IN ({ids})"
                                 for t in ("finance_status", "investment_status", "ledger_detail")))
    if any(int(r["n"]) for r in left):
        raise Stop(f"지난 실행이 중간에 실패해 DEV 에 일부 행이 남아 있습니다: {left}\n다시 돌리면 중복됩니다. 정리 방법을 사용자와 먼저 정하세요.")
    if old and not a.partial:
        raise Stop(f"{', '.join(old)} 의 새 ZIP 이 없습니다. 둘 다 올리거나, 사용자 확인 후 --partial 을 붙이세요.")
    if a.check:
        print("검사 통과 (--check 라 실행하지 않음)")
        return
    execute(ETL_JOB)
    after = [r for r in load_log() if r["env"] == "dev" and r["message_id"] in fresh]
    for r in after:
        print(f"  DEV 적재: {r['owner']} {r['y']}-{int(r['m']):02d} 가계부 {r['n']}행")
    if len(after) != len(fresh):
        raise Stop(f"새 ZIP {len(fresh)}개 중 {len(after)}개만 etl_run_log 에 있습니다. publish 하지 말고 로그를 확인하세요.")
    print("✅ ETL 완료")


def execute(job: str, *extra: str) -> None:
    began = dt.datetime.now(dt.timezone.utc)
    print(f"▶ {job} 실행 중 (1분 안팎)", flush=True)
    error = None
    try:
        run(["gcloud", "run", "jobs", "execute", job, "--region", REGION, "--wait", *extra])
    except Stop as e:
        error = e
    logs = gjson("logging", "read", f"resource.type=cloud_run_job AND resource.labels.job_name={job}", "--freshness=20m", "--limit=300", "--order=asc")
    for r in logs or []:
        text = r.get("textPayload", "")
        when = dt.datetime.fromisoformat(r["timestamp"][:19] + "+00:00")
        if text.strip() and when >= began - dt.timedelta(seconds=5) and "Warning" not in text and "warnings.warn" not in text:
            print("  " + text)
    if error:
        raise error


def cmd_publish(a) -> None:
    execute(PUBLISH_JOB, *(["--update-env-vars", "PUBLISH_DRY_RUN=true"] if a.dry_run else []))
    if a.dry_run:
        print("✅ dry-run 완료 (바뀐 것 없음)")
        return
    snap = json.loads(run(["gcloud", "storage", "ls", "--json", f"gs://{project()}-rttr-snapshot/snapshot/latest.json"]))[0]["metadata"]
    when = dt.datetime.fromisoformat((snap.get("updated") or snap["timeCreated"]).replace("Z", "+00:00"))
    print(f"latest.json 갱신 시각 {when.astimezone(KST):%Y-%m-%d %H:%M} KST, {int(snap['size']):,} bytes")
    if dt.datetime.now(dt.timezone.utc) - when > dt.timedelta(minutes=15):
        raise Stop("latest.json 이 방금 갱신된 파일이 아닙니다. Job 로그를 확인하세요.")
    print("✅ 반영 완료. 웹은 캐시 때문에 최대 10분 뒤에 보입니다.")


def cmd_status(_) -> None:
    with cf.ThreadPoolExecutor() as ex:
        svc = ex.submit(gjson, "run", "services", "list", "--region", REGION)
        jobs = ex.submit(gjson, "run", "jobs", "list", "--region", REGION)
        zips = ex.submit(lambda: latest_zips(raw_folders()))
        log = ex.submit(load_log)
        snap = ex.submit(lambda: run(["gcloud", "storage", "ls", "-l", f"gs://{project()}-rttr-snapshot/snapshot/latest.json"]))
    print("[서비스]")
    for s in svc.result():
        ok = next((c["status"] for c in s["status"]["conditions"] if c["type"] == "Ready"), "?")
        print(f"  {s['metadata']['name']}: {s['status'].get('latestReadyRevisionName')} Ready={ok}")
    print("[Job 마지막 실행]")
    for j in jobs.result():
        e = j["status"].get("latestCreatedExecution", {})
        print(f"  {j['metadata']['name']}: {e.get('completionTimestamp', '-')} {e.get('completionStatus', '')}")
    print("[최신 ZIP → ETL 대상 월]")
    rows = log.result()
    for owner, z in zips.result().items():
        if z:
            ym = target_month(z["when"])
            print(f"  {owner}: {z['name']} → {ym[0]}-{ym[1]:02d}" + (" (적재됨)" if any(r["message_id"] == z["id"] for r in rows) else " (아직 적재 안 됨)"))
    print("[적재 완료된 마지막 월]")
    for env in ("dev", "prd"):
        for owner in OWNERS:
            months = [(int(r["y"]), int(r["m"])) for r in rows if r["env"] == env and r["owner"] == owner]
            print(f"  {env} {owner}: " + ("{}-{:02d}".format(*max(months)) if months else "-"))
    print("[스냅샷]\n  " + snap.result().splitlines()[0].strip())


# ---------- 배포 ----------
def cmd_test(_) -> None:
    web = ROOT / "web"
    files = re.findall(r"tsx (\S+)", json.loads((web / "package.json").read_text(encoding="utf-8"))["scripts"]["test"])
    if not files:
        raise Stop("package.json 의 test 스크립트에서 테스트 파일을 찾지 못했습니다.")

    def one(f: str) -> str | None:
        try:
            run(["npx", "--no-install", "tsx", f], cwd=web)
        except Stop as e:
            return f"{f}\n{e}"
    with cf.ThreadPoolExecutor(max_workers=4) as ex:
        failed = [r for r in ex.map(one, files) if r]
    try:
        run([sys.executable, str(ROOT / "pipeline" / "test_publish.py")])
    except Stop as e:
        failed.append(f"pipeline/test_publish.py\n{e}")
    total = len(files) + 1
    print(f"테스트 {total - len(failed)}/{total} 통과")
    if failed:
        raise Stop("\n".join(failed))
    print("▶ next build", flush=True)
    run(["npm", "run", "build"], cwd=web)
    print("✅ 빌드 성공")


def cmd_deploy(a) -> None:
    p = project()
    account = lambda name: f"{name}@{p}.iam.gserviceaccount.com"
    dirty = run(["git", "status", "--short"], cwd=ROOT).rstrip()
    print("배포는 커밋이 아니라 폴더의 파일을 올립니다. " + (f"커밋 안 된 파일:\n{dirty}" if dirty else "커밋 안 된 파일 없음"), flush=True)
    if a.target == "job":
        run(["gcloud", "run", "jobs", "deploy", PUBLISH_JOB, "--source", ".", "--region", REGION, "--quiet",
             "--service-account", account("rttr-publish"),
             "--set-env-vars", f"SNAPSHOT_GCS_URI=gs://{p}-rttr-snapshot/snapshot/latest.json,BQ_PROJECT={p}",
             "--max-retries", "0", "--task-timeout", "600"], cwd=ROOT / "pipeline", live=True)
        print("✅ Job 배포 완료 (데이터 갱신은 publish 를 따로 실행)")
        return
    if a.target == "web":
        if not (ROOT / "web/deploy/private.env.yaml").is_file():
            raise Stop("web/deploy/private.env.yaml 이 없습니다.")
        name = "rttr-web"
        opts = ["--source", ".", "--env-vars-file", "deploy/private.env.yaml", "--max-instances", "2"]
    else:
        name = "rttr-demo"
        image = gjson("run", "services", "describe", "rttr-web", "--region", REGION)["spec"]["template"]["spec"]["containers"][0]["image"]
        opts = ["--image", image, "--set-env-vars", "DATA_MODE=demo,AUTH_ENABLED=false", "--min-instances", "0", "--max-instances", "1"]
    run(["gcloud", "run", "deploy", name, *opts, "--region", REGION, "--service-account", account(name),
         "--allow-unauthenticated", "--memory", "512Mi", "--quiet"], cwd=ROOT / "web", live=True)
    s = gjson("run", "services", "describe", name, "--region", REGION)["status"]
    with urllib.request.urlopen(s["url"], timeout=60) as r:
        print(f"✅ {name} {s['latestReadyRevisionName']} HTTP {r.status} {s['url']}")


def cmd_backup(_) -> None:
    base = f"gs://{project()}-rttr-snapshot/snapshot"
    dest = f"{base}/backup/latest-{dt.datetime.now(KST):%Y%m%d-%H%M}.json"
    run(["gcloud", "storage", "cp", "--no-clobber", f"{base}/latest.json", dest])
    print(f"✅ 백업: {dest}")


# ---------- Git ----------
def cmd_scan(_) -> None:
    git = lambda *x: run(["git", "-c", "core.quotepath=false", *x], cwd=ROOT)
    with cf.ThreadPoolExecutor() as ex:
        proj, folders = ex.submit(project), ex.submit(raw_folders)
        account = ex.submit(run, ["gcloud", "config", "get-value", "account"])
    words = {"프로젝트 ID": re.escape(proj.result()),
             "gcloud 계정": re.escape(account.result().strip().split("@")[0]),
             "원천 버킷": re.escape(folders.result()["bbang"].split("/")[2]),
             "Cloud Run 주소": r"[a-z0-9-]+-[a-z0-9]{8,}-[a-z]{2}\.a\.run\.app",
             "비밀키": r"-----BEGIN [A-Z ]*PRIVATE KEY|AIza[0-9A-Za-z_-]{35}|gh[pousr]_[0-9A-Za-z]{36}",
             "주민번호 형태": r"\b\d{6}-[1-4]\d{6}\b"}
    bad_file = re.compile(r"(^|/)\.private/|(^|/)\.env(?!\.example$)|\.env\.yaml$|\.(zip|xlsx?|pem|key)$|(^|/)latest\.json$", re.I)
    found, current = [], ""
    # 원격에 없는 커밋 각각 + 작업 폴더 변경 (중간 커밋에만 있던 값도 잡는다)
    diffs = git("log", "-p", "--no-color", "--format=", "origin/main..HEAD") + git("diff", "--no-color", "HEAD")
    for line in diffs.splitlines():
        if line.startswith("+++ "):
            current = line[4:].removeprefix("b/")
            if bad_file.search(current):
                found.append(f"{current}: 올리면 안 되는 파일")
        elif line.startswith("+"):
            found += [f"{current}: {k}" for k, v in words.items() if re.search(v, line)]
    for f in git("ls-files", "--others", "--exclude-standard").splitlines():
        if bad_file.search(f):
            found.append(f"{f}: 올리면 안 되는 파일")
        text = (ROOT / f).read_text(encoding="utf-8", errors="ignore")
        found += [f"{f}: {k}" for k, v in words.items() if re.search(v, text)]
    # 바이너리는 diff 에 +++ 줄이 없으므로 이름을 따로 본다
    names = git("diff", "--name-only", "HEAD") + git("log", "--name-only", "--format=", "origin/main..HEAD")
    found += [f"{f}: 올리면 안 되는 파일" for f in names.splitlines() if bad_file.search(f)]
    if found:
        raise Stop("민감값 의심:\n  " + "\n  ".join(sorted(set(found))))
    print("✅ 패턴 검사 통과 (금액·회사·카드 이름은 패턴으로 못 잡으니 diff 를 직접 읽을 것)")


def main() -> int:
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("status", "test", "backup", "scan"):
        sub.add_parser(name)
    u = sub.add_parser("upload")
    u.add_argument("owner", choices=list(OWNERS))
    u.add_argument("zip")
    u.add_argument("--check", action="store_true")
    e = sub.add_parser("etl")
    e.add_argument("--check", action="store_true")
    e.add_argument("--partial", action="store_true")
    sub.add_parser("publish").add_argument("--dry-run", action="store_true")
    sub.add_parser("deploy").add_argument("target", choices=["web", "job", "demo"])
    a = ap.parse_args()
    try:
        globals()[f"cmd_{a.cmd}"](a)
    except Stop as e:
        print(f"❌ 중단: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
