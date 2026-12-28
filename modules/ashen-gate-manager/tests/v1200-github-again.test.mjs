// 0.120.0: Pull and Back up world are GitHub only again (GitLab was the service from 0.118.0 to 0.119.0).
// Mocked settings and a mocked fetch; synthetic data only. Proves logic and markup, not the live Forge window.
// The GitHub read path is in v600-pack-pull / v602-pull-fixes, the write path in v860-world-backup.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as gh from '../scripts/pack-pull.js';
import * as bk from '../scripts/world-backup.js';
import {validateConfig, tokenProblem} from '../scripts/pack-paths.js';
import {migrateRepo, CAMPAIGN_REPO, OLD_GITLAB_PROJECT} from '../scripts/repo-names.js';
import {pullView} from '../scripts/pull-view.js';
import {settingsView, exportView} from '../scripts/backup-view.js';
import {readGmSetupForm} from '../scripts/gm-setup.js';
import {BACKUP_TITLE} from '../scripts/backup-view.js';

const MODULE_VERSION = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const GM = {isGM: true}, PLAYER = {isGM: false};
const GH_TOKEN = 'github_pat_TESTTOKEN0123456789abcdef';
const GL_TOKEN = 'glpat-TESTGITLAB0123456789abcd';
const BK_TOKEN = 'github_pat_TESTBACKUP0123456789abcdef';
const REPO = 'robbmcgaw/ashen-gate-supplement', GITLAB_NAME = 'ashen-gate-group/ashen-gate-supplement';
const mkStore = (init = {}) => { const data = {githubToken: GH_TOKEN, gitlabToken: GL_TOKEN, githubConfig: {}, githubPullState: {}, ...init}; return {data, get: k => data[k], set: async (k, v) => { data[k] = v; }}; };
const bkStore = (init = {}) => { const data = {backupToken: BK_TOKEN, backupTokenGitlab: GL_TOKEN, backupConfig: {repo: 'owner/priv', branch: 'world-backup'}, backupLast: {}, ...init}; return {data, get: k => data[k], set: async (k, v) => { data[k] = v; }}; };
const res = (status, body) => ({ok: status < 300, status, headers: {get: () => null}, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), json: async () => body});

test('settings: a repository is owner/name; a GitLab subgroup path or a web address is refused', () => {
  assert.equal(validateConfig({repo: REPO, branch: 'main', paths: 'campaign/content-packs'}).ok, true);
  for (const bad of ['group/sub/project', 'https://github.com/owner/repo', 'https://gitlab.com/group/project', 'owner', 'owner/repo.git/x'])
    assert.equal(validateConfig({repo: bad, branch: 'main', paths: 'a'}).ok, false, bad);
  assert.match(validateConfig({repo: 'group/sub/project', branch: 'main', paths: 'a'}).message, /owner\/name/);
});

test('the campaign repository saved under its GitLab name reads as its GitHub home, for Pull and for Back up', async () => {
  assert.equal(OLD_GITLAB_PROJECT, GITLAB_NAME); assert.equal(CAMPAIGN_REPO, REPO);
  assert.equal(migrateRepo(GITLAB_NAME), REPO); assert.equal(migrateRepo(` ${GITLAB_NAME} `), REPO);
  assert.equal(migrateRepo('owner/other'), 'owner/other'); assert.equal(migrateRepo(''), ''); assert.equal(migrateRepo(null), '');
  const store = mkStore({githubConfig: {repo: GITLAB_NAME, branch: 'main', paths: ['campaign/content-packs']}});
  assert.deepEqual(gh.loadConfig(GM, {store}).config, {repo: REPO, branch: 'main', paths: ['campaign/content-packs']});
  assert.deepEqual(gh.loadConfig(GM, {store: mkStore({githubConfig: null})}).config, {repo: '', branch: 'main', paths: []}, 'nothing saved is not an error');
  const b = bkStore({backupConfig: {repo: GITLAB_NAME, branch: 'world-backup'}});
  assert.equal(bk.loadBackupConfig(GM, {store: b}).config.repo, REPO);
  assert.equal(bk.loadBackupConfig(GM, {store: bkStore({backupConfig: {}})}).config.repo, REPO, 'the default backup repository');
  const saved = await bk.saveBackupSettings(GM, {store: b, input: {repo: GITLAB_NAME, branch: 'world-backup', token: ''}});
  assert.equal(saved.ok, true, saved.message);
  assert.deepEqual(b.data.backupConfig, {repo: REPO, branch: 'world-backup'}, 'saved under the GitHub name');
});

