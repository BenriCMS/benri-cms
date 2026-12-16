#!/usr/bin/env python3
"""Offline demo-manager regression tests; never contacts Docker or PostgreSQL."""

import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("demo_manager", Path(__file__).with_name("manage-demo.py"))
demo = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(demo)


class DemoManagerTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="benri-demo-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name) / "projects"
        self.clock = patch.object(demo.time, "time", return_value=1800000000)
        self.clock.start()
        self.addCleanup(self.clock.stop)
        self.docker = patch.object(demo.subprocess, "run")
        self.run = self.docker.start()
        self.addCleanup(self.docker.stop)

    def prepare(self, port=18080, ttl=24):
        with demo.manager_root(self.root, create=True) as key:
            return demo.prepare(self.root, key, "benri-cms:local", port, ttl)

    def load(self, project_id):
        with demo.manager_root(self.root) as key:
            return demo.load_project(self.root, key, project_id)

    def rewrite_fixture(self, project_id, **updates):
        # A future trusted control service could sign a claim transition. The
        # current CLI has no claim/payment/promotion operation.
        with demo.manager_root(self.root) as key:
            metadata, folder = demo.load_project(self.root, key, project_id)
            metadata.update(updates)
            (folder / "project.json").write_bytes(demo.canonical(metadata))
            files = {name: demo.read_private(folder / name) for name in demo.SIGNED_FILES}
            (folder / ".integrity").write_bytes(demo.signature(key, files))

    def test_prepare_is_offline_with_unique_secrets_and_isolated_resources(self):
        first = self.prepare()
        second = self.prepare(18081)
        self.assertNotEqual(first["id"], second["id"])
        self.assertNotEqual(first["url"].split(":")[1], second["url"].split(":")[1])
        self.assertEqual(first["expires_at"] - first["created_at"], 86400)
        envs = []
        configs = []
        for metadata in [first, second]:
            folder = self.root / metadata["id"]
            self.assertEqual(folder.stat().st_mode & 0o777, 0o700)
            for name in demo.PROJECT_FILES:
                self.assertEqual((folder / name).stat().st_mode & 0o777, 0o600)
            envs.append((folder / ".env").read_text())
            config = json.loads((folder / "compose.json").read_text())
            postgres = config["services"]["postgres"]
            self.assertEqual(postgres["image"], "postgres:19-alpine")
            self.assertEqual(postgres["volumes"], ["postgres-data:/var/lib/postgresql"])
            configs.append(config)
            cms = config["services"]["cms"]
            self.assertEqual(cms["ports"], [f"127.0.0.1:{metadata['port']}:8080"])
            self.assertNotIn("ports", config["services"]["postgres"])
            self.assertTrue(config["networks"]["internal"]["internal"])
            self.assertTrue(cms["read_only"])
            self.assertEqual(cms["cap_drop"], ["ALL"])
            self.assertIn("no-new-privileges:true", cms["security_opt"])
            self.assertEqual(cms["environment"]["CMS_ALLOWED_ORIGINS"], metadata["url"])
        first_values = dict(line.split("=", 1) for line in envs[0].splitlines())
        second_values = dict(line.split("=", 1) for line in envs[1].splitlines())
        for name in first_values:
            self.assertNotEqual(first_values[name], second_values[name])
        for resource in ["postgres-data", "uploads"]:
            self.assertNotEqual(configs[0]["volumes"][resource]["name"], configs[1]["volumes"][resource]["name"])
        self.run.assert_not_called()

    def test_partial_prepare_never_blocks_other_projects_or_expiry(self):
        old = self.prepare(ttl=1)
        write = demo.write_private
        def interrupt(path, data):
            write(path, data)
            if path.name == 'compose.json':
                self.assertEqual(demo.project_ids(self.root), [old['id']])
                raise OSError('interrupted preparation')
        with patch.object(demo, 'write_private', side_effect=interrupt):
            with self.assertRaisesRegex(OSError, 'interrupted preparation'):
                self.prepare(18081)
        active = self.prepare(18081)
        with demo.manager_root(self.root) as key:
            with patch.object(demo.time, 'time', return_value=old['expires_at']):
                demo.expire(self.root, key, apply=True)
        self.assertEqual(demo.project_ids(self.root), [active['id']])

    def test_invalid_options_and_duplicate_port_are_rejected(self):
        self.prepare()
        with demo.manager_root(self.root) as key:
            for port, ttl, image in [(18080, 24, "benri:local"), (80, 24, "benri:local"),
                                     (18081, 0, "benri:local"), (18081, 169, "benri:local"),
                                     (18081, 24, "image\nCOMPOSE_FILE=evil"),
                                     (18081, float("nan"), "benri:local")]:
                with self.subTest(port=port, ttl=ttl, image=image):
                    with self.assertRaises(demo.DemoError):
                        demo.prepare(self.root, key, image, port, ttl)
        self.run.assert_not_called()

    def test_traversal_symlink_and_foreign_root_are_rejected(self):
        project = self.prepare()
        with demo.manager_root(self.root) as key:
            for identifier in ["../outside", "/tmp/outside", project["id"] + "/.."]:
                with self.assertRaises(demo.DemoError):
                    demo.load_project(self.root, key, identifier)
        linked = Path(self.temporary.name) / "linked-root"
        linked.symlink_to(self.root, target_is_directory=True)
        with self.assertRaises(demo.DemoError):
            with demo.manager_root(linked):
                pass
        foreign = Path(self.temporary.name) / "foreign"
        foreign.mkdir(mode=0o700)
        (foreign / "keep-me").write_text("unrelated")
        with self.assertRaises(demo.DemoError):
            with demo.manager_root(foreign, create=True):
                pass
        self.assertEqual((foreign / "keep-me").read_text(), "unrelated")

    def test_metadata_and_compose_tampering_fail_before_docker(self):
        project = self.prepare()
        folder = self.root / project["id"]
        for filename in ["project.json", "compose.json", ".env"]:
            with self.subTest(filename=filename):
                original = (folder / filename).read_bytes()
                (folder / filename).write_bytes(original + b" ")
                with self.assertRaises(demo.DemoError):
                    self.load(project["id"])
                (folder / filename).write_bytes(original)
        self.run.assert_not_called()

    def test_signed_postgres_17_demo_can_expire_but_cannot_start(self):
        project = self.prepare()
        folder = self.root / project["id"]
        with demo.manager_root(self.root) as key:
            config = json.loads((folder / "compose.json").read_bytes())
            postgres = config["services"]["postgres"]
            postgres["image"] = "postgres:17-alpine"
            postgres["volumes"] = ["postgres-data:/var/lib/postgresql/data"]
            (folder / "compose.json").write_bytes(demo.canonical(config))
            files = {name: demo.read_private(folder / name) for name in demo.SIGNED_FILES}
            (folder / ".integrity").write_bytes(demo.signature(key, files))
            with self.assertRaisesRegex(demo.DemoError, "PostgreSQL 17"):
                demo.start(self.root, key, project["id"])
            self.run.assert_not_called()
            with patch.object(demo.time, "time", return_value=project["expires_at"]):
                demo.expire(self.root, key, apply=True)
            self.assertFalse(folder.exists())

    def test_signed_metadata_cannot_redirect_cleanup_or_compose_mounts(self):
        project = self.prepare()
        folder = self.root / project["id"]
        with demo.manager_root(self.root) as key:
            original = (folder / "compose.json").read_bytes()
            config = json.loads(original)
            config["services"]["cms"]["volumes"] = ["/:/host"]
            (folder / "compose.json").write_bytes(demo.canonical(config))
            files = {name: demo.read_private(folder / name) for name in demo.SIGNED_FILES}
            (folder / ".integrity").write_bytes(demo.signature(key, files))
            with self.assertRaises(demo.DemoError):
                demo.expire(self.root, key, apply=True)
        self.run.assert_not_called()

    def test_symlink_or_extra_file_in_project_fails_closed(self):
        project = self.prepare()
        folder = self.root / project["id"]
        (folder / "extra").write_text("foreign")
        with self.assertRaises(demo.DemoError):
            self.load(project["id"])
        (folder / "extra").unlink()
        original = (folder / ".env").read_bytes()
        target = Path(self.temporary.name) / "secret"
        target.write_bytes(original)
        (folder / ".env").unlink()
        (folder / ".env").symlink_to(target)
        with self.assertRaises(OSError):
            self.load(project["id"])
        self.run.assert_not_called()

    def test_start_is_explicit_and_scoped_and_scrubs_compose_environment(self):
        project = self.prepare()
        folder = self.root / project["id"]
        with demo.manager_root(self.root) as key, patch.dict(os.environ, {
                "COMPOSE_FILE": "/tmp/evil.yml", "COMPOSE_PROJECT_NAME": "foreign",
                "POSTGRES_PASSWORD": "ambient-shared-password",
                "CMS_SETUP_TOKEN": "ambient-shared-setup-token"}):
            result = demo.start(self.root, key, project["id"])
        command = self.run.call_args.args[0]
        self.assertEqual(command[:4], ["docker", "compose", "--project-name", "benri-demo-" + project["id"]])
        self.assertIn(str(folder / "compose.json"), command)
        self.assertIn(str(folder / ".env"), command)
        self.assertEqual(command[-5:], ["up", "--detach", "--wait", "--wait-timeout", "180"])
        self.assertNotIn("shell", self.run.call_args.kwargs)
        self.assertNotIn("COMPOSE_FILE", self.run.call_args.kwargs["env"])
        self.assertNotIn("COMPOSE_PROJECT_NAME", self.run.call_args.kwargs["env"])
        self.assertNotIn("POSTGRES_PASSWORD", self.run.call_args.kwargs["env"])
        self.assertNotIn("CMS_SETUP_TOKEN", self.run.call_args.kwargs["env"])
        self.assertEqual(result["editor_url"], project["url"] + "/admin/")

    def test_nonfinite_ttl_cli_exits_cleanly_without_preparing_a_project(self):
        for value in ["nan", "inf", "-inf"]:
            with self.subTest(value=value), contextlib.redirect_stderr(io.StringIO()) as errors:
                self.assertEqual(demo.main([
                    "prepare", "--root", str(self.root), "--image", "benri:local",
                    "--port", "18080", "--ttl-hours=" + value]), 1)
                self.assertIn("TTL must be", errors.getvalue())
                self.assertNotIn("Traceback", errors.getvalue())
        self.assertEqual(demo.project_ids(self.root), [])
        self.run.assert_not_called()

    def test_expiry_dry_run_and_apply_are_scoped_to_expired_unclaimed_demos(self):
        expired = self.prepare(ttl=1)
        active = self.prepare(18081, ttl=48)
        protected = []
        for offset, state in enumerate(["claimed", "checkout_pending", "paid", "provisioning", "published", "suspended"]):
            project = self.prepare(18082 + offset, ttl=1)
            self.rewrite_fixture(project["id"], state=state)
            protected.append(project)
        foreign = self.root / "not-a-managed-project"
        foreign.mkdir()
        (foreign / "important").write_text("preserve")
        with patch.object(demo.time, "time", return_value=1800000000 + 7200), demo.manager_root(self.root) as key:
            self.assertEqual(demo.expire(self.root, key), [{"id": expired["id"], "action": "would_delete"}])
            self.run.assert_not_called()
            with self.assertRaises(demo.DemoError):
                demo.start(self.root, key, expired["id"])
            self.assertEqual(demo.expire(self.root, key, apply=True), [{"id": expired["id"], "action": "deleted"}])
        self.assertFalse((self.root / expired["id"]).exists())
        for project in [active, *protected]:
            self.assertTrue((self.root / project["id"]).is_dir())
        self.assertEqual((foreign / "important").read_text(), "preserve")
        self.assertEqual(self.run.call_count, 1)
        command = self.run.call_args.args[0]
        self.assertEqual(command[-5:], ["down", "--volumes", "--remove-orphans", "--timeout", "10"])
        self.assertIn("benri-demo-" + expired["id"], command)

    def test_failed_docker_cleanup_keeps_manifest_and_secrets_for_retry(self):
        expired = self.prepare(ttl=1)
        self.run.side_effect = subprocess.CalledProcessError(1, ["docker", "compose"])
        with patch.object(demo.time, "time", return_value=1800007200), demo.manager_root(self.root) as key:
            with self.assertRaises(subprocess.CalledProcessError):
                demo.expire(self.root, key, apply=True)
        self.load(expired["id"])

    def test_tampered_expired_metadata_aborts_entire_apply(self):
        first = self.prepare(ttl=1)
        second = self.prepare(18081, ttl=1)
        folder = self.root / second["id"]
        payload = json.loads((folder / "project.json").read_text())
        payload["id"] = "../../outside"
        (folder / "project.json").write_text(json.dumps(payload))
        with patch.object(demo.time, "time", return_value=1800007200), demo.manager_root(self.root) as key:
            with self.assertRaises(demo.DemoError):
                demo.expire(self.root, key, apply=True)
        self.assertTrue((self.root / first["id"]).exists())
        self.run.assert_not_called()

    def test_status_outputs_no_secrets_and_invalid_metadata_exits_cleanly(self):
        project = self.prepare()
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            self.assertEqual(demo.main(["status", "--root", str(self.root)]), 0)
        self.assertIn(project["id"], output.getvalue())
        self.assertNotIn("CMS_SETUP_TOKEN", output.getvalue())
        self.assertNotIn("POSTGRES_PASSWORD", output.getvalue())
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(demo.main(["start", "--root", str(self.root), "--id", "../foreign"]), 1)
        self.run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
