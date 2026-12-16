#!/usr/bin/env python3
"""Trial ownership/lifecycle/HTTP regressions; Docker is mocked."""
import importlib.util
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import build_opener, ProxyHandler, Request

SPEC = importlib.util.spec_from_file_location('trial', Path(__file__).resolve().parents[1] / 'app/trial/server.py')
trial = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(trial)


class TrialsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.queue = patch.object(trial.ThreadPoolExecutor, 'submit').start()
        self.addCleanup(patch.stopall)
        self.app = trial.Trials(Path(self.temp.name) / 'app', 'benri:test', capacity=2)
        self.addCleanup(lambda: self.app.close())
        self.docker = patch.object(trial.demo, 'docker_compose').start()

    def test_isolation_refresh_and_capacity(self):
        self.app.create('owner-a', 'en')
        first = self.app.row('owner-a')
        self.app.create('owner-a', 'en')
        self.assertEqual(self.app.row('owner-a'), first)
        self.app.create('owner-b', 'pl')
        other = self.app.row('owner-b')
        self.assertNotEqual(first['project'], other['project'])
        self.assertNotEqual(first['password'], other['password'])
        self.assertEqual(self.app.status('stranger')['state'], 'empty')
        self.assertNotIn('password', self.app.status('owner-a'))
        with self.assertRaises(trial.CapacityError):
            self.app.create('owner-c', 'en')
        self.assertEqual(self.queue.call_count, 2)

    def test_ready_never_returns_credentials(self):
        self.app.create('owner-a', 'en'); self.app.create('owner-b', 'en')
        with self.app.db() as connection:
            connection.execute("UPDATE trials SET state = 'ready'")
        first, other = self.app.status('owner-a'), self.app.status('owner-b')
        self.assertNotEqual(first['preview_url'], other['preview_url'])
        for result in (first, other):
            self.assertNotIn('password', result)
            self.assertNotIn('email', result)
        self.assertNotIn('password', self.app.status('stranger'))

    def test_retry_keeps_project_and_password(self):
        self.app.create('a', 'en'); first = self.app.row('a')
        with self.app.db() as connection:
            connection.execute("UPDATE trials SET state = 'failed'")
        self.app.create('a', 'pl')
        resumed = self.app.row('a')
        for name in ('project','password','expires','language'):
            self.assertEqual(first[name], resumed[name])
        self.assertEqual(resumed['state'], 'creating')

    def _legacy_trial(self, state):
        self.app.capacity = 1
        self.app.create('a', 'pl')
        old = self.app.row('a')
        demo = trial.demo
        with demo.manager_root(self.app.projects) as key:
            project, folder = demo.load_project(self.app.projects, key, old['project'])
            config = demo.compose_config(project)
            postgres = config['services']['postgres']
            postgres['image'] = 'postgres:17-alpine'
            postgres['volumes'] = ['postgres-data:/var/lib/postgresql/data']
            (folder / 'compose.json').write_bytes(demo.canonical(config))
            files = {name: demo.read_private(folder / name) for name in demo.SIGNED_FILES}
            (folder / '.integrity').write_bytes(demo.signature(key, files))
        with self.app.db() as connection:
            connection.execute('UPDATE trials SET state = ?', (state,))
        self.queue.reset_mock()
        return old, folder

    def _check_replacement(self, old, folder):
        self.docker.assert_called_once_with(folder, old['project'], ['down'])
        new = self.app.row('a')
        self.queue.assert_called_once_with(self.app.provision, 'a', new['project'])
        self.assertEqual((new['state'], new['language']), ('creating', 'pl'))
        self.assertNotEqual(new['project'], old['project'])
        self.assertNotEqual(new['password'], old['password'])
        with trial.demo.manager_root(self.app.projects) as key:
            project, _ = trial.demo.load_project(self.app.projects, key, new['project'], for_start=True)
            self.assertEqual(project['port'], self.app.first_port)
        with self.assertRaises(trial.CapacityError):
            self.app.create('b', 'en')
        with patch.object(trial.time, 'time', return_value=max(new['expires'], old['expires']) + 1):
            self.app.cleanup()
        self.assertEqual(trial.demo.project_ids(self.app.projects), [])

    def test_ready_legacy_restore_replaces_before_cms_start(self):
        old, folder = self._legacy_trial('ready')
        self.app.restore()
        self._check_replacement(old, folder)

    def test_failed_legacy_retry_replaces_before_database_or_starter(self):
        old, folder = self._legacy_trial('failed')
        self.app.create('a', 'en')
        self.queue.reset_mock()
        self.app.provision('a', old['project'])
        self._check_replacement(old, folder)

    def test_failed_owner_commit_reuses_signed_replacement_after_restart(self):
        old, folder = self._legacy_trial('ready')
        with self.app.db() as connection:
            connection.execute("""CREATE TRIGGER fail_transfer BEFORE UPDATE OF project ON trials
                BEGIN SELECT RAISE(ABORT, 'fixture'); END""")
        self.app.restore()
        self.assertEqual(self.app.row('a')['project'], old['project'])
        with self.app.db() as connection:
            target, = connection.execute('SELECT target FROM replacements').fetchone()
            connection.execute('DROP TRIGGER fail_transfer')
        signed = self.app.projects / target / '.integrity'
        before = signed.read_bytes()
        state = self.app.state
        self.app.close()
        self.app = trial.Trials(state, 'benri:test', capacity=1)
        self.queue.assert_called_once_with(self.app.provision, 'a', old['project'])
        self.app.provision('a', old['project'])
        self.assertEqual(self.app.row('a')['project'], target)
        self.assertEqual(signed.read_bytes(), before)
        self.assertTrue(folder.exists())
        with self.app.db() as connection:
            self.assertEqual(connection.execute('SELECT * FROM replacements').fetchall(), [])

    def _later_spare(self, expires):
        self.app.capacity = 2
        with patch.object(trial.time, 'time', return_value=expires - 100):
            self.app._prepare('warm:pl:test', 'pl')
        with self.app.db() as connection:
            connection.execute("UPDATE trials SET state='ready' WHERE owner='warm:pl:test'")
        self.queue.reset_mock()
        return self.app.row('warm:pl:test')

    def test_warm_claim_during_transfer_wins_and_unused_target_is_discarded(self):
        old, folder = self._legacy_trial('creating')
        spare = self._later_spare(old['expires'])
        prepare = trial.demo.prepare
        def competing_claim(*args, **kwargs):
            result = prepare(*args, **kwargs)
            with patch.object(trial.time, 'time', return_value=old['expires'] + 1):
                self.app.create('a', 'pl')
            return result
        with patch.object(trial.demo, 'prepare', side_effect=competing_claim):
            self.app.provision('a', old['project'])
        self.assertEqual(self.app.row('a'), dict(spare, owner='a'))
        self.assertCountEqual(trial.demo.project_ids(self.app.projects), [old['project'], spare['project']])
        self.docker.assert_called_once_with(folder, old['project'], ['down'])
        self.queue.assert_called_once_with(self.app.replenish)

    def test_restart_discards_unassigned_target_after_interrupted_claim(self):
        old, folder = self._legacy_trial('creating')
        spare = self._later_spare(old['expires'])
        prepare = trial.demo.prepare
        def crash_after_prepare(*args, **kwargs):
            prepare(*args, **kwargs)
            raise SystemExit()
        with patch.object(trial.demo, 'prepare', side_effect=crash_after_prepare):
            with self.assertRaises(SystemExit):
                self.app.provision('a', old['project'])
        self.assertEqual(len(trial.demo.project_ids(self.app.projects)), 3)
        state = self.app.state
        with patch.object(trial.time, 'time', return_value=old['expires'] + 1):
            self.app.create('a', 'pl')
            self.app.close()
            self.app = trial.Trials(state, 'benri:test', capacity=2)
        self.assertEqual(self.app.row('a'), dict(spare, owner='a'))
        self.assertCountEqual(trial.demo.project_ids(self.app.projects), [old['project'], spare['project']])
        self.docker.assert_called_once_with(folder, old['project'], ['down'])

    def test_delayed_replacement_job_cannot_start_claimed_workspace(self):
        self._legacy_trial('ready')
        self.app.restore()
        job, owner, project = self.queue.call_args.args
        expires = self.app.row('a')['expires']
        spare = self._later_spare(expires)
        self.docker.reset_mock()
        with patch.object(trial.time, 'time', return_value=expires + 1):
            self.app.create('a', 'pl')
            job(owner, project)
        self.docker.assert_not_called()
        self.assertEqual(self.app.row('a'), dict(spare, owner='a'))

    def test_inflight_failure_cannot_mark_new_claim_failed(self):
        self.app.create('a', 'en')
        old = self.app.row('a')
        spare = self._later_spare(old['expires'])
        def fail_after_claim(*args):
            with patch.object(trial.time, 'time', return_value=old['expires'] + 1):
                self.app.create('a', 'pl')
            raise RuntimeError('fixture')
        self.docker.side_effect = fail_after_claim
        self.app.provision('a', old['project'])
        self.assertEqual(self.app.row('a'), dict(spare, owner='a'))

    def test_expiry_erases_password_and_only_expired_project(self):
        self.app.create('a', 'en')
        with patch.object(trial.time, 'time', return_value=time.time() + 100):
            self.app.create('b', 'en')
        first = self.app.row('a'); other = self.app.row('b')
        with patch.object(trial.time, 'time', return_value=first['expires'] + 1):
            self.assertEqual(self.app.status('a')['state'], 'expired')
            self.assertNotIn('password', self.app.status('a'))
            self.app.cleanup()
        self.assertEqual(self.app.row('a')['password'], '')
        self.assertFalse((self.app.projects / first['project']).exists())
        self.assertTrue((self.app.projects / other['project']).exists())
        self.assertEqual(self.app.row('b')['state'], 'creating')
        self.assertEqual(self.docker.call_count, 1)

    def test_restart_resumes_and_preserves_owner(self):
        self.app.create('a', 'en'); before = self.app.row('a')
        state = self.app.state
        self.app.close()
        self.app = trial.Trials(state, 'benri:test', capacity=2)
        self.assertEqual(self.app.row('a'), before)
        self.assertEqual(self.queue.call_count, 2)

    def test_warm_claim_is_immediate_and_reuses_prepared_project(self):
        self.app._prepare('warm:en:fixture', 'en')
        before = self.app.row('warm:en:fixture')
        with self.app.db() as connection:
            connection.execute("UPDATE trials SET state = 'ready'")
        # A concurrent provisioner may hold both slow locks. Neither is needed
        # to bind and open an already prepared workspace.
        with patch.object(trial.demo, 'manager_root', side_effect=AssertionError('slow manager lock')):
            self.app.create('visitor', 'en')
            result = self.app.status('visitor')
        self.assertEqual(result['state'], 'ready')
        self.assertEqual(self.app.row('visitor')['project'], before['project'])
        self.assertIsNone(self.app.row('warm:en:fixture'))
        self.assertNotIn('password', result)

    def test_warm_pool_keeps_language_and_does_not_share_a_workspace(self):
        self.app._prepare('warm:pl:fixture', 'pl')
        with self.app.db() as connection:
            connection.execute("UPDATE trials SET state = 'ready'")
        self.app.create('english-visitor', 'en')
        self.assertEqual(self.app.row('english-visitor')['language'], 'en')
        self.assertIsNotNone(self.app.row('warm:pl:fixture'))
        self.app.create('polish-visitor', 'pl')
        self.assertNotEqual(self.app.row('english-visitor')['project'], self.app.row('polish-visitor')['project'])

    def test_warm_pool_is_bounded_and_prepares_both_languages(self):
        self.app.warm_per_language = 1
        self.app.replenish()
        self.assertEqual(self.queue.call_count, 2)
        self.app.replenish()
        self.assertEqual(self.queue.call_count, 2)
        with self.app.db() as connection:
            languages = connection.execute('SELECT DISTINCT language FROM trials').fetchall()
        self.assertEqual(set(languages), {('en',), ('pl',)})

    def test_handoff_requires_a_ready_unexpired_owner(self):
        for owner in ('unknown', 'creating'):
            if owner == 'creating':
                self.app.create(owner, 'en')
            with self.assertRaises(ValueError):
                self.app.enter(owner)

    def test_one_unrenderable_site_does_not_block_other_visitors_after_restart(self):
        self.app.create('a', 'en'); self.app.create('b', 'pl')
        with self.app.db() as connection:
            connection.execute("UPDATE trials SET state = 'ready'")
        with patch.object(self.app, 'forward'), patch.object(self.app, 'repair_links'), patch.object(self.app, 'warm_editor', side_effect=[RuntimeError('fixture'), None]):
            self.app.restore()
        self.assertEqual(self.app.row('a')['state'], 'failed')
        self.assertEqual(self.app.row('b')['state'], 'ready')
        self.assertTrue((self.app.projects / self.app.row('a')['project']).exists())

    def test_editor_client_accepts_empty_successful_save_responses(self):
        self.app.create('a', 'en')
        row=self.app.row('a')
        project=json.loads((self.app.projects / row['project'] / 'project.json').read_text())
        with patch.object(trial, 'build_opener') as build:
            opener=build.return_value
            opener.open.return_value.__enter__.return_value.read.side_effect=[b'{"csrf_token":"fixture"}',b'']
            api,csrf=self.app._client(row,project)
            self.assertIsNone(api('/api/pages/home', {'layout':{}}, csrf, method='PUT'))
            self.assertEqual(opener.open.call_args.args[0].get_method(),'PUT')

    def test_only_one_service_can_open_state(self):
        with self.assertRaises(ValueError):
            trial.Trials(self.app.state, 'benri:test')

    def test_http_origin_host_and_owner_cookie(self):
        server = trial.ThreadingHTTPServer(('127.0.0.1', 0), trial.Handler)
        server.origin = f'http://app.benri.localhost:{server.server_port}'
        server.trials = self.app
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close); self.addCleanup(server.shutdown)
        opener = build_opener(ProxyHandler({}))
        base = f'http://127.0.0.1:{server.server_port}'
        host = server.origin.removeprefix('http://')
        with opener.open(Request(base + '/api/trial', headers={'Host':host})) as response:
            self.assertEqual(json.load(response)['state'], 'empty')
            cookie = response.headers['Set-Cookie']
            self.assertIn('HttpOnly', cookie); self.assertIn('SameSite=Strict', cookie)
            self.assertNotIn('Domain=', cookie)
        for headers in ({'Host':host}, {'Host':'evil.test','Origin':server.origin}, {'Host':host,'Origin':'http://evil.test'}):
            with self.assertRaises(HTTPError) as error:
                opener.open(Request(base + '/api/trial', data=b'{"language":"en"}', headers={**headers,'Content-Type':'application/json'}))
            self.assertEqual(error.exception.code, 403)
        with opener.open(Request(base + '/api/trial', data=b'{"language":"en"}', headers={'Host':host,'Origin':server.origin,'Content-Type':'application/json','Cookie':cookie.split(';')[0]})) as response:
            self.assertEqual(json.load(response)['state'], 'creating')
        self.assertEqual(self.queue.call_count, 1)


class LaunchListTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.app=trial.Trials(Path(self.temp.name)/'app','benri:test')
        self.addCleanup(self.app.close)

    def entries(self):
        with self.app.db() as connection:
            return connection.execute('SELECT email,language,consent_version FROM launch_waitlist').fetchall()

    def test_explicit_consent_is_persisted_and_duplicates_do_not_create_more_signups(self):
        signup={'email':'  Person@Example.test ', 'language':'pl', 'consent':True}
        self.app.launch_list.subscribe(signup,'local')
        self.app.launch_list.subscribe({**signup,'email':'person@example.test'},'local')
        self.assertEqual(self.entries(),[('person@example.test','pl','cloud-launch-v1')])
        self.app.launch_list=trial.waitlist.LaunchList(self.app.db)
        self.assertEqual(self.entries(),[('person@example.test','pl','cloud-launch-v1')])
        self.assertEqual(self.app.status('someone')['state'],'empty')
        self.assertEqual((self.app.state/'trials.sqlite3').stat().st_mode&0o077,0)

    @patch.object(trial.waitlist.http.client, 'HTTPSConnection')
    def test_brevo_backfill_retries_and_persists_success(self, https):
        client = https.return_value
        stop = threading.Event()
        launch = self.app.launch_list
        launch.subscribe(dict(email='a@example.test', language='pl', consent=True), 'local')

        def attributes():
            return Mock(status=200, read=Mock(return_value=b'{"attributes":[{"name":"BENRI_LANGUAGE","type":"text"}]}'))

        client.getresponse.side_effect = [
            Mock(status=200, read=Mock(return_value=b'{"attributes":[]}')),
            attributes(), Mock(status=429),
            attributes(), Mock(status=201),
            attributes(), Mock(status=204)]
        launch.sync_pending('fake', 3, stop)
        self.assertEqual(client.request.call_count, 1)
        launch.sync_pending('fake', 3, stop)
        launch.sync_pending('fake', 3, stop)
        method, path, body, headers = client.request.call_args.args
        self.assertEqual((method, path, headers['api-key']), ('POST', '/v3/contacts', 'fake'))
        self.assertEqual(json.loads(body), dict(email='a@example.test', listIds=[3],
                         attributes={'BENRI_LANGUAGE':'pl'}, updateEnabled=True))
        launch = trial.waitlist.LaunchList(self.app.db)
        launch.sync_pending('fake', 3, stop)
        self.assertEqual(client.request.call_count, 5)
        launch.subscribe(dict(email='b@example.test', language='en', consent=True), 'local')
        launch.sync_pending('fake', 3, stop)
        launch.sync_pending('fake', 3, stop)
        self.assertEqual(client.request.call_count, 7)
        self.assertEqual(json.loads(client.request.call_args.args[2])['attributes'], {'BENRI_LANGUAGE':'en'})

    def test_invalid_emails_and_missing_consent_are_not_stored(self):
        for body in ({'email':'bad','language':'en','consent':True},
                     {'email':'person@example.test','language':'en','consent':False},
                     {'email':'person@example.test','language':'en','consent':1},
                     {'email':'person@example.test','language':'fr','consent':True}):
            with self.assertRaises(trial.waitlist.InvalidSignup):
                self.app.launch_list.subscribe(body,'local')
        self.assertEqual(self.entries(),[])

    def test_signups_are_rate_limited(self):
        for _ in range(10):
            self.app.launch_list.subscribe({'email':'person@example.test','language':'en','consent':True},'local')
        with self.assertRaises(trial.waitlist.SignupLimit):
            self.app.launch_list.subscribe({'email':'other@example.test','language':'en','consent':True},'local')
        self.assertEqual(len(self.entries()),1)

    def test_http_signup_is_public_only_to_known_demo_origins_and_does_not_list_emails(self):
        with patch.object(trial.ThreadPoolExecutor,'submit'):
            self.app.create('visitor','en')
        row=self.app.row('visitor')
        with self.app.db() as connection:
            connection.execute("UPDATE trials SET state='ready'")
        project=json.loads((self.app.projects/row['project']/'project.json').read_text())
        server=trial.ThreadingHTTPServer(('127.0.0.1',0),trial.Handler)
        server.origin=f'http://app.benri.localhost:{server.server_port}'
        server.trials=self.app
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close);self.addCleanup(server.shutdown)
        opener=build_opener(ProxyHandler({}))
        base=f'http://127.0.0.1:{server.server_port}'
        headers={'Host':server.origin.removeprefix('http://'),'Origin':project['url'],'Content-Type':'application/json'}
        with opener.open(Request(base+'/api/waitlist',method='OPTIONS',headers=headers)) as response:
            self.assertEqual(response.status,204)
            self.assertEqual(response.headers['Access-Control-Allow-Origin'],project['url'])
        body=json.dumps({'email':'person@example.test','language':'en','consent':True}).encode()
        with opener.open(Request(base+'/api/waitlist',data=body,headers=headers)) as response:
            self.assertEqual(json.load(response),{'ok':True})
            self.assertNotIn('Set-Cookie',response.headers)
            self.assertEqual(response.headers['Access-Control-Allow-Origin'],project['url'])
        with self.assertRaises(HTTPError) as error:
            opener.open(Request(base+'/api/waitlist',data=body,headers={**headers,'Origin':'https://unknown.example'}))
        self.assertEqual(error.exception.code,403)
        with self.assertRaises(HTTPError) as error:
            opener.open(Request(base+'/api/waitlist',headers={'Host':headers['Host']}))
        self.assertEqual(error.exception.code,404)
        self.assertEqual(len(self.entries()),1)


