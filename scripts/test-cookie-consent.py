#!/usr/bin/env python3
"""Cookie-consent lifecycle checks. The configured PostgreSQL database is erased."""

from __future__ import annotations

import http.cookiejar
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent
CORE = REPO / "core"
DATABASE_URL = os.environ.get("DATABASE_URL")
PORT = int(os.environ.get("CMS_COOKIE_TEST_PORT", "18084"))
BASE_URL = f"http://127.0.0.1:{PORT}"
SETUP_TOKEN = "cookie-test-setup-token-1234567890abcdef"


def require(value: bool, message: str) -> None:
    if not value:
        raise AssertionError(message)


class Client:
    def __init__(self) -> None:
        jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(jar)
        )
        self.csrf: str | None = None

    def request(
        self, method: str, path: str, payload: object | None = None
    ) -> tuple[int, object | None]:
        body = None if payload is None else json.dumps(payload).encode()
        headers = {}
        if payload is not None:
            headers["Content-Type"] = "application/json"
        if self.csrf and method not in {"GET", "HEAD", "OPTIONS"}:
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

    def html(self, path: str) -> tuple[int, str]:
        request = urllib.request.Request(BASE_URL + path, method="GET")
        try:
            response = self.opener.open(request, timeout=10)
            return response.status, response.read().decode()
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode()


def run(*args: str) -> None:
    subprocess.run(args, cwd=REPO, env=os.environ.copy(), check=True)


