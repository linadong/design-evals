// The only way to publish Design Evals (https://evals.linadong.design, Vercel project `design-evals`).
// Siblings: Mira/portfolio-site/scripts/release.mjs and Mira/07-exercise/uigen/scripts/release.mjs (StateLab); keep the three in step.
//
//   npm run release:check   Copy origin/main, run the build check and tests, print what would change live. Deploys nothing.
//   npm run release         Same, then deploy, verify, and put it live. Only after Lina approves the change list.
//
// Why: deploys used to upload whatever was in the local folder (12-17 live went out 16 minutes before
// its commit). This script:
//   1. uploads only a clean copy of origin/main (pushed commits): no local edits, no .env files;
//   2. reads /version.json on the live site and refuses unless origin/main already contains the live commit;
//   3. holds a lock so two sessions cannot release at the same time;
//   4. deploys without the domain (Vercel builds it with the Production env vars), checks the version and
//      that the API sees its model key, re-checks the live site, then promotes and confirms the live version.
//
// Options: --by "<who>"  name of the session releasing (shown in the lock and version.json)
//          --live-commit <sha>  only when the live site has no /version.json yet (first release with this script)
//          --ref <commit>  check mode only: test against a commit that is not pushed yet
//          --skip-checks  skip the build check and tests (not for normal releases)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';

const SITE = 'https://evals.linadong.design';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const flag = name => args.includes(name);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const DEPLOY = flag('--deploy');
const BY = opt('--by') || process.env.RELEASE_BY || `${os.userInfo().username} pid ${process.pid}`;

const sh = (cmd, cmdArgs, o = {}) => execFileSync(cmd, cmdArgs, {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20, ...o}).trim();
const git = (...a) => sh('git', a);
// Vercel CLI writes part of its output to stderr; keep both.
function vc(cmdArgs, cwd) {
  const r = spawnSync('vercel', cmdArgs, {cwd, encoding: 'utf8', maxBuffer: 64 << 20});
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  if (r.status !== 0) stop(`vercel ${cmdArgs[0]} 失败：\n${out.trim().split('\n').slice(-15).join('\n')}`);
  return out;
}
const say = s => console.log(s);
class Stop extends Error {}
const stop = msg => { throw new Stop(msg); };

// Files that change what runs live. Everything else (tests, notes, this script) is listed separately.
const isDeployed = p => !/^(tests\/|README\.md$|CLAUDE\.md$|AGENTS\.md$|\.gitignore$|\.env\.example$|scripts\/release\.mjs$)/.test(p);

function curl(url, extra = []) {
  for (let attempt = 1; ; attempt++) {
    const r = spawnSync('curl', ['-sS', '--max-time', '30', '-w', '\n%{http_code}', ...extra, url], {encoding: 'utf8'});
    if (r.status === 0) { const out = r.stdout; const i = out.lastIndexOf('\n'); return {code: out.slice(i + 1).trim(), body: out.slice(0, i)}; }
    if (attempt >= 3) stop(`连不上 ${url}（${(r.stderr || '').trim()}）。网络/代理正常后再试。`);
    spawnSync('sleep', ['3']);
  }
}
function liveVersion() {
  const r = curl(`${SITE}/version.json?nocache=${Date.now()}`);
  if (r.code === '404') return null;
  if (r.code !== '200') stop(`读取线上 /version.json 返回 HTTP ${r.code}`);
  try { return JSON.parse(r.body); } catch { stop('线上 /version.json 不是有效 JSON'); }
}

// ---- lock (shared by every checkout of this repo on this Mac) ----
const lockDir = path.join(path.resolve(root, git('rev-parse', '--git-common-dir')), 'release.lock');
let haveLock = false;
function takeLock() {
  try { fs.mkdirSync(lockDir); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let info = {}; try { info = JSON.parse(fs.readFileSync(path.join(lockDir, 'info.json'), 'utf8')); } catch {}
    const ageMin = info.startedAt ? (Date.now() - Date.parse(info.startedAt)) / 60000 : Infinity;
    let alive = false; try { if (info.pid) { process.kill(info.pid, 0); alive = true; } } catch {}
    if (alive || ageMin < 30) stop(`另一个发布正在进行：${info.by || '未知'}，开始于 ${info.startedAt || '未知'}。等它结束（或确认它已中断、超过 30 分钟）再发布。锁：${lockDir}`);
    say(`⚠ 发现过期的发布锁（${info.by || '未知'}，${Math.round(ageMin)} 分钟前，进程已不在），接管。`);
    fs.rmSync(lockDir, {recursive: true, force: true}); fs.mkdirSync(lockDir);
  }
  fs.writeFileSync(path.join(lockDir, 'info.json'), JSON.stringify({by: BY, pid: process.pid, startedAt: new Date().toISOString()}, null, 2));
  haveLock = true;
}
const dropLock = () => { if (haveLock) { fs.rmSync(lockDir, {recursive: true, force: true}); haveLock = false; } };