class WebsiteLinkTests(unittest.TestCase):
    def test_repairs_known_links_and_preserves_authored_content(self):
        saved = {'title':'My own title', 'text':'My words', 'links':[
            trial.links.SELF_HOST_SOURCE, 'https://docs.benri.com/api/#requests',
            'https://docs.benri.com.example/custom', 'https://github.com/Moranapps/cms',
            'https://my-site.test/custom', 'https://app.benri.com']}
        updated = trial.links.repair_links(saved, 'http://docs.benri.localhost:8181', 'http://app.benri.localhost:8182')
        self.assertEqual(updated['title'],saved['title']); self.assertEqual(updated['text'],saved['text'])
        self.assertEqual(updated['links'][:2], ['http://docs.benri.localhost:8181/self-hosting/', 'http://docs.benri.localhost:8181/api/#requests'])
        self.assertEqual(updated['links'][2:5],saved['links'][2:5])
        self.assertEqual(updated['links'][5],'http://app.benri.localhost:8182')

    def test_demo_screenshot_links_are_localized_and_idempotent(self):
        original = '<figure class="benri-showcase"><img src="' + trial.links.DEMO_IMAGE + '" alt="Editor"></figure>'
        result = trial.links.repair_links(original, 'http://docs.localhost', 'http://app.localhost', 'pl')
        self.assertIn('href="http://app.localhost"', result)
        self.assertIn('aria-label="Wypróbuj edytor BenriCMS"', result)
        self.assertEqual(trial.links.repair_links(result, 'http://docs.localhost', 'http://app.localhost', 'pl'),result)
        custom='<figure><img src="/my-photo.png"></figure>'
        self.assertEqual(trial.links.repair_links(custom, 'http://docs.localhost', 'http://app.localhost'),custom)
        legacy='<section class="benri-showcase"><figure class="benri-example"><p>Illustration</p></figure></section>'
        updated=trial.links.repair_links(legacy,'http://docs.localhost','http://app.localhost')
        self.assertIn('benri-editor-demo',updated)
        custom_legacy=legacy.replace('<figure','<a href="https://my-site.test"><figure').replace('</figure>','</figure></a>')
        self.assertEqual(trial.links.repair_links(custom_legacy,'http://docs.localhost','http://app.localhost'),custom_legacy)
        self.assertEqual(trial.links.repair_links(updated,'http://docs.localhost','http://app.localhost'),updated)
        authored='<figure class="benri-showcase"><a href="https://my-site.test"><img src="' + trial.links.DEMO_IMAGE + '"></a></figure>'
        self.assertEqual(trial.links.repair_links(authored, 'http://docs.localhost', 'http://app.localhost'), authored)

    def test_starters_send_self_hosting_to_docs_and_link_the_demo_image(self):
        root=Path(__file__).resolve().parents[1]
        for language in ('en','pl'):
            starter=json.loads((root / f'themes/benri/templates/home-{language}.json').read_text())
            self.assertNotIn(trial.links.SELF_HOST_SOURCE,json.dumps(starter))
            hero=starter['layout']['root']['children'][0]['data']
            self.assertEqual(hero['secondary_button_url'],'https://docs.benri.com/self-hosting/')
            self.assertEqual(json.dumps(starter).count('benri-editor-demo'),1)


if __name__ == '__main__':
    unittest.main()
