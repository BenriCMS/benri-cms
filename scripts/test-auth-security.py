#!/usr/bin/env python3
"""Real HTTP authentication checks. The configured PostgreSQL database is erased."""

from __future__ import annotations

import concurrent.futures
import http.cookiejar
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent
CORE = REPO / "core"
DATABASE_URL = os.environ.get("DATABASE_URL")
PORT = int(os.environ.get("CMS_AUTH_TEST_PORT", "18083"))
BASE_URL = f"http://127.0.0.1:{PORT}"
SETUP_TOKEN = "auth-security-setup-token-1234567890abcdef"
ADMIN_PASSWORD = "Admin-Security-Password-123"
EDITOR_PASSWORD = "Editor-Security-Password-123"


def require(value: bool, message: str) -> None:
    if not value:
        raise AssertionError(message)


class Client:
    def __init__(self, user_agent: str):
        jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(jar)
        )
        self.csrf: str | None = None
        self.user_agent = user_agent

    def request(
        self,
        method: str,
        path: str,
        payload: dict | None = None,
        *,
        csrf: bool = True,
    ) -> tuple[int, object | None]:
        body = None if payload is None else json.dumps(payload).encode()
        headers = {"User-Agent": self.user_agent}
        if payload is not None:
            headers["Content-Type"] = "application/json"
        if csrf and self.csrf and method not in {"GET", "HEAD", "OPTIONS"}:
            headers["X-CSRF-Token"] = self.csrf
        request = urllib.request.Request(
            BASE_URL + path, data=body, headers=headers, method=method
        )
        try:
            response = self.opener.open(request, timeout=10)
            status, raw = response.status, response.read()
        except urllib.error.HTTPError as error:
            status, raw = error.code, error.read()
        parsed = json.loads(raw) if raw else None
        if isinstance(parsed, dict) and isinstance(parsed.get("csrf_token"), str):
            self.csrf = parsed["csrf_token"]
        return status, parsed


def run(*args: str, capture: bool = False) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        args,
        cwd=REPO,
        env=os.environ.copy(),
        check=True,
        text=True,
        capture_output=capture,
    )


def wait_until_ready(process: subprocess.Popen[str]) -> None:
    probe = Client("readiness-probe")
    for _ in range(120):
        require(process.poll() is None, "CMS exited before becoming ready")
        try:
            if probe.request("GET", "/api/health/ready")[0] == 200:
                return
        except OSError:
            pass
        time.sleep(0.25)
    raise AssertionError("CMS did not become ready")


