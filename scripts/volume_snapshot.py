"""Container-side copy of quiescent Compose volumes. Incremental objects are content addressed."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import sys
import tarfile

BASE_VOLUMES = ("pg-data", "object-data", "workspace-data")
VOLUMES = (*BASE_VOLUMES, "redis-data")
BOUND_ARCHIVE = "bound-files.json"


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def copy_objects(volume, archive, blob_dir):
    records = []
    blob_dir.mkdir(exist_ok=True)
    for path in sorted(volume.rglob("*")):
        info = path.lstat()
        row = {
            "path": path.relative_to(volume).as_posix(),
            "mode": stat.S_IMODE(info.st_mode),
            "uid": info.st_uid,
            "gid": info.st_gid,
            "dir": path.is_dir(),
        }
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise ValueError("Unsupported MinIO storage entry")
        if path.is_file():
            key = digest(path)
            blob = blob_dir / key
            if not blob.exists():
                temp = blob_dir / (key + "." + str(os.getpid()) + ".tmp")
                shutil.copyfile(path, temp)
                os.replace(temp, blob)
            row["sha256"] = key
        records.append(row)
    archive.write_text(json.dumps(records), encoding="utf8")


def restore_objects(volume, archive, blobs):
    for row in json.loads(archive.read_text(encoding="utf8")):
        path = volume / row["path"]
        if not path.resolve().is_relative_to(volume):
            raise ValueError("Invalid archived path")
        if row["dir"]:
            path.mkdir(parents=True, exist_ok=True)
        else:
            key = row["sha256"]
            if len(key) != 64 or any(c not in "0123456789abcdef" for c in key):
                raise ValueError("Invalid archive digest")
            blob = blobs / key
            if digest(blob) != key:
                raise ValueError("MinIO backup checksum mismatch")
            shutil.copyfile(blob, path)
        os.chown(path, row["uid"], row["gid"])
        os.chmod(path, row["mode"])


def checked_bound_path(root, relative):
    path = root / relative
    if not path.resolve().is_relative_to(root.resolve()):
        raise ValueError("Invalid bound attachment path")
    if any(part.is_symlink() for part in (path, *path.parents) if part != root and root in part.parents):
        raise ValueError("Bound attachment path contains a symbolic link")
    return path


def copy_bound(root, archive, blobs, attachments):
    blobs.mkdir(exist_ok=True)
    records = {}
    for relative, expected in attachments:
        path = checked_bound_path(root, relative)
        if not path.is_file():
            raise ValueError("A bound attachment is missing")
        key = digest(path)
        if expected != key:
            raise ValueError("Bound attachment checksum mismatch")
        blob = blobs / key
        if not blob.exists():
            pending = blobs / (key + "." + str(os.getpid()) + ".tmp")
            shutil.copyfile(path, pending)
            os.replace(pending, blob)
        if digest(blob) != key:
            raise ValueError("Bound attachment backup checksum mismatch")
        for item in [path, *(p for p in path.parents if root in p.parents)]:
            info = item.stat()
            name = item.relative_to(root).as_posix()
            records[name] = {
                "path": name, "mode": stat.S_IMODE(info.st_mode), "uid": info.st_uid,
                "gid": info.st_gid, "dir": item.is_dir(),
                **({"sha256": key} if item == path else {}),
            }
    archive.write_text(json.dumps([records[key] for key in sorted(records)], ensure_ascii=False), encoding="utf8")


def restore_bound(root, archive, blobs):
    if not root.is_dir() or any(root.iterdir()):
        raise ValueError("Bound attachments need a new empty destination directory")
    for row in json.loads(archive.read_text(encoding="utf8")):
        checked_bound_path(root, row["path"])
    restore_objects(root, archive, blobs)


def main(action):
    store = Path("/backup")
    snap = store / os.environ["SNAPSHOT"]
    manifest = snap / "manifest.json"
    if action == "backup":
        snap.mkdir()
        hashes = {}
        for name in VOLUMES:
            source = Path("/volumes") / name
            archive = snap / (name + ".tar.gz")
            if name == "object-data":
                archive = snap / "object-data.json"
                copy_objects(source, archive, store / "blobs")
            else:
                with tarfile.open(archive, "w:gz", compresslevel=2) as tar:
                    tar.add(source, arcname=".")
            hashes[archive.name] = digest(archive)
        attachments = json.load(sys.stdin)
        if attachments:
            archive = snap / BOUND_ARCHIVE
            copy_bound(Path("/mnt/bind"), archive, store / "blobs", attachments)
            hashes[archive.name] = digest(archive)
        manifest.write_text(json.dumps({"source": os.environ["PROJECT"], "files": hashes,
                                        "volumes": VOLUMES, "bound_attachments": len(attachments)}), encoding="utf8")
        return {"volumes": VOLUMES, "bound_attachments": len(attachments)}
    data = json.loads(manifest.read_text(encoding="utf8"))
    volumes = tuple(data.get("volumes", BASE_VOLUMES))
    if volumes not in (BASE_VOLUMES, VOLUMES):
        raise ValueError("Unsupported backup volume manifest")
    for name, key in data["files"].items():
        if Path(name).name != name or digest(snap / name) != key:
            raise ValueError("Backup checksum mismatch")
    for name in volumes:
        dest = Path("/volumes") / name
        if any(dest.iterdir()):
            raise ValueError("Restore needs new empty volumes")
    for name in volumes:
        dest = Path("/volumes") / name
        if name == "object-data":
            restore_objects(dest, snap / "object-data.json", store / "blobs")
        else:
            with tarfile.open(snap / (name + ".tar.gz"), "r:gz") as tar:
                # Snapshots are operator-controlled physical backups, including PG ownership.
                for entry in tar.getmembers():
                    if not (dest / entry.name).resolve().is_relative_to(dest) or entry.issym() or entry.islnk():
                        raise ValueError("Unsupported entry in physical snapshot")
                tar.extractall(dest, filter="fully_trusted", numeric_owner=True)
    if BOUND_ARCHIVE in data["files"]:
        restore_bound(Path("/mnt/bind"), snap / BOUND_ARCHIVE, store / "blobs")
    if target := os.getenv('RECOVERY_TARGET'):
        from datetime import datetime
        stamp = datetime.fromisoformat(target).isoformat()
        pg = Path('/volumes/pg-data')
        with (pg / 'postgresql.auto.conf').open('a') as config:
            config.write("\nrestore_command = 'cp /wal/%f %p'\n"
                         f"recovery_target_time = '{stamp}'\nrecovery_target_action = 'promote'\n")
        signal = pg / 'recovery.signal'
        signal.touch()
        os.chown(signal, pg.stat().st_uid, pg.stat().st_gid)
    return {"volumes": volumes, "bound_attachments": data.get("bound_attachments"),
            "includes_redis": "redis-data" in volumes}


if __name__ == "__main__":
    print(json.dumps(main(sys.argv[1])), flush=True)