test('a pull remembered from GitLab does not count as a GitHub pull', () => {
  const store = mkStore({githubPullState: {[`gitlab:${REPO}@main`]: {commit: 'c'.repeat(40), at: 'x', packs: {p: {label: 'P', files: {}}}}}});
  assert.equal(gh.lastPull(GM, {store, config: {repo: REPO, branch: 'main'}}).last, null);
});

test('a GitLab token left on the device is cleared once, by a GM only, and is never used or sent', async () => {
  const store = mkStore({githubToken: ''});
  assert.equal(gh.tokenStatus(GM, {store}).saved, false, 'the GitLab token does not count as a saved token');
  const calls = [];
  const r = await gh.findPacks(GM, {store, fetch: async (url, opts) => { calls.push({url, opts}); return res(200, {}); }, config: {repo: REPO, branch: 'main', paths: ['a']}});
  assert.equal(r.ok, false); assert.equal(r.kind, 'token'); assert.equal(calls.length, 0, 'nothing is requested without a GitHub token');
  assert.equal((await gh.clearOldGitlabToken(PLAYER, {store})).ok, false);
  assert.equal(store.data.gitlabToken, GL_TOKEN, 'a player clears nothing');
  assert.equal((await gh.clearOldGitlabToken(GM, {store})).cleared, true);
  assert.equal(store.data.gitlabToken, '');
  assert.equal((await gh.clearOldGitlabToken(GM, {store})).cleared, false, 'nothing left to clear');

  const full = mkStore();
  await gh.clearOldGitlabToken(GM, {store: full});
  assert.equal(full.data.githubToken, GH_TOKEN, 'the GitHub token is untouched');

  const b = bkStore({backupToken: ''});
  assert.equal(bk.backupTokenStatus(GM, {store: b}).saved, false, 'the GitLab write token does not count');
  assert.equal((await bk.clearOldGitlabBackupToken(PLAYER, {store: b})).ok, false);
  assert.equal(b.data.backupTokenGitlab, GL_TOKEN);
  assert.equal((await bk.clearOldGitlabBackupToken(GM, {store: b})).cleared, true);
  assert.equal(b.data.backupTokenGitlab, '');
  assert.equal((await bk.clearOldGitlabBackupToken(GM, {store: b})).cleared, false);
  const keep = bkStore();
  await bk.clearOldGitlabBackupToken(GM, {store: keep});
  assert.equal(keep.data.backupToken, BK_TOKEN, 'the GitHub write token is untouched');
});

test('the token goes to api.github.com only, as a Bearer header, and the GitLab token is in no request', async () => {
  const calls = [];
  const fetch = async (url, opts) => { calls.push({url, opts}); return res(404, {}); };
  await gh.findPacks(GM, {store: mkStore(), fetch, config: {repo: 'owner/repo', branch: 'main', paths: ['a']}});
  await gh.verifyToken(GM, {fetch, token: GH_TOKEN, config: {repo: 'owner/repo', branch: 'main', paths: ['a']}});
  assert.ok(calls.length >= 2);
  for (const c of calls) {
    assert.ok(c.url.startsWith('https://api.github.com/'), c.url);
    assert.equal(c.opts.headers.Authorization, `Bearer ${GH_TOKEN}`);
    assert.equal(c.opts.credentials, 'omit');
    assert.ok(!JSON.stringify(c).includes(GL_TOKEN));
  }
});

test('token text: a GitLab-style token with a dot is refused as text, in GitHub words', () => {
  assert.equal(tokenProblem(GH_TOKEN), '');
  assert.match(tokenProblem('glpat-abc.def.0123456789abcdef'), /GitHub token never has/);
  assert.match(tokenProblem(''), /exactly as GitHub showed it/);
});

