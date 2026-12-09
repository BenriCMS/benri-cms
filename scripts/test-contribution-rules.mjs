import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkBranch,
  checkMessage,
  checkPush,
} from './check-contribution-rules.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const validator = join(root, 'scripts/check-contribution-rules.mjs');
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};
for (const name of [
  'CI',
  'HUSKY',
  'NODE_ENV',
  'NODE_TEST_CONTEXT',
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_EDITOR',
])
  delete env[name];

function run(cwd, command, args, extra = {}) {
  // File-backed output works in restricted environments where nested Node
  // processes cannot initialize pipe handles. It also retains hook diagnostics.
  const logs = mkdtempSync(join(root, '.local/hook-output-'));
  const out = openSync(join(logs, 'out'), 'w');
  const err = openSync(join(logs, 'err'), 'w');
  try {
    const result = spawnSync(command, args, {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', out, err],
      ...extra,
    });
    return {
      ...result,
      stdout: readFileSync(join(logs, 'out'), 'utf8'),
      stderr: readFileSync(join(logs, 'err'), 'utf8'),
    };
  } finally {
    closeSync(out);
    closeSync(err);
    rmSync(logs, { recursive: true, force: true });
  }
}
function ok(result) {
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return result.stdout.trim();
}
function fails(result, pattern) {
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(result.stderr + result.stdout, pattern);
}
function fixture(t) {
  mkdirSync(join(root, '.local'), { recursive: true });
  const dir = mkdtempSync(join(root, '.local/hook-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  ok(run(dir, 'git', ['init', '-b', 'main']));
  ok(run(dir, 'git', ['config', 'user.name', 'Fixture']));
  ok(run(dir, 'git', ['config', 'user.email', 'fixture@example.test']));
  ok(
    run(dir, 'git', [
      '-c',
      'core.hooksPath=/dev/null',
      'commit',
      '--allow-empty',
      '-m',
      'chore: initialize fixture',
    ])
  );
  cpSync(join(root, '.husky'), join(dir, '.husky'), {
    recursive: true,
    filter: (path) => !path.includes('/.husky/_'),
  });
  mkdirSync(join(dir, 'scripts'));
  cpSync(validator, join(dir, 'scripts/check-contribution-rules.mjs'));
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(
    join(root, 'node_modules/husky'),
    join(dir, 'node_modules/husky')
  );
  ok(run(dir, 'node', ['.husky/install.mjs']));
  assert.equal(
    ok(run(dir, 'git', ['config', '--get', 'core.hooksPath'])),
    '.husky/_'
  );
  return dir;
}
function commit(dir, file, message, args = []) {
  writeFileSync(join(dir, file), `${message}\n`);
  ok(run(dir, 'git', ['add', file]));
  return run(dir, 'git', [...args, 'commit', '-m', message]);
}
function prEvent(dir, branch, title = 'fix: improve fixture') {
  return {
    pull_request: {
      title,
      base: { ref: 'main', sha: ok(run(dir, 'git', ['rev-parse', 'main'])) },
      head: { ref: branch, sha: ok(run(dir, 'git', ['rev-parse', 'HEAD'])) },
    },
  };
}
function checkCI(dir, event) {
  const path = join(dir, 'event.json');
  writeFileSync(path, JSON.stringify(event));
  return run(dir, 'node', [validator, 'ci'], {
    env: { ...env, GITHUB_EVENT_PATH: path },
  });
}

test('documented types, scopes, breaking changes and Polish bodies are accepted', () => {
  for (const message of [
    'fix: repair account links',
    'feat(builder)!: change the contract\n\nUzasadnienie zmiany.\n\nBREAKING CHANGE: new contract',
    'docs: document port 5432 and issue #2',
    'revert(core): restore the previous behavior',
  ])
    checkMessage(message);
  for (const branch of [
    'feat/new-block',
    'fix/issue-2',
    'docs/local-setup',
    'ci/contribution-rules',
  ])
    checkBranch(branch);
});

test('reject informal headers, fixups, empty descriptions, and missing body separator', () => {
  for (const message of [
    'Update readme',
    'fixup! fix: account links',
    'fix: ',
    'fix: links\nbody',
    'feature: add a block',
  ]) {
    assert.throws(() => checkMessage(message));
  }
});

test('emoji prohibition covers subjects, bodies, flags and keycaps without rejecting digits', () => {
  for (const emoji of ['🚀', '🇵🇱', '1️⃣', '#️⃣', '🏽']) {
    assert.throws(() => checkMessage(`fix: repair links ${emoji}`), /Emojis/);
    assert.throws(
      () => checkMessage(`fix: repair links\n\nDetails ${emoji}`),
      /Emojis/
    );
  }
  checkMessage('fix: handle #123 with port 5432');
});

test('pre-push checks every remote destination, including SHA pushes and deletions', () => {
  for (const zeros of ['0'.repeat(40), '0'.repeat(64)]) {
    const update = `refs/heads/fix/links ${'a'.repeat(40)} refs/heads/fix/links ${zeros}\n`;
    checkPush(update);
    assert.throws(
      () =>
        checkPush(update + `HEAD ${'a'.repeat(40)} refs/heads/main ${zeros}\n`),
      /Direct pushes/
    );
    assert.throws(
      () => checkPush(`(delete) ${zeros} refs/heads/main ${'a'.repeat(40)}`),
      /Direct pushes/
    );
    checkPush(`(delete) ${zeros} refs/heads/fix/links ${'a'.repeat(40)}`);
  }
  assert.throws(
    () =>
      checkPush(`HEAD ${'a'.repeat(40)} refs/heads/random ${'0'.repeat(40)}`),
    /contribution branch/
  );
});

test('real pre-commit blocks main, detached HEAD and invalid branches before writing commits', (t) => {
  const dir = fixture(t);
  const initial = ok(run(dir, 'git', ['rev-parse', 'HEAD']));
  fails(
    run(dir, 'git', ['commit', '--allow-empty', '-m', 'docs: test']),
    /contribution branch/
  );
  ok(run(dir, 'git', ['switch', '-c', 'random']));
  fails(
    run(dir, 'git', ['commit', '--allow-empty', '-m', 'docs: test']),
    /contribution branch/
  );
  ok(run(dir, 'git', ['checkout', '--detach']));
  fails(
    run(dir, 'git', ['commit', '--allow-empty', '-m', 'docs: test']),
    /detached HEAD/
  );
  assert.equal(ok(run(dir, 'git', ['rev-parse', 'HEAD'])), initial);
});

test('real commit-msg rejects invalid subjects and comment-looking emoji bodies; amend works', (t) => {
  const dir = fixture(t);
  ok(run(dir, 'git', ['switch', '-c', 'fix/links']));
  fails(commit(dir, 'links', 'Update links'), /Conventional Commit/);
  fails(
    commit(dir, 'links', 'fix: improve links\n\n# Secret emoji 🚀'),
    /Emojis/
  );
  fails(
    commit(
      dir,
      'links',
      'fix: improve links\n\n# ------------------------ >8 ------------------------\nHidden emoji 🚀'
    ),
    /Emojis/
  );
  ok(commit(dir, 'links', 'fix: improve links\n\nPreserve the query string.'));
  ok(
    run(dir, 'git', [
      'commit',
      '--amend',
      '-m',
      'fix(core): preserve account query strings',
    ])
  );
});

test('real push permits feature branches but blocks differently named sources pushed to main', (t) => {
  const dir = fixture(t);
  const remote = join(dir, 'remote.git');
  ok(run(dir, 'git', ['init', '--bare', remote]));
  ok(run(dir, 'git', ['remote', 'add', 'origin', remote]));
  ok(
    run(dir, 'git', [
      '-c',
      'core.hooksPath=/dev/null',
      'push',
      'origin',
      'main',
    ])
  );
  const initial = ok(run(dir, 'git', ['rev-parse', 'HEAD']));
  ok(run(dir, 'git', ['switch', '-c', 'fix/links']));
  ok(commit(dir, 'links', 'fix: improve links'));
  ok(run(dir, 'git', ['push', 'origin', 'HEAD:refs/heads/fix/links']));
  fails(
    run(dir, 'git', ['push', 'origin', 'HEAD:refs/heads/main']),
    /Direct pushes/
  );
  assert.equal(
    ok(run(dir, 'git', ['--git-dir', remote, 'rev-parse', 'main'])),
    initial
  );
  fails(
    run(dir, 'git', ['push', 'origin', '--delete', 'main']),
    /Direct pushes/
  );
  ok(run(dir, 'git', ['push', 'origin', '--delete', 'fix/links']));
});

test('normal merges and rebase replay with amend hooks remain usable', (t) => {
  const dir = fixture(t);
  ok(run(dir, 'git', ['switch', '-c', 'fix/links']));
  ok(commit(dir, 'links', 'fix: improve links'));
  ok(run(dir, 'git', ['switch', 'main']));
  ok(
    commit(dir, 'upstream', 'docs: update upstream', [
      '-c',
      'core.hooksPath=/dev/null',
    ])
  );
  ok(run(dir, 'git', ['switch', 'fix/links']));
  ok(
    run(dir, 'git', [
      'rebase',
      '--exec',
      'git commit --amend --no-edit',
      'main',
    ])
  );
  ok(run(dir, 'git', ['switch', 'main']));
  ok(
    commit(dir, 'other', 'docs: update another guide', [
      '-c',
      'core.hooksPath=/dev/null',
    ])
  );
  ok(run(dir, 'git', ['switch', 'fix/links']));
  ok(run(dir, 'git', ['merge', '--no-ff', '--no-edit', 'main']));
  ok(checkCI(dir, prEvent(dir, 'fix/links')));
});

test('PR CI catches bypassed commits, invalid branches and edited titles without executing title text', (t) => {
  const dir = fixture(t);
  ok(run(dir, 'git', ['switch', '-c', 'fix/links']));
  ok(commit(dir, 'links', 'fix: improve links'));
  ok(checkCI(dir, prEvent(dir, 'fix/links')));
  fails(checkCI(dir, prEvent(dir, 'random')), /contribution branch/);
  fails(
    checkCI(dir, prEvent(dir, 'fix/links', 'Update links')),
    /Conventional Commit/
  );
  // Shell-like contributor text is data, never shell source.
  ok(checkCI(dir, prEvent(dir, 'fix/links', 'fix: $(touch injected-file)')));
  assert.equal(existsSync(join(dir, 'injected-file')), false);
  ok(
    commit(dir, 'bypass', 'Merge pretend', ['-c', 'core.hooksPath=/dev/null'])
  );
  fails(
    checkCI(dir, prEvent(dir, 'fix/links')),
    /Commit .*Conventional Commit/
  );
});

test('installer skips CI, production, explicit opt-out, and source archives without changing parent Git config', (t) => {
  const dir = fixture(t);
  for (const extra of [
    { CI: 'true' },
    { NODE_ENV: 'production' },
    { HUSKY: '0' },
  ]) {
    ok(run(dir, 'git', ['config', 'core.hooksPath', 'existing-hooks']));
    ok(run(dir, 'node', ['.husky/install.mjs'], { env: { ...env, ...extra } }));
    assert.equal(
      ok(run(dir, 'git', ['config', '--get', 'core.hooksPath'])),
      'existing-hooks'
    );
  }
  const archive = join(dir, 'archive');
  mkdirSync(archive);
  cpSync(join(root, '.husky/install.mjs'), join(archive, 'install.mjs'));
  ok(run(archive, 'node', ['install.mjs']));
  assert.equal(
    ok(run(dir, 'git', ['config', '--get', 'core.hooksPath'])),
    'existing-hooks'
  );
});
