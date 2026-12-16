#!/usr/bin/env python3
"""Prepare and manage isolated, loopback-only local BenriCMS demo fixtures.

This is an operator tool, not an anonymous public provisioning endpoint.
Preparing/status/dry-run expiry never invoke Docker. Start and applied expiry
invoke only the generated, integrity-checked Compose project.
"""

from __future__ import annotations

import argparse
from contextlib import contextmanager
import fcntl
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
import tempfile
import time
import uuid


MANAGER = "benri-local-demo-v1"
PROJECT_FILES = {"project.json", "compose.json", ".env", ".integrity"}
SIGNED_FILES = ("project.json", "compose.json", ".env")
ID_PATTERN = re.compile(r"[a-f0-9]{32}\Z")
IMAGE_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/@-]{0,255}\Z")
STATES = {"demo", "claimed", "checkout_pending", "paid", "provisioning",
          "published", "suspended", "expired", "deleted"}
MAX_TTL = 7 * 24 * 3600


class DemoError(Exception):
    pass


class LegacyProject(DemoError):
    """A verified PostgreSQL 17 project may be inspected or stopped only."""


def canonical(value: object) -> bytes:
    return (json.dumps(value, indent=2, sort_keys=True) + "\n").encode()


def private_directory(path: Path) -> None:
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid():
        raise DemoError(f"Not an owned directory: {path}")
    if stat.S_IMODE(info.st_mode) & 0o077:
        raise DemoError(f"Directory must have mode 0700: {path}")


def read_private(path: Path) -> bytes:
    flags = os.O_RDONLY | os.O_NOFOLLOW
    fd = os.open(path, flags)
    with os.fdopen(fd, "rb") as handle:
        info = os.fstat(handle.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or info.st_nlink != 1 or stat.S_IMODE(info.st_mode) & 0o077):
            raise DemoError(f"Not an owned private regular file: {path}")
        data = handle.read(65537)
        if len(data) > 65536:
            raise DemoError(f"File is too large: {path}")
        return data


def write_private(path: Path, data: bytes) -> None:
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as handle:
        handle.write(data)


