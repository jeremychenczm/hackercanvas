"""Upload the static site to the server: index.html, assets/ and data/ only.

    python -I pipeline/deploy.py             # validate, pack, upload, switch the live version
    python -I pipeline/deploy.py --dry-run   # validate and pack, show what would be sent
    python -I pipeline/deploy.py --rollback  # switch back to the previous upload
    python -I pipeline/deploy.py --setup     # once (and after editing deploy/): upload deploy/compose.yml and
                                             # deploy/nginx.conf, then (re)start the site's container

Settings come from .deploy.env in the project root (git-ignored):

    DEPLOY_HOST=deploy@your-server       # ssh target; log in with a key, not a password
    DEPLOY_PATH=/srv/hackercanvas        # the web server serves $DEPLOY_PATH/current
    DEPLOY_SSH_KEY=~/.ssh/your_key       # optional: the key to log in with

Each upload goes to $DEPLOY_PATH/releases/<timestamp>. The `current` link then switches to it in
one step, so visitors never see a half-copied site, and the last 3 releases stay for --rollback.
Nothing runs on the server except tar and ln: no Python, no build, no extra memory.
Deploying is refused if validate_course.py --all fails. In the uploaded index.html, the ?v= on
app.js and style.css becomes a hash of those files, so browsers fetch new code after a change.
"""
import datetime as dt
import hashlib
import io
import re
import subprocess
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEEP = 3


def settings():
    f = ROOT / ".deploy.env"
    if not f.exists():
        sys.exit("No .deploy.env. Create it with DEPLOY_HOST=user@server and DEPLOY_PATH=/var/www/hackercanvas.")
    env = dict(l.split("=", 1) for l in f.read_text("utf-8").splitlines() if "=" in l and not l.lstrip().startswith("#"))
    host, path = env.get("DEPLOY_HOST", "").strip(), env.get("DEPLOY_PATH", "").strip().rstrip("/")
    if not re.fullmatch(r"[\w.-]+@[\w.-]+|[\w.-]+", host):
        sys.exit(f"DEPLOY_HOST looks wrong: {host!r}")
    if not re.fullmatch(r"/[\w./-]+", path) or ".." in path:
        sys.exit(f"DEPLOY_PATH must be an absolute path without spaces: {path!r}")
    key = env.get("DEPLOY_SSH_KEY", "").strip()
    return host, path, str(Path(key).expanduser()) if key else ""


def pack():
    assets = sorted(p for p in (ROOT / "assets").rglob("*") if p.is_file())
    version = hashlib.sha1(b"".join((ROOT / "assets" / n).read_bytes() for n in ("app.js", "style.css"))).hexdigest()[:10]
    index = (ROOT / "index.html").read_text("utf-8")
    index = re.sub(r"(assets/(?:app\.js|style\.css))\?v=[^\"']*", rf"\1?v={version}", index)
    files = assets + sorted(p for p in (ROOT / "data").rglob("*") if p.is_file())
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        info = tarfile.TarInfo("index.html")
        raw = index.encode("utf-8")
        info.size, info.mtime, info.mode = len(raw), int(dt.datetime.now().timestamp()), 0o644
        tar.addfile(info, io.BytesIO(raw))
        for p in files:
            tar.add(p, arcname=p.relative_to(ROOT).as_posix())
    return buf.getvalue(), len(files) + 1, version


def ssh(host, command, data=None, key=""):
    r = subprocess.run(["ssh", "-o", "BatchMode=yes", *(["-i", key] if key else []), host, command], input=data, capture_output=True)
    out = (r.stdout + r.stderr).decode("utf-8", "replace").strip()
    if r.returncode:
        sys.exit(f"ssh failed (exit {r.returncode}): {out}")
    return out


def main():
    dry = "--dry-run" in sys.argv
    host, path, key = ("user@server", "/srv/hackercanvas", "") if dry and not (ROOT / ".deploy.env").exists() else settings()
    if "--rollback" in sys.argv:
        print(ssh(host, f'set -e; cd "{path}/releases"; prev=$(ls -1t | sed -n 2p); '
                        f'[ -n "$prev" ] || {{ echo "no earlier release"; exit 1; }}; '
                        f'ln -sfn "{path}/releases/$prev" "{path}/current"; echo "live: $prev"', key=key))
        return
    if "--setup" in sys.argv:
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w:gz") as tar:
            for name in ("compose.yml", "nginx.conf"):
                tar.add(ROOT / "deploy" / name, arcname=name)
        print(ssh(host, f'set -e; mkdir -p "{path}/releases"; tar xzf - -C "{path}"; cd "{path}"; '
                        f'docker compose up -d --force-recreate 2>&1 | tail -3; docker compose ps --format "{{{{.Name}}}} {{{{.Status}}}}"',
                  buf.getvalue(), key=key))
        return
    v = subprocess.run([sys.executable, "-I", str(ROOT / "pipeline" / "validate_course.py"), "--all"], cwd=ROOT, capture_output=True, text=True)
    if v.returncode:
        bad = [l for l in v.stdout.splitlines() if l and not l.startswith("OK")]
        sys.exit("Validation failed, nothing uploaded:\n  " + "\n  ".join(bad[:20]))
    if any((ROOT / "data" / "study").glob("*.json")):
        v = subprocess.run([sys.executable, "-I", str(ROOT / "pipeline" / "validate_study.py"), "--all"], cwd=ROOT, capture_output=True, text=True)
        if v.returncode:
            sys.exit("Study guide validation failed, nothing uploaded:\n" + v.stdout[-2000:])
    archive, count, version = pack()
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    remote = (f'set -e; R="{path}/releases/{stamp}"; mkdir -p "$R"; tar xzf - -C "$R"; '
              f'ln -sfn "$R" "{path}/current"; cd "{path}/releases"; ls -1t | tail -n +{KEEP + 1} | xargs -r rm -rf; '
              f'echo "live: {stamp} ($(du -sh "$R" | cut -f1))"')
    print(f"{count} files, {len(archive) / 1e6:.1f} MB packed, assets version {version}, target {host}:{path}/current")
    if "--dry-run" in sys.argv:
        print("dry run: nothing sent")
        return
    print(ssh(host, remote, archive, key=key))


if __name__ == "__main__":
    main()
