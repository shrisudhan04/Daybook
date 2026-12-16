// Puts the Onedesk panel for Excel online: builds it (vite.addin.config.js) and pushes dist-addin/ to the main branch
// under excel/. GitHub Pages already serves main (its README is the site's front page), so the panel is at
// https://shrisudhan04.github.io/Daybook/excel/ and the front page stays as it is.
const BRANCH = 'main';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = (cmd, args, cwd) =>
  cmd === 'npm' ? execFileSync(`npm ${args.join(' ')}`, { cwd, stdio: 'inherit', shell: true }) : execFileSync(cmd, args, { cwd, stdio: 'inherit' });
const out = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim();

run('npm', ['run', 'addin:build']);
const dir = mkdtempSync(join(tmpdir(), 'onedesk-pages-'));
try {
  const remote = out('git', ['remote', 'get-url', 'origin']);
  run('git', ['clone', '--quiet', '--depth', '1', '--branch', BRANCH, remote, dir]);
  rmSync(join(dir, 'excel'), { recursive: true, force: true });
  cpSync('dist-addin', join(dir, 'excel'), { recursive: true });
  run('git', ['add', '-A'], dir);
  const version = JSON.parse(execFileSync('node', ['-p', 'JSON.stringify(require("./package.json").version)'], { encoding: 'utf8' }));
  if (out('git', ['status', '--porcelain'], dir)) {
    run('git', ['commit', '--quiet', '-m', `Excel panel ${version}`], dir);
    run('git', ['push', '--quiet', 'origin', BRANCH], dir);
    console.log(`Put the Excel panel ${version} online.`);
  } else console.log('The Excel panel online is already this one.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