@contextmanager
def manager_root(root: Path, create: bool = False):
    if not root.is_absolute() or root != root.resolve():
        raise DemoError("--root must be an absolute path without symlinks")
    if root == Path("/") or root == Path("/tmp"):
        raise DemoError("Use a dedicated private subdirectory for --root")
    if create and not root.exists():
        root.mkdir(mode=0o700, parents=True)
    private_directory(root)
    lock_path = root / ".lock"
    lock_fd = os.open(lock_path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(lock_fd, "r+b") as lock:
        info = os.fstat(lock.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or info.st_nlink != 1 or stat.S_IMODE(info.st_mode) & 0o077):
            raise DemoError("Invalid manager lock")
        fcntl.flock(lock, fcntl.LOCK_EX)
        key_path = root / ".manager-key"
        if create and not key_path.exists():
            if {entry.name for entry in root.iterdir()} != {".lock"}:
                raise DemoError("Refusing to adopt a nonempty unmanaged directory")
            write_private(key_path, secrets.token_hex(32).encode())
        key = read_private(key_path)
        if re.fullmatch(rb"[a-f0-9]{64}", key) is None:
            raise DemoError("Invalid manager key")
        yield key


def compose_config(metadata: dict) -> dict:
    project = "benri-demo-" + metadata["id"]
    return {
        "name": project,
        "services": {
            "postgres": {
                "image": "postgres:19-alpine",
                "user": "70:70",
                "restart": "no",
                "environment": {
                    "POSTGRES_USER": "benri_demo",
                    "POSTGRES_DB": "benri_demo",
                    "POSTGRES_PASSWORD": "${POSTGRES_PASSWORD:?Missing demo password}",
                },
                "volumes": ["postgres-data:/var/lib/postgresql"],
                "tmpfs": ["/var/run/postgresql:rw,noexec,nosuid,size=16m,mode=1777", "/tmp:rw,noexec,nosuid,size=32m"],
                "healthcheck": {"test": ["CMD", "pg_isready", "-U", "benri_demo", "-d", "benri_demo"],
                                "interval": "2s", "timeout": "5s", "retries": 30},
                "networks": ["internal"],
                "mem_limit": "256m", "cpus": 0.5, "pids_limit": 128,
                "cap_drop": ["ALL"], "security_opt": ["no-new-privileges:true"],
            },
            "cms": {
                "image": metadata["image"], "pull_policy": "never",
                "restart": "no", "read_only": True,
                "depends_on": {"postgres": {"condition": "service_healthy"}},
                "environment": {
                    "DATABASE_URL": "postgres://benri_demo:${POSTGRES_PASSWORD:?Missing demo password}@postgres:5432/benri_demo",
                    "CMS_ENV": "development", "CMS_PUBLIC_URL": metadata["url"],
                    "CMS_ALLOWED_ORIGINS": metadata["url"], "CMS_TRUST_PROXY": "false",
                    "CMS_SETUP_TOKEN": "${CMS_SETUP_TOKEN:?Missing demo setup token}",
                    "CMS_PORT": "8080", "CMS_DB_POOL_MIN": "1", "CMS_DB_POOL_MAX": "4",
                    "CMS_UPLOADS_DIR": "/app/uploads",
                },
                "ports": [f"127.0.0.1:{metadata['port']}:8080"],
                "volumes": ["uploads:/app/uploads"],
                "tmpfs": ["/tmp:rw,nosuid,size=256m"],
                "healthcheck": {"test": ["CMD", "curl", "--fail", "--silent", "http://127.0.0.1:8080/api/health/ready"],
                                "interval": "5s", "timeout": "5s", "retries": 30, "start_period": "30s"},
                "networks": ["internal"],
                "mem_limit": "1536m", "cpus": 1.0, "pids_limit": 256,
                "cap_drop": ["ALL"], "security_opt": ["no-new-privileges:true"],
            },
        },
        "volumes": {"postgres-data": {"name": project + "-postgres"},
                    "uploads": {"name": project + "-uploads"}},
        "networks": {"internal": {"name": project + "-internal", "internal": True}},
    }


def signature(key: bytes, files: dict[str, bytes]) -> bytes:
    digest = hmac.new(key, digestmod=hashlib.sha256)
    for name in SIGNED_FILES:
        digest.update(name.encode() + b"\0" + files[name] + b"\0")
    return digest.hexdigest().encode()


def load_project(root: Path, key: bytes, project_id: str, *, for_start: bool = False) -> tuple[dict, Path]:
    if ID_PATTERN.fullmatch(project_id) is None:
        raise DemoError("Invalid project ID")
    folder = root / project_id
    private_directory(folder)
    if {entry.name for entry in folder.iterdir()} != PROJECT_FILES:
        raise DemoError(f"Unexpected or missing project files: {project_id}")
    files = {name: read_private(folder / name) for name in SIGNED_FILES}
    if not hmac.compare_digest(signature(key, files), read_private(folder / ".integrity")):
        raise DemoError(f"Project integrity check failed: {project_id}")
    metadata = json.loads(files["project.json"])
    required = {"manager", "id", "state", "created_at", "expires_at", "image", "port", "url"}
    if not isinstance(metadata, dict) or set(metadata) != required:
        raise DemoError("Invalid project metadata shape")
    if metadata["manager"] != MANAGER or metadata["id"] != project_id:
        raise DemoError("Project ownership marker mismatch")
    if not isinstance(metadata["state"], str) or metadata["state"] not in STATES:
        raise DemoError("Unknown project state")
    if (type(metadata["created_at"]) is not int or type(metadata["expires_at"]) is not int
            or metadata["created_at"] <= 0
            or not 60 <= metadata["expires_at"] - metadata["created_at"] <= MAX_TTL):
        raise DemoError("Invalid project lifetime")
    if (type(metadata["port"]) is not int or not 1024 <= metadata["port"] <= 65535
            or metadata["url"] != f"http://demo-{project_id}.localhost:{metadata['port']}"):
        raise DemoError("Invalid project address")
    if not isinstance(metadata["image"], str) or IMAGE_PATTERN.fullmatch(metadata["image"]) is None:
        raise DemoError("Invalid project image")
    actual = json.loads(files["compose.json"])
    expected = compose_config(metadata)
    legacy = actual != expected
    if legacy:
        # Keep signed pre-upgrade demos visible and eligible for expiry.
        postgres = expected["services"]["postgres"]
        postgres["image"] = "postgres:17-alpine"
        postgres["volumes"] = ["postgres-data:/var/lib/postgresql/data"]
        if actual != expected:
            raise DemoError("Compose configuration differs from the managed template")
    if re.fullmatch(rb"POSTGRES_PASSWORD=[a-f0-9]{64}\nCMS_SETUP_TOKEN=[a-f0-9]{64}\n", files[".env"]) is None:
        raise DemoError("Invalid project environment")
    if for_start:
        if metadata["state"] != "demo" or metadata["expires_at"] <= int(time.time()):
            raise DemoError("Only an unexpired local demo can be started")
        if legacy:
            raise LegacyProject("Create a new demo to replace this PostgreSQL 17 project")
    return metadata, folder


def project_ids(root: Path) -> list[str]:
    return sorted(entry.name for entry in root.iterdir() if ID_PATTERN.fullmatch(entry.name))


def replacement_id(key: bytes, original: str) -> str:
    # Stable across retries, scoped to this manager and the signed original.
    return hmac.new(key, b"replacement:" + original.encode(), hashlib.sha256).hexdigest()[:32]


def prepare(root: Path, key: bytes, image: str, port: int, ttl_hours: float, *, replacing: str | None = None) -> dict:
    if IMAGE_PATTERN.fullmatch(image) is None:
        raise DemoError("Invalid image reference")
    if not 1024 <= port <= 65535:
        raise DemoError("Port must be between 1024 and 65535")
    if not 1 / 60 <= ttl_hours <= 168:
        raise DemoError("TTL must be between one minute and 168 hours")
    project_id = replacement_id(key, replacing) if replacing else uuid.uuid4().hex
    prepared = None
    for existing in project_ids(root):
        current, _ = load_project(root, key, existing)
        if replacing and existing == project_id:
            if current["port"] != port or current["state"] != "demo":
                raise DemoError("Invalid replacement project")
            prepared, _ = load_project(root, key, existing, for_start=True)
        elif current["port"] == port and existing != replacing:
            raise DemoError("Port is already reserved by another prepared project")
    if prepared:
        return prepared
    folder = root / project_id
    now = int(time.time())
    metadata = {"manager": MANAGER, "id": project_id, "state": "demo",
                "created_at": now, "expires_at": now + int(ttl_hours * 3600),
                "image": image, "port": port, "url": f"http://demo-{project_id}.localhost:{port}"}
    files = {"project.json": canonical(metadata), "compose.json": canonical(compose_config(metadata)),
             ".env": (f"POSTGRES_PASSWORD={secrets.token_hex(32)}\n"
                       f"CMS_SETUP_TOKEN={secrets.token_hex(32)}\n").encode()}
    # Only complete, signed projects may become visible to whole-root validation.
    with tempfile.TemporaryDirectory(dir=root, prefix=".preparing-") as staging:
        for name, data in files.items():
            write_private(Path(staging) / name, data)
        write_private(Path(staging) / ".integrity", signature(key, files))
        Path(staging).rename(folder)
    return metadata


def discard_replacement(root: Path, key: bytes, original: str) -> None:
    """Remove only an unassigned replacement that has never been started."""
    project_id = replacement_id(key, original)
    if project_id not in project_ids(root):
        return
    project, folder = load_project(root, key, project_id)
    if project["state"] != "demo":
        raise DemoError("Refusing to discard a protected project")
    # Interrupted removal must not expose partial files to expiry either.
    retired = root / (".discarding-" + uuid.uuid4().hex)
    folder.rename(retired)
    for name in PROJECT_FILES:
        (retired / name).unlink()
    retired.rmdir()


def docker_compose(folder: Path, project_id: str, operation: list[str]) -> None:
    # Explicit file/project/env flags plus a cleaned Compose environment prevent
    # ambient COMPOSE_FILE, PROFILES or PROJECT_NAME from changing the target.
    # Shell variables take precedence over --env-file interpolation in Compose;
    # remove managed secrets too so each demo retains its generated credentials.
    managed_secrets = {"POSTGRES_PASSWORD", "CMS_SETUP_TOKEN"}
    environment = {name: value for name, value in os.environ.items()
                   if not name.startswith("COMPOSE_") and name not in managed_secrets}
    command = ["docker", "compose", "--project-name", "benri-demo-" + project_id,
               "--project-directory", str(folder), "--env-file", str(folder / ".env"),
               "--file", str(folder / "compose.json"), *operation]
    subprocess.run(command, cwd=folder, env=environment, check=True)


def start(root: Path, key: bytes, project_id: str) -> dict:
    metadata, folder = load_project(root, key, project_id, for_start=True)
    docker_compose(folder, project_id, ["up", "--detach", "--wait", "--wait-timeout", "180"])
    return {"id": project_id, "editor_url": metadata["url"] + "/admin/",
            "setup_token_file": str(folder / ".env")}


def expire(root: Path, key: bytes, apply: bool = False) -> list[dict]:
    # Validate the whole set before any destructive action: a foreign/tampered
    # matching project directory makes the operation fail closed.
    projects = [load_project(root, key, project_id) for project_id in project_ids(root)]
    now = int(time.time())
    results = []
    for metadata, folder in projects:
        if metadata["state"] != "demo" or metadata["expires_at"] > now:
            continue
        project_id = metadata["id"]
        if apply:
            docker_compose(folder, project_id, ["down", "--volumes", "--remove-orphans", "--timeout", "10"])
            # Do not recursively delete paths read from metadata or unknown files.
            load_project(root, key, project_id)
            for name in sorted(PROJECT_FILES):
                (folder / name).unlink()
            folder.rmdir()
        results.append({"id": project_id, "action": "deleted" if apply else "would_delete"})
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("prepare", "status", "start", "expire"):
        command = commands.add_parser(name)
        command.add_argument("--root", type=Path, required=True)
        if name == "prepare":
            command.add_argument("--image", required=True)
            command.add_argument("--port", type=int, required=True)
            command.add_argument("--ttl-hours", type=float, default=24)
        elif name == "start":
            command.add_argument("--id", required=True)
        elif name == "status":
            command.add_argument("--id")
        else:
            command.add_argument("--apply", action="store_true", help="Stop/delete only expired demo projects and their volumes")
    args = parser.parse_args(argv)
    try:
        with manager_root(args.root, create=args.command == "prepare") as key:
            if args.command == "prepare":
                result = prepare(args.root, key, args.image, args.port, args.ttl_hours)
            elif args.command == "start":
                result = start(args.root, key, args.id)
            elif args.command == "expire":
                result = expire(args.root, key, args.apply)
            else:
                ids = [args.id] if args.id else project_ids(args.root)
                result = [load_project(args.root, key, project_id)[0] for project_id in ids]
        print(json.dumps(result, indent=2, sort_keys=True))
        return 0
    except (DemoError, OSError, ValueError, TypeError, subprocess.CalledProcessError) as error:
        print(f"Demo manager: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