let work;
const cleanup = () => { dropLock(); if (work) fs.rmSync(work, {recursive: true, force: true}); };
process.on('SIGINT', () => { cleanup(); process.exit(130); });

try {
  say(DEPLOY ? '== 发布 Design Evals（evals.linadong.design）==' : '== Design Evals 发布前检查（不会部署）==');
  if (!fs.existsSync(path.join(root, '.vercel/project.json'))) stop('缺少 .vercel/project.json（Vercel 项目链接）。');
  if (DEPLOY) takeLock();
  else if (fs.existsSync(lockDir)) say('⚠ 有一个发布锁存在，可能另一个会话正在发布。');

  // 1. What would go out: origin/main, nothing else.
  sh('git', ['fetch', '--quiet', 'origin', 'main'], {stdio: ['ignore', 'pipe', 'inherit']});
  // --ref is for testing this script against an unpushed commit; a real release always uses origin/main.
  if (DEPLOY && opt('--ref')) stop('--ref 只能用于检查，发布只能用 origin/main。');
  const target = git('rev-parse', `${opt('--ref') || 'origin/main'}^{commit}`);
  const unpushed = git('rev-list', '--count', 'origin/main..HEAD');
  const dirty = git('status', '--porcelain').split('\n').filter(Boolean).filter(l => !l.endsWith('.claude/'));
  say(`要发布的版本：${opt('--ref') || 'origin/main'} ${target.slice(0, 7)}  ${git('log', '-1', '--format=%s', target)}`);
  if (unpushed !== '0') say(`⚠ 本地有 ${unpushed} 个提交还没推送到 GitHub，它们不会被发布。要发布就先 git push。`);
  if (dirty.length) say(`⚠ 本地有 ${dirty.length} 个未提交的改动，它们不会被发布。`);

  // 2. What is live, and is it contained in the target?
  const live = liveVersion();
  let liveCommit = live?.commit;
  if (!liveCommit) {
    liveCommit = opt('--live-commit');
    if (!liveCommit) stop('线上还没有 /version.json（这个脚本之前的发布方式）。确认线上对应哪个提交后，加 --live-commit <提交> 再运行。');
    say(`线上没有 /version.json，按 --live-commit 认定线上为 ${liveCommit}。`);
    liveCommit = git('rev-parse', `${liveCommit}^{commit}`);
  } else say(`线上版本：${liveCommit.slice(0, 7)}（${live.builtAt || '?'} 由 ${live.by || '?'} 发布）`);
  try { git('cat-file', '-e', `${liveCommit}^{commit}`); } catch { stop(`线上的提交 ${liveCommit.slice(0, 7)} 不在本仓库里。有人从别处发布过，先把那份代码合进 main 再发布。`); }
  if (spawnSync('git', ['merge-base', '--is-ancestor', liveCommit, target], {cwd: root}).status !== 0)
    stop(`origin/main 不包含线上版本 ${liveCommit.slice(0, 7)}。现在发布会把线上的改动撤掉。先把线上那个提交合进 main 并推送。`);
  if (liveCommit === target) { say('线上已经是这个版本，没有要发布的。'); process.exitCode = 0; throw new Stop(''); }

  // 3. The change list Lina approves.
  const changed = git('diff', '--name-status', '--no-renames', liveCommit, target).split('\n').filter(Boolean).map(l => l.split('\t'));
  const site = changed.filter(([, p]) => isDeployed(p)), other = changed.length - site.length;
  say(`\n线上 → 新版本的提交（${git('rev-list', '--count', `${liveCommit}..${target}`)} 个）：`);
  say(git('log', '--format=  %h %ad %s', '--date=short', `${liveCommit}..${target}`));
  say(`\n线上会变的文件（${site.length} 个）：`);
  const kind = {A: '新增', M: '修改', D: '删除'};
  for (const [s, p] of site) say(`  ${kind[s[0]] || s}  ${p}`);
  if (other) say(`（另有 ${other} 个不影响线上的文件改动：测试、说明等）`);
  if (!site.length) say('  （没有。线上内容不变，只更新 /version.json。）');

  // 4. Build from a clean copy of origin/main.
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'design-evals-release-'));
  sh('/bin/sh', ['-c', `git archive ${target} | tar -x -C "${work}"`]);
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(work, 'node_modules'));
  fs.mkdirSync(path.join(work, '.vercel')); fs.copyFileSync(path.join(root, '.vercel/project.json'), path.join(work, '.vercel/project.json'));
  say(`\n准备发布包（来自 ${opt('--ref') || 'origin/main'} 的干净副本）…`);
  fs.writeFileSync(path.join(work, 'public/version.json'), JSON.stringify({commit: target, builtAt: new Date().toISOString(), by: BY}, null, 2) + '\n');
  if (!flag('--skip-checks')) {
    for (const c of ['build', 'check']) {
      say(`运行 npm run ${c} …`);
      // No local .env in the copy, and none from this shell: the checks run without keys.
      const r = spawnSync('npm', ['run', '-s', c], {cwd: work, encoding: 'utf8', env: {PATH: process.env.PATH, HOME: process.env.HOME}});
      if (r.status !== 0) stop(`npm run ${c} 没通过：\n${(r.stdout + r.stderr).trim().split('\n').slice(-15).join('\n')}`);
    }
  }
  fs.unlinkSync(path.join(work, 'node_modules')); // Vercel installs its own from package-lock.json
  say('检查通过。');

  if (!DEPLOY) { say(`\n这是检查，没有部署。Lina 同意上面的改动后，运行：npm run release -- --by "<会话名>"${live ? '' : ' --live-commit ' + liveCommit.slice(0, 7)}`); throw new Stop(''); }

  // 5. Deploy without the domain, verify, re-check live, promote, verify live.
  const before = vc(['inspect', 'evals.linadong.design'], work).match(/\bid\s+(dpl_\w+)/)?.[1] || '?';
  say(`\n部署中（先不上线）… 当前线上部署 ${before}`);
  const out = vc(['deploy', '--prod', '--skip-domain', '--yes'], work);
  const url = out.match(/https:\/\/[^\s]+\.vercel\.app/g)?.pop() || stop(`没读到部署地址：\n${out}`);
  const got = vc(['curl', '/version.json', '--deployment', url, '--yes'], work);
  const stamped = JSON.parse(got.slice(got.indexOf('{'), got.lastIndexOf('}') + 1)).commit;
  if (stamped !== target) stop(`新部署 ${url} 的版本号是 ${stamped}，不是 ${target}。没有上线。`);
  const status = vc(['curl', '/api/design-evals/status', '--deployment', url, '--yes'], work);
  if (!/"aiConfigured"\s*:\s*true/.test(status)) stop(`新部署 ${url} 的接口没有读到模型配置（/api/design-evals/status）。没有上线。`);
  const nowLive = liveVersion()?.commit || (live ? null : liveCommit); // first release: still no version.json = unchanged
  if (nowLive !== liveCommit) stop(`部署期间线上版本变了（${String(nowLive).slice(0, 7)}）。没有上线，重新运行检查。`);
  say(`新部署核对通过（版本号、接口）：${url}。上线中…`);
  vc(['promote', url, '--yes'], work);
  let ok = false;
  for (let i = 0; i < 12 && !ok; i++) { ok = liveVersion()?.commit === target; if (!ok) spawnSync('sleep', ['5']); }
  if (!ok) stop(`已 promote，但 60 秒内线上 /version.json 还不是 ${target.slice(0, 7)}。去 Vercel 看一下。回滚：vercel promote ${before}`);
  const line = `${new Date().toISOString()}  ${target.slice(0, 7)}  ${url}  by ${BY}  (rollback: vercel promote ${before})`;
  fs.appendFileSync(path.join(path.dirname(lockDir), 'release-history.log'), line + '\n');
  say(`\n✓ 已上线：${SITE} 现在是 ${target.slice(0, 7)}。\n  回滚：vercel promote ${before}\n  记得在 CHANGELOG.md 记一笔。`);
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  if (e.message) { console.error(`\n✗ ${e.message}\n没有发布。`); process.exitCode = 1; }
} finally { cleanup(); }
