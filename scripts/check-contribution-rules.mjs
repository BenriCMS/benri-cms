import { existsSync, readFileSync, writeSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const types = [
  'feat',
  'fix',
  'docs',
  'refactor',
  'test',
  'perf',
  'build',
  'ci',
  'style',
  'chore',
  'revert',
];
const branchPattern = new RegExp(
  `^(${types.join('|')})/[a-z0-9]+(?:-[a-z0-9]+)*$`
);
const headerPattern = new RegExp(
  `^(${types.join('|')})(?:\\([^()\\s]+\\))?!?: \\S.*$`
);
// Unlike the Emoji property, Extended_Pictographic does not match plain digits.
const emojiPattern =
  /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[#*0-9]\uFE0F?\u20E3/u;

function git(...args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

export function checkBranch(branch) {
  if (!branchPattern.test(branch)) {
    throw new Error(
      `Branch "${branch || '(detached HEAD)'}" is not a contribution branch. ` +
        `Use <type>/<lowercase-kebab-description>, for example fix/recovery-link. ` +
        `Types: ${types.join(', ')}. Create a branch from main; open a PR against main.`
    );
  }
}

export function checkMessage(message, { merge = false } = {}) {
  const text = message.replace(/\r\n/g, '\n').trimEnd();
  if (emojiPattern.test(text))
    throw new Error(
      'Emojis are not allowed anywhere in commit messages or PR titles.'
    );
  const [header, second] = text.split('\n');
  if (!merge && !headerPattern.test(header)) {
    throw new Error(
      'Use a Conventional Commit: type(optional-scope): description, ' +
        'or type(scope)!: description for a breaking change. Example: fix(core): preserve uploaded image references.'
    );
  }
  if (!merge && second?.trim())
    throw new Error('Separate the commit header and body with a blank line.');
}

export function checkPush(input) {
  for (const line of input.trim().split('\n').filter(Boolean)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length !== 4) throw new Error('Malformed pre-push update.');
    const [localRef, , remoteRef] = parts;
    if (remoteRef === 'refs/heads/main') {
      throw new Error(
        'Direct pushes to main (including deletion) are blocked on every remote. Push a contribution branch and open a PR.'
      );
    }
    if (remoteRef.startsWith('refs/heads/')) {
      checkBranch(remoteRef.slice('refs/heads/'.length));
      // Git uses (delete) for branch deletion. Deleting a feature branch is OK.
      if (localRef.startsWith('refs/heads/'))
        checkBranch(localRef.slice('refs/heads/'.length));
    }
  }
}

function gitState(name) {
  return existsSync(git('rev-parse', '--git-path', name));
}

function checkCurrentBranch() {
  const branch = git('branch', '--show-current');
  // Git temporarily detaches HEAD while replaying commits during a rebase.
  if (!branch && (gitState('rebase-merge') || gitState('rebase-apply'))) return;
  checkBranch(branch);
}

export function checkPullRequest(event) {
  const pr = event.pull_request;
  if (!pr) throw new Error('Expected a pull_request event.');
  if (pr.base.ref !== 'main')
    throw new Error('Contributor pull requests must target main.');
  checkBranch(pr.head.ref);
  checkMessage(pr.title);
  for (const sha of [pr.base.sha, pr.head.sha]) {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha))
      throw new Error('Invalid pull request revision.');
  }
  const commits = git('rev-list', `${pr.base.sha}..${pr.head.sha}`)
    .split('\n')
    .filter(Boolean);
  for (const sha of commits) {
    const parents = git('show', '-s', '--format=%P', sha)
      .split(' ')
      .filter(Boolean);
    try {
      checkMessage(git('show', '-s', '--format=%B', sha), {
        merge: parents.length > 1,
      });
    } catch (error) {
      throw new Error(`Commit ${sha.slice(0, 12)}: ${error.message}`);
    }
  }
}

function main([mode, file]) {
  switch (mode) {
    case 'branch':
      checkCurrentBranch();
      break;
    case 'commit': {
      if (!file) throw new Error('A commit-message file is required.');
      // Match Git's cleanup of editor comments and verbose diff/scissors output.
      let text = readFileSync(file, 'utf8');
      const scissors =
        /^# ------------------------ >8 ------------------------.*$/m.exec(
          text
        );
      if (scissors && process.env.GIT_EDITOR !== ':')
        text = text.slice(0, scissors.index);
      // -m/-F commits retain comment-looking body lines by default. Git sets
      // GIT_EDITOR=: when no editor is opened; do not hide those lines here.
      if (process.env.GIT_EDITOR !== ':') {
        text = execFileSync('git', ['stripspace', '--strip-comments'], {
          input: text,
          encoding: 'utf8',
        });
      }
      checkMessage(text, { merge: gitState('MERGE_HEAD') });
      break;
    }
    case 'push':
      checkPush(readFileSync(0, 'utf8'));
      break;
    case 'ci': {
      if (!process.env.GITHUB_EVENT_PATH)
        throw new Error('GITHUB_EVENT_PATH is required.');
      checkPullRequest(
        JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
      );
      break;
    }
    default:
      throw new Error(
        'Usage: check-contribution-rules.mjs branch | commit <file> | push | ci'
      );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    writeSync(2, `Contribution rules: ${error.message}\n`);
    process.exitCode = 1;
  }
}