def main() -> None:
    require(bool(DATABASE_URL), "DATABASE_URL must be an isolated PostgreSQL DB")
    run("cargo", "build", "--manifest-path", str(CORE / "Cargo.toml"))
    run(
        "cargo",
        "run",
        "--manifest-path",
        str(CORE / "Cargo.toml"),
        "--",
        "postgres-migrate",
    )
    run(
        "psql",
        DATABASE_URL,
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        """
        TRUNCATE audit_log, password_recoveries, login_attempts, user_invitations,
          sessions, users, settings, plugin_records, plugin_tables, collection_items,
          collections, plugins, pages RESTART IDENTITY CASCADE
        """,
    )

    with tempfile.TemporaryDirectory(prefix="cms-auth-security-") as temp:
        log_path = pathlib.Path(temp) / "server.log"
        environment = os.environ.copy()
        environment.update(
            {
                "CMS_PORT": str(PORT),
                "CMS_SETUP_TOKEN": SETUP_TOKEN,
                "CMS_PUBLIC_URL": BASE_URL,
                "CMS_PLUGINS_DIR": str(REPO / "plugins"),
                "CMS_THEMES_DIR": str(REPO / "themes"),
                "CMS_UPLOADS_DIR": str(pathlib.Path(temp) / "uploads"),
                "CMS_MAIL_TRANSPORT": "disabled",
            }
        )
        with log_path.open("w") as log:
            server = subprocess.Popen(
                [str(CORE / "target/debug/benri-core")],
                cwd=CORE,
                env=environment,
                stdout=log,
                stderr=subprocess.STDOUT,
                text=True,
            )
        try:
            wait_until_ready(server)

            # Initial setup must be atomic under concurrent requests.
            setup_clients = [Client("setup-one"), Client("setup-two")]

            def setup(index: int) -> tuple[int, object | None]:
                return setup_clients[index].request(
                    "POST",
                    "/api/auth/setup",
                    {
                        "email": f"admin{index + 1}@example.test",
                        "password": ADMIN_PASSWORD,
                        "setup_token": SETUP_TOKEN,
                    },
                    csrf=False,
                )

            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
                setup_results = list(executor.map(setup, (0, 1)))
            require(
                sorted(result[0] for result in setup_results) == [200, 409],
                f"concurrent setup returned {setup_results}",
            )
            winner = next(i for i, result in enumerate(setup_results) if result[0] == 200)
            admin = setup_clients[winner]
            admin_email = f"admin{winner + 1}@example.test"

            status, _ = admin.request(
                "POST",
                "/api/pages",
                {"id": "csrf-page", "path": "/csrf", "layout": {}},
                csrf=False,
            )
            require(status == 403, f"missing CSRF returned {status}")

            status, invitation = admin.request(
                "POST",
                "/api/auth/users",
                {"email": "editor@example.test", "role": "editor"},
            )
            require(status == 201 and isinstance(invitation, dict), "invitation failed")
            editor_id = invitation["id"]
            token = invitation["invitation_token"]
            anonymous = Client("anonymous")
            status, details = anonymous.request("GET", f"/api/auth/invitations/{token}")
            require(
                status == 200 and details == {"email": "editor@example.test"},
                "invitation email binding failed",
            )
            editor = Client("editor-primary")
            status, _ = editor.request(
                "POST",
                f"/api/auth/invitations/{token}/accept",
                {"password": EDITOR_PASSWORD},
                csrf=False,
            )
            require(status == 200, f"invitation acceptance returned {status}")
            status, _ = anonymous.request(
                "POST",
                f"/api/auth/invitations/{token}/accept",
                {"password": EDITOR_PASSWORD},
                csrf=False,
            )
            require(status == 410, f"reused invitation returned {status}")
            status, expired_invitation = admin.request(
                "POST",
                "/api/auth/users",
                {"email": "expired@example.test", "role": "editor"},
            )
            require(
                status == 201 and isinstance(expired_invitation, dict),
                "expired invitation fixture failed",
            )
            run(
                "psql",
                DATABASE_URL,
                "-v",
                "ON_ERROR_STOP=1",
                "-c",
                "UPDATE user_invitations SET expires_at = 0 "
                f"WHERE user_id = '{expired_invitation['id']}'",
            )
            require(
                anonymous.request(
                    "GET",
                    f"/api/auth/invitations/{expired_invitation['invitation_token']}",
                )[0]
                == 410,
                "expired invitation remained valid",
            )

            # Editor content access is allowed; administrator surfaces are forbidden.
            require(editor.request("GET", "/api/auth/users")[0] == 403, "editor listed users")
            status, _ = editor.request(
                "POST",
                "/api/pages",
                {
                    "id": "editor-page",
                    "path": "/editor",
                    "layout": {
                        "root": {
                            "type": "container",
                            "id": "root",
                            "flex": {
                                "display": "flex",
                                "flexDirection": "column",
                                "justifyContent": "flex-start",
                                "alignItems": "stretch",
                                "flexWrap": "nowrap",
                            },
                            "children": [],
                        }
                    },
                },
            )
            require(status == 200, f"editor content creation returned {status}")
            require(
                editor.request("POST", "/api/plugins", {"id": "forbidden"})[0] == 403,
                "editor mutated plugins",
            )

            # Revoke one selected session without affecting the current one.
            editor_second = Client("editor-secondary")
            status, _ = editor_second.request(
                "POST",
                "/api/auth/login",
                {"email": "editor@example.test", "password": EDITOR_PASSWORD},
                csrf=False,
            )
            require(status == 200, "second editor login failed")
            status, sessions = editor.request("GET", "/api/auth/sessions")
            require(status == 200 and isinstance(sessions, list), "session listing failed")
            secondary = next(
                item for item in sessions if item["user_agent"] == "editor-secondary"
            )
            require(
                editor.request("DELETE", f"/api/auth/sessions/{secondary['id']}")[0]
                == 204,
                "individual session revocation failed",
            )
            require(
                editor_second.request("GET", "/api/auth/me")[0] == 401,
                "revoked session remained usable",
            )

            # Password changes rotate the caller and revoke all other devices.
            old_session = Client("editor-old-session")
            require(
                old_session.request(
                    "POST",
                    "/api/auth/login",
                    {"email": "editor@example.test", "password": EDITOR_PASSWORD},
                    csrf=False,
                )[0]
                == 200,
                "old session setup failed",
            )
            rotated_password = "Editor-Rotated-Password-456"
            status, _ = editor.request(
                "PUT",
                "/api/auth/password",
                {
                    "current_password": EDITOR_PASSWORD,
                    "new_password": rotated_password,
                },
            )
            require(status == 200, f"password change returned {status}")
            require(old_session.request("GET", "/api/auth/me")[0] == 401, "old session survived")
            require(editor.request("GET", "/api/auth/me")[0] == 200, "rotation lost caller")

            attempts = Client("login-attempts")
            require(
                attempts.request(
                    "POST",
                    "/api/auth/login",
                    {"email": "editor@example.test", "password": EDITOR_PASSWORD},
                    csrf=False,
                )[0]
                == 401,
                "old password remained valid",
            )
            run(
                "psql",
                DATABASE_URL,
                "-v",
                "ON_ERROR_STOP=1",
                "-c",
                "DELETE FROM login_attempts WHERE email = 'editor@example.test'",
            )
            for attempt in range(5):
                status, _ = attempts.request(
                    "POST",
                    "/api/auth/login",
                    {"email": "editor@example.test", "password": "Wrong-Password-999"},
                    csrf=False,
                )
                require(
                    status == (429 if attempt == 4 else 401),
                    f"failed attempt {attempt + 1} returned {status}",
                )
            require(
                attempts.request(
                    "POST",
                    "/api/auth/login",
                    {"email": "editor@example.test", "password": rotated_password},
                    csrf=False,
                )[0]
                == 429,
                "locked account accepted valid credentials",
            )

            # Host recovery tokens are single-use and revoke existing sessions.
            run(
                "psql",
                DATABASE_URL,
                "-v",
                "ON_ERROR_STOP=1",
                "-c",
                "DELETE FROM login_attempts WHERE email = 'editor@example.test'",
            )
            recovery = run(
                str(CORE / "target/debug/benri-core"),
                "recovery-link",
                "editor@example.test",
                capture=True,
            )
            recovery_token = urllib.parse.parse_qs(
                urllib.parse.urlparse(recovery.stdout.strip()).query
            )["token"][0]
            recovered_password = "Editor-Recovered-Password-789"
            path = f"/api/auth/password-recovery/{recovery_token}"
            require(
                anonymous.request(
                    "POST", path, {"password": recovered_password}, csrf=False
                )[0]
                == 200,
                "password recovery failed",
            )
            reused_recovery_status = anonymous.request(
                "POST", path, {"password": recovered_password}, csrf=False
            )[0]
            require(
                reused_recovery_status == 400,
                f"reused recovery token returned {reused_recovery_status}",
            )
            require(editor.request("GET", "/api/auth/me")[0] == 401, "recovery kept sessions")
            recovered = Client("editor-recovered")
            require(
                recovered.request(
                    "POST",
                    "/api/auth/login",
                    {"email": "editor@example.test", "password": recovered_password},
                    csrf=False,
                )[0]
                == 200,
                "recovered password login failed",
            )
            require(
                recovered.request("GET", "/api/auth/audit-log")[0] == 403,
                "editor could read the audit log",
            )

            # Disabling an account revokes its active sessions immediately.
            require(
                admin.request(
                    "PUT",
                    f"/api/auth/users/{editor_id}",
                    {"role": "editor", "disabled": True},
                )[0]
                == 204,
                "administrator could not disable editor",
            )
            require(
                recovered.request("GET", "/api/auth/me")[0] == 401,
                "disabled account session remained usable",
            )

            status, entries = admin.request("GET", "/api/auth/audit-log?limit=100")
            require(status == 200 and isinstance(entries, list), "audit listing failed")
            actions = {entry["action"] for entry in entries}
            require("auth.setup_completed" in actions, "setup was not audited")
            require(
                any(
                    entry["action"] == "auth.login"
                    and entry["outcome"] == "failure"
                    for entry in entries
                ),
                "failed login was not audited",
            )
            status, identity = admin.request("GET", "/api/auth/me")
            require(
                status == 200
                and isinstance(identity, dict)
                and identity["user"]["email"] == admin_email,
                "administrator session was lost",
            )
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
            if sys.exc_info()[0] is not None:
                print(log_path.read_text(), file=sys.stderr)

    print("Authentication and authorization end-to-end security tests passed.")


if __name__ == "__main__":
    main()
