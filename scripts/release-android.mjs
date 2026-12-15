#!/usr/bin/env node
/**
 * Builds the signed Android app and publishes it as a GitHub release, where the phone app finds
 * it (Settings > About Daybook, and the check when Daybook opens).
 *
 *   npm version patch --no-git-tag-version     (or minor/major: the new version number)
 *   git commit -am "Daybook 1.2.3" && git push
 *   npm run release:android -- --notes "What changed"
 *
 * Options: --notes "text", --notes-file path, --no-publish (build only).
 * Needs the release key (scripts/android-release-key.ps1) and, to publish, the GitHub CLI
 * signed in once with `gh auth login`.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ASSET = 'Daybook-android.apk';
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1] ?? '';
};
const publish = !args.includes('--no-publish');

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32', ...options });
  if (result.status !== 0) fail(`${command} ${commandArgs.join(' ')} failed.`);
}

function quiet(command, commandArgs) {
  // gh and git are real programs: no shell, so nothing in the arguments is reinterpreted.
  return spawnSync(command, commandArgs, { cwd: ROOT, encoding: 'utf8' });
}

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const tag = `v${version}`;
const signing = process.env.DAYBOOK_SIGNING || join(homedir(), '.daybook', 'signing.properties');
if (!existsSync(signing)) fail(`No release key found at ${signing}.\nCreate it once with: powershell -ExecutionPolicy Bypass -File scripts\\android-release-key.ps1`);

let notes = flag('--notes');
const notesFile = flag('--notes-file');
if (notesFile) notes = readFileSync(notesFile, 'utf8');

if (publish) {
  if (quiet('gh', ['--version']).status !== 0) fail('The GitHub CLI is needed to publish: winget install GitHub.cli, then gh auth login.');
  if (quiet('gh', ['auth', 'status']).status !== 0) fail('Sign the GitHub CLI in once with: gh auth login');
  if (quiet('gh', ['release', 'view', tag]).status === 0) fail(`${tag} is already published. Raise the version first: npm version patch --no-git-tag-version`);
  if (quiet('git', ['status', '--porcelain']).stdout.trim()) fail('Commit your changes first, so the release matches what is in git.');
  const branch = quiet('git', ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim();
  const ahead = quiet('git', ['rev-list', '--count', `origin/${branch}..HEAD`]);
  if (ahead.status !== 0 || ahead.stdout.trim() !== '0') fail(`Push ${branch} first, so the release points at a commit GitHub has.`);
  if (!notes) fail('Say what changed: --notes "..." or --notes-file path');
}

console.log(`Building Onedesk ${version} for Android…`);
run('npx', ['vite', 'build']);
run('npx', ['cap', 'sync', 'android']);
run(`"${join(ROOT, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')}"`, ['assembleRelease', '-q'], { cwd: join(ROOT, 'android') });

const built = join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(built)) fail('The signed app was not built (only an unsigned one?). Check the release key.');
mkdirSync(join(ROOT, 'release'), { recursive: true });
const apk = join(ROOT, 'release', ASSET);
copyFileSync(built, apk);
console.log(`Signed app: ${apk}`);

if (!publish) process.exit(0);

const files = [apk];
const windows = join(ROOT, 'release', `Onedesk Setup ${version}.exe`);
if (existsSync(windows)) files.push(windows);
const commit = quiet('git', ['rev-parse', 'HEAD']).stdout.trim();
// The notes go through a file, so quotes, % signs and new lines arrive as written.
const notesPath = join(tmpdir(), `daybook-notes-${version}.md`);
writeFileSync(notesPath, notes);
const created = spawnSync('gh', ['release', 'create', tag, ...files, '--title', `Onedesk ${version}`, '--notes-file', notesPath, '--target', commit], { cwd: ROOT, stdio: 'inherit' });
rmSync(notesPath, { force: true });
if (created.status !== 0) fail('gh release create failed.');
console.log(`Published ${tag}. Phones with Onedesk will offer it the next time it opens.`);