test('screens: GitHub only; once a repository and token are saved the settings fold into one line', () => {
  const fresh = pullView({draft: {repo: '', branch: 'main', paths: ''}, token: {saved: false}, packs: [], configured: false});
  assert.match(fresh, /Pull from GitHub/); assert.match(fresh, /Repository \(owner\/name\)/); assert.match(fresh, /Contents set to Read-only/);
  assert.doesNotMatch(fresh, /GitLab|group\/project|read_api|data-ag-gh-field="host"|data-ag-action="gh-edit"/);
  assert.doesNotMatch(fresh, /data-ag-action="gh-pull"/, 'no Pull button before packs are found');
  const ready = pullView({draft: {repo: REPO, branch: 'main', paths: 'packs/main'}, token: {saved: true, masked: '••••abcd'}, packs: [], configured: true, editing: false});
  assert.match(ready, /<strong>robbmcgaw\/ashen-gate-supplement<\/strong> · main · packs\/main/);
  assert.match(ready, /data-ag-action="gh-edit"/); assert.match(ready, /Change settings/);
  assert.doesNotMatch(ready, /id="agm-gh-repo"|data-ag-action="gh-save"/, 'the fields are folded away');
  assert.ok(ready.indexOf('gh-check') < ready.indexOf('gh-find'), 'Check for updates comes first');
  const editing = pullView({draft: {repo: REPO, branch: 'main', paths: 'packs/main'}, token: {saved: true, masked: '••••abcd'}, packs: [], configured: true, editing: true});
  assert.match(editing, /id="agm-gh-repo"/); assert.match(editing, /data-ag-action="gh-edit-cancel"/);

  const setup = settingsView({repo: REPO, branch: 'world-backup', token: {saved: false}});
  assert.match(setup, /Backup repository \(owner\/name\)/); assert.match(setup, /Contents set to Read and write/);
  assert.doesNotMatch(setup, /data-ag-setup-backup-host|GitLab|api scope|Developer role/);
  const exp = exportView({target: {repo: REPO, branch: 'world-backup'}, message: {tone: 'ok', text: 'Done.', url: 'https://github.com/o/r/commit/x'}});
  assert.ok(exp.includes(BACKUP_TITLE)); assert.match(exp, /fa-github/); assert.match(exp, /View the commit on GitHub/);
  assert.doesNotMatch(exp, /GitLab|fa-gitlab/);
  const els = {'[data-ag-setup-backup-repo]': {value: REPO}, '[data-ag-setup-backup-branch]': {value: 'bk'}, '[data-ag-setup-backup-token]': {value: ''}};
  assert.deepEqual(readGmSetupForm({querySelector: s => els[s] ?? null, querySelectorAll: () => []}).backup, {repo: REPO, branch: 'bk', token: ''});
});

test('wiring: both tokens and the two cleared GitLab tokens are client scope; nothing the GM reads says GitLab', () => {
  const main = fs.readFileSync(new URL('../scripts/main.js', import.meta.url), 'utf8');
  for (const key of ['github.PULL_SETTINGS.token', 'backup.BACKUP_SETTINGS.token', 'github.PULL_SETTINGS.oldGitlabToken', 'backup.BACKUP_SETTINGS.oldGitlabToken'])
    assert.match(main, new RegExp(`${key.replaceAll('.', '\\.')},\\{[^}]*scope:"client"`));
  assert.equal(gh.PULL_SETTINGS.token, 'githubToken'); assert.equal(gh.PULL_SETTINGS.oldGitlabToken, 'gitlabToken');
  assert.equal(bk.BACKUP_SETTINGS.token, 'backupToken'); assert.equal(bk.BACKUP_SETTINGS.oldGitlabToken, 'backupTokenGitlab');
  assert.match(main, /clearOldGitlabToken\(game\.user,\{store\}\);void backup\.clearOldGitlabBackupToken\(game\.user,\{store\}\)/);
  assert.match(main, /case "gh-edit"/); assert.match(main, /case "gh-edit-cancel"/);
  assert.match(main, /helpSec\('Pull from GitHub'/); assert.ok(main.includes("'<strong>'+BACKUP_TITLE+':</strong>"));
  // Every mention of GitLab left in the runtime scripts is the one-time clean-up of 0.120.0 (comments, setting ids and helper names).
  const dir = new URL('../scripts/', import.meta.url);
  for (const name of fs.readdirSync(dir).filter(n => /\.m?js$/.test(n))) {
    const left = fs.readFileSync(new URL(name, dir), 'utf8').split('\n').filter(l => /gitlab/i.test(l))
      .filter(l => !/oldGitlabToken|clearOldGitlab|OLD_GITLAB_PROJECT|^\s*(\/\/|\/?\*)|\/\*\*.*\*\/\s*$/.test(l));
    assert.deepEqual(left, [], `${name} still tells the GM about GitLab`);
  }
  assert.ok(!fs.existsSync(new URL('gitlab-paths.js', dir)));
});

test('the module installs and updates from GitHub', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(m.version, MODULE_VERSION);
  assert.equal(m.url, 'https://github.com/robbmcgaw/ashen-gate-foundry');
  assert.equal(m.manifest, 'https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-manager/module.json');
  assert.equal(m.download, `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/releases/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`);
  assert.doesNotMatch(JSON.stringify(m), /gitlab/i);
});
