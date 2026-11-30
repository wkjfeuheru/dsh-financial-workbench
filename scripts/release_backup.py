"""Back up a deployment with a short outage, or restore onto a new Compose project."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
from volume_snapshot import BASE_VOLUMES, BOUND_ARCHIVE, VOLUMES

ROOT = Path(__file__).resolve().parents[1]


def docker(*args, capture=False, input_data=None):
    result = subprocess.run(
        ["docker", *args], cwd=ROOT, check=True, encoding="utf8", input=input_data,
        stdout=subprocess.PIPE if capture else None
    )
    return (result.stdout or "").strip()


def bound_inventory(compose):
    result = docker(*compose, "exec", "-T", "postgres", "psql", "-XAtq", "-v", "ON_ERROR_STOP=1",
                    "-U", "finance", "-d", "finance", "-c",
                    "SELECT coalesce(json_agg(json_build_array(storage_uri, sha256)), '[]') "
                    "FROM files WHERE storage_uri IS NOT NULL", capture=True)
    items = []
    for name, sha in json.loads(result):
        path = PurePosixPath(name)
        if path.is_relative_to("/workspaces"):
            continue
        if not path.is_relative_to("/mnt/bind") or ".." in path.parts:
            raise ValueError("Attachment uses a path outside the managed and bound backup roots")
        items.append((path.relative_to("/mnt/bind").as_posix(), sha))
    return items


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("backup", "restore"))
    parser.add_argument("--project", required=True)
    parser.add_argument("--store", type=Path, required=True)
    parser.add_argument("--snapshot")
    parser.add_argument("--quiesce", action="store_true", help="allow briefly stopping this source deployment")
    parser.add_argument("--image", help="backend image containing Python 3.12")
    parser.add_argument("--recovery-target", help="PostgreSQL WAL target, ISO timestamp with timezone")
    parser.add_argument("--wal-dir", type=Path, help="same source cluster WAL archive; mount it at /wal when starting PostgreSQL")
    parser.add_argument("--bind-writable", type=Path, help="new empty host bind directory for restoring bound attachments")
    args = parser.parse_args()
    target = None
    if args.recovery_target or args.wal_dir:
        if args.action != 'restore' or not args.recovery_target or not args.wal_dir or not args.wal_dir.is_dir():
            parser.error('point-in-time recovery needs restore, a timestamp and a WAL archive directory')
        target = datetime.fromisoformat(args.recovery_target)
        if target.tzinfo is None or not any(args.wal_dir.glob('[0-9A-F]' * 24)):
            parser.error('choose an offset-aware timestamp and a populated WAL archive')
    project = args.project
    if not re.fullmatch("[a-z0-9][a-z0-9_-]*", project):
        parser.error("invalid project")
    store = args.store.resolve()
    snap = args.snapshot or datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    if not re.fullmatch("[A-Za-z0-9_-]+", snap):
        parser.error("invalid snapshot name")
    compose = ["compose", "-p", project]
    running = []
    volumes = VOLUMES
    mounts = []
    if args.action == "backup":
        if not args.quiesce or (store / snap).exists():
            parser.error("backup requires --quiesce and a new snapshot name")
        running = docker(*compose, "ps", "--status", "running", "--services", capture=True).splitlines()
        if not {"api", "job-worker", "minio", "postgres", "redis"} <= set(running):
            parser.error("source deployment must be running")
        for name in VOLUMES:
            docker("volume", "inspect", project + "_" + name, capture=True)
        source = project
        api = docker(*compose, "ps", "-q", "api", capture=True)
        mounts.extend(["--volumes-from", api + ":ro"])
    else:
        if not args.snapshot:
            parser.error("choose a completed snapshot")
        manifest = json.loads((store / snap / "manifest.json").read_text(encoding="utf8"))
        source = manifest["source"]
        volumes = tuple(manifest.get("volumes", BASE_VOLUMES))
        if volumes not in (BASE_VOLUMES, VOLUMES):
            parser.error("unsupported backup volume manifest")
        if BOUND_ARCHIVE in manifest["files"]:
            dest = args.bind_writable.resolve() if args.bind_writable else None
            if (not dest or not dest.is_dir() or any(dest.iterdir()) or dest.is_relative_to(store)
                    or store.is_relative_to(dest)):
                parser.error("restore of bound attachments requires --bind-writable pointing to a separate empty directory")
            mounts.extend(["--mount", "type=bind,src=" + str(dest) + ",dst=/mnt/bind"])
        if source == project or docker(
            "ps", "-aq", "--filter", "label=com.docker.compose.project=" + project, capture=True
        ):
            parser.error("restore only to a fresh project")
        existing = set(docker("volume", "ls", "-q", capture=True).splitlines())
        if any(project + "_" + v in existing for v in VOLUMES):
            parser.error("target volumes already exist")
        for v in volumes:
            docker(
                "volume",
                "create",
                "--label",
                "com.docker.compose.project=" + project,
                "--label",
                "com.docker.compose.volume=" + v,
                project + "_" + v,
                capture=True,
            )
    store.mkdir(parents=True, exist_ok=True)
    command = [
        "run",
        "--rm",
        "--network",
        "none",
        "--user",
        "0:0",
        "--entrypoint",
        "python",
        "-e",
        "PROJECT=" + project,
        "-e",
        "SNAPSHOT=" + snap,
        "-v",
        str(ROOT / "scripts" / "volume_snapshot.py") + ":/tool.py:ro",
        "-v",
        str(store) + ":/backup" + (":ro" if args.action == "restore" else ""),
    ]
    if target:
        command.extend(['-e', 'RECOVERY_TARGET=' + target.isoformat()])
    command.extend(mounts)
    if running:
        command.append("-i")
    for v in volumes:
        command.extend(
            ["-v", project + "_" + v + ":/volumes/" + v + (":ro" if args.action == "backup" else "")]
        )
    try:
        inventory = None
        if running:
            docker(*compose, "stop", *(name for name in running if name != "postgres"))
            inventory = json.dumps(bound_inventory(compose))
            docker(*compose, "stop", "postgres")
        docker(*command, args.image or (source + "-backend:p0"), "/tool.py", args.action,
               input_data=inventory)
    finally:
        if running:
            docker(*compose, "start", *running)
    print(args.action, project, snap, flush=True)


if __name__ == "__main__":
    main()