def wait_until_ready(process: subprocess.Popen[str]) -> None:
    probe = Client()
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
    require(
        (REPO / "plugins/cookie-consent/cookie_consent.wasm").is_file(),
        "Build the cookie-consent WASM artifact before running this test",
    )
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

    with tempfile.TemporaryDirectory(prefix="cms-cookie-consent-") as temp:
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
            admin = Client()
            status, _ = admin.request(
                "POST",
                "/api/auth/setup",
                {
                    "email": "admin@example.test",
                    "password": "Cookie-Test-Password-123",
                    "setup_token": SETUP_TOKEN,
                },
            )
            require(status == 200, f"initial setup returned {status}")
            status, _ = admin.request(
                "POST",
                "/api/pages",
                {
                    "id": "cookie-page",
                    "path": "/cookie-test",
                    "layout": {
                        "root": {
                            "type": "container",
                            "id": "root",
                            "children": [],
                        }
                    },
                },
            )
            require(status == 200, f"page creation returned {status}")

            status, html = admin.html("/cookie-test")
            require(status == 200, f"public page returned {status}")
            require("cms-cookie-consent" not in html, "banner rendered before install")

            status, installed = admin.request(
                "POST", "/api/plugins/cookie-consent/install"
            )
            require(
                status == 200
                and isinstance(installed, dict)
                and installed.get("status") == "enabled"
                and installed.get("installed_version") == "1.1.0",
                f"install returned {status}: {installed}",
            )
            status, settings = admin.request(
                "GET", "/api/plugins/cookie-consent/settings"
            )
            require(status == 200 and isinstance(settings, dict), "settings unavailable")
            original_revision = settings["revision"]
            settings["position"] = "center"
            settings["title"] = "Privacy choices"
            settings["unclassified_script_policy"] = "block"
            status, saved = admin.request(
                "PUT", "/api/plugins/cookie-consent/settings", settings
            )
            require(
                status == 200
                and isinstance(saved, dict)
                and saved["revision"] == original_revision + 1,
                f"settings update returned {status}: {saved}",
            )
            status, _ = admin.request(
                "PUT", "/api/plugins/cookie-consent/settings", settings
            )
            require(status == 409, f"stale settings update returned {status}")

            palette_before = admin.request("GET", "/api/theme/config")[1]
            for unsafe_color in [
                "not-a-color",
                "red/*</StYlE><img src=x onerror=window.__paletteExecuted=1>*/",
                "</style><script>window.__paletteExecuted=1</script>",
            ]:
                status, _ = admin.request("PUT", "/api/theme/colors", {"primary": unsafe_color})
                require(status == 400, f"unsafe palette was accepted: {status}")
                require(admin.request("GET", "/api/theme/config")[1] == palette_before,
                        "rejected palette changed theme settings")

            # Palette updates must keep the actual WASM-rendered Accept and Save
            # controls readable even when theme inheritance is disabled.
            saved["inherit_theme"] = False
            status, _ = admin.request("PUT", "/api/plugins/cookie-consent/settings", saved)
            require(status == 200, "could not disable consent theme inheritance")
            for primary, background, normalized, foreground, link in [
                ("#ffffcc", "#ffffff", "#ffffcc", "#000", "#000"),
                ("#123456", "#ffffff", "#123456", "#fff", "#123456"),
                ("#fff", "#fff", "#ffffff", "#000", "#000"),
                ("black", "black", "#000000", "#fff", "#fff"),
            ]:
                status, _ = admin.request("PUT", "/api/theme/colors", {"primary": primary, "background": background})
                require(status == 200, f"palette application returned {status}")
                status, rendered = admin.html("/cookie-test")
                require(status == 200, f"palette page returned {status}")
                require(
                    f"--consent-primary:{normalized};--consent-primary-text:{foreground};--consent-link:{link};" in rendered,
                    "consent primary button text does not contrast with the applied palette",
                )
                require(
                    ".cms-consent a{color:var(--consent-link,var(--consent-primary))}" in rendered,
                    "consent policy link does not consume its contrasting color",
                )
                require(
                    "color:var(--consent-primary-text,#fff)" in rendered,
                    "consent primary buttons do not consume their contrasting text color",
                )
            status, _ = admin.request("DELETE", "/api/theme/colors")
            require(status == 200, f"palette reset returned {status}")
            require(
                "--consent-primary-text:" in admin.html("/cookie-test")[1],
                "reset banner lost its contrasting button text",
            )

            integrations = {
                "revision": 0,
                "items": [
                    {
                        "id": "analytics-test",
                        "label": "Analytics test",
                        "category": "analytics",
                        "src": "https://example.test/analytics.js",
                        "placement": "head",
                        "enabled": True,
                    },
                    {
                        "id": "google-analytics-4",
                        "label": "Google Analytics 4",
                        "provider": "google_analytics",
                        "measurement_id": "G-ABC12345",
                        "category": "analytics",
                        "placement": "head",
                        "enabled": True,
                    }
                ],
            }
            status, saved_integrations = admin.request(
                "PUT", "/api/plugins/cookie-consent/integrations", integrations
            )
            require(
                status == 200
                and isinstance(saved_integrations, dict)
                and saved_integrations["revision"] == 1,
                f"integration update returned {status}: {saved_integrations}",
            )
            require(
                admin.request(
                    "PUT", "/api/plugins/cookie-consent/integrations", integrations
                )[0]
                == 409,
                "stale integration update was accepted",
            )

            status, html = admin.html("/cookie-test")
            require(status == 200, f"configured page returned {status}")
            require(
                html.count('id="cms-cookie-consent"') == 1,
                "cookie banner did not render exactly once",
            )
            require(
                'type="text/plain" data-consent-category="analytics"'
                in html
                and "https://example.test/analytics.js" in html,
                "analytics integration was not emitted inert",
            )
            require(
                "googletagmanager.com/gtag/js?id=G-ABC12345" in html
                and "analytics_storage:'denied'" in html
                and "ad_user_data:'denied'" in html
                and "gtag('config','G-ABC12345'" in html,
                "GA4 Consent Mode integration was not rendered",
            )

            require(
                admin.request(
                    "POST", "/api/plugins/cookie-consent/disable"
                )[0]
                == 200,
                "disable failed",
            )
            require(
                "cms-cookie-consent" not in admin.html("/cookie-test")[1],
                "disabled banner still rendered",
            )
            require(
                admin.request("POST", "/api/plugins/cookie-consent/enable")[0]
                == 200,
                "re-enable failed",
            )
            require(
                "Privacy choices" in admin.html("/cookie-test")[1],
                "settings were lost after disable/re-enable",
            )
            require(
                admin.request(
                    "DELETE", "/api/plugins/cookie-consent/install"
                )[0]
                == 200,
                "uninstall failed",
            )
            require(
                "cms-cookie-consent" not in admin.html("/cookie-test")[1],
                "uninstalled banner still rendered",
            )
            require(
                admin.request("POST", "/api/plugins/cookie-consent/install")[0]
                == 200,
                "reinstall failed",
            )
            status, restored = admin.request(
                "GET", "/api/plugins/cookie-consent/settings"
            )
            require(
                status == 200
                and isinstance(restored, dict)
                and restored.get("title") == "Privacy choices",
                "configuration did not survive uninstall/reinstall",
            )
            restored["inherit_theme"] = True
            status, _ = admin.request("PUT", "/api/plugins/cookie-consent/settings", restored)
            require(status == 200, "could not enable inherited consent colors")
            # Simulate a legacy value that bypassed API validation. The final
            # stylesheet boundary must protect HTML independently of validation.
            legacy_font = json.dumps({"source": "google", "family": "</StYlE><img id=palette-escape src=x onerror=window.__paletteExecuted=1>"})
            run("psql", DATABASE_URL, "-v", "ON_ERROR_STOP=1", "-c",
                "INSERT INTO settings (key,value,updated_at) VALUES ('theme_custom_font','"
                + legacy_font.replace("'", "''") + "',0) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value")
            status, _ = admin.request("PUT", "/api/theme/colors", {
                "primary": "#fff", "background": "#fff", "surface_elevated": "#fff"
            })
            require(status == 200, "short-hex inherited palette was rejected")
            browser_environment = os.environ.copy()
            browser_environment["COOKIE_E2E_URL"] = BASE_URL + "/cookie-test"
            browser_environment["COOKIE_E2E_INHERITED_CONTRAST"] = "1"
            subprocess.run(
                ["node", "builder/scripts/cookie-consent-e2e.mjs"],
                cwd=REPO,
                env=browser_environment,
                check=True,
            )
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
            if server.returncode not in {0, -15}:
                print(log_path.read_text(), file=sys.stderr)

    print("Cookie-consent PostgreSQL lifecycle test passed.")


if __name__ == "__main__":
    main()
