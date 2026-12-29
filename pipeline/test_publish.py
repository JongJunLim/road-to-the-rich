"""실행: python pipeline/test_publish.py — 같은 달 중복 반영 방지 (BigQuery 접속 없음)"""
import publish


class FakeBQ:
    def __init__(self, duplicates):
        self.duplicates, self.sql = duplicates, []

    def query(self, sql):
        self.sql.append(sql)
        self.rows = self.duplicates if "HAVING" in sql else [{"tbl": "ledger_detail", "owner": "bbang", "n": 3}]
        return self

    def result(self):
        return self.rows


ok = FakeBQ([])
assert publish.promote(ok, dry_run=False) == 3
assert any("BEGIN TRANSACTION" in q for q in ok.sql), "중복이 없으면 반영"

for dry_run in (True, False):
    dup = FakeBQ([{"owner": "bbang", "ym": "2026-11"}])
    try:
        publish.promote(dup, dry_run)
    except RuntimeError as exc:
        assert "bbang 2026-11" in str(exc)
    else:
        raise AssertionError("같은 달이 이미 있는데 멈추지 않음")
    assert not any("INSERT" in q for q in dup.sql), "멈출 때는 아무것도 쓰지 않음"
print("ok publish 중복 반영 방지")
