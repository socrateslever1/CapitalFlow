"""Adapt only the disposable CI checkout to the pinned Supabase CLI.

Do not alter migration SQL, authentication, RLS, or the tracked configuration.
Run only on a GitHub-hosted runner. Unexpected configuration fails closed.
"""
from pathlib import Path
import os
import re
import tomllib

if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
    raise SystemExit("Only a disposable GitHub-hosted runner may adapt this config.")

path = Path("supabase/config.toml")
source = path.read_text(encoding="utf-8")
original = tomllib.loads(source)
assert original["project_id"] == "CapitalFlow1"
assert original["db"]["major_version"] == 17
assert original["db"]["port"] == 54322 and original["api"]["port"] == 54321
assert original["db"]["migrations"]["enabled"] is True
assert original["db"].get("orioledb_version", "") == "", "Unexpected active OrioleDB configuration."

# The pinned CLI rejects these newer optional fields (see run 47238022700).
# pgdelta concerns schema diff tooling, not migration replay. SMTP is local-only.
result, n = re.subn(r"(?m)^orioledb_version[ \t]*=[^\n]*\n", "", source)
assert n == 1, "Unexpected OrioleDB setting."
result, n = re.subn(r"(?ms)^\[experimental\.pgdelta\][ \t]*\n.*?(?=^\[|\Z)", "", result)
assert n == 1, "Unexpected pgdelta section."
result, n = re.subn(r"(?m)^\[local_smtp\][ \t]*$", "[inbucket]", result)
assert n == 1, "Unexpected local mail configuration."

# No seed.sql exists on the audited base. Do not invent seed data.
if not Path("supabase/seed.sql").exists():
    result, n = re.subn(r"(?m)(^\[db\.seed\][ \t]*\n(?:[^\n]*\n)*?^enabled[ \t]*=[ \t]*)true\b", r"\g<1>false", result, count=1)
    assert n == 1, "Could not disable the absent default seed file."

adapted = tomllib.loads(result)
expected = original.copy()
# Verify all remaining runtime settings are identical to the source.
expected["db"] = dict(original["db"])
expected["db"].pop("orioledb_version")
expected["db"]["seed"] = dict(original["db"]["seed"])
if not Path("supabase/seed.sql").exists():
    expected["db"]["seed"]["enabled"] = False
expected["experimental"] = dict(original["experimental"])
expected["experimental"].pop("pgdelta")
expected["inbucket"] = expected.pop("local_smtp")
assert adapted == expected, "Unintended local configuration difference."
path.write_text(result, encoding="utf-8")
print("Local CI config adapted; migration replay and security settings preserved.")
