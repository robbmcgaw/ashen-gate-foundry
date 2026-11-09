// 0.116.0: Pull from GitLab and Back up world to GitLab (the only service since 0.118.0). A fake GitLab answers the REST calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as gh from '../scripts/pack-pull.js';
import * as bk from '../scripts/world-backup.js';
import {validateConfig, tokenProblem} from '../scripts/pack-paths.js';
import {parseGitlabRepo, gitBlobSha, mapGitlabError, migrateRepo} from '../scripts/gitlab-paths.js';
import {pullView as githubView} from '../scripts/pull-view.js';
import {settingsView, exportView} from '../scripts/backup-view.js';
import {readGmSetupForm} from '../scripts/gm-setup.js';

const GM = {isGM: true}, PLAYER = {isGM: false};
const GL_TOKEN = 'glpat-TESTGITLAB0123456789abcd';
const GH_TOKEN = 'github_pat_TESTTOKEN0123456789abcdef';
const C1 = 'c'.repeat(40);
const sha = n => String(n).padStart(40, '0');
const API = 'https://gitlab.com/api/v4';
const PROJECT = 'ashen-gate-group/ashen-gate-supplement';
const ENC = encodeURIComponent(PROJECT);
const CFG = {repo: PROJECT, branch: 'main', paths: ['packs/main']};
const mkStore = (init = {}) => { const data = {githubToken: GH_TOKEN, gitlabToken: GL_TOKEN, githubConfig: {}, githubPullState: {}, ...init}; return {data, get: k => data[k], set: async (k, v) => { data[k] = v; }}; };
const item = id => JSON.stringify({manifest: {schema_version: 'ag-foundry-import/0.2', package_id: 'PKG-TEST'}, records: [{id, entity_type: 'Item', name: `[TEST] ${id}`}]});
const MANIFEST = JSON.stringify({schema: 'ag-alpha-manifest/1', name: 'Main pack', ordered_files: ['L02_b.json', './sub/L01_a.json', '../shared/L03_c.json']});
const PACK = () => ({
  'packs/main/pack-manifest.json': MANIFEST,
  'packs/main/L02_b.json': item('MAT-B'), 'packs/main/sub/L01_a.json': item('MAT-A'), 'packs/shared/L03_c.json': item('MAT-C')
});
const res = (status, body, headers = {}) => ({ok: status < 300, status, headers: {get: k => headers[k.toLowerCase()] ?? null},
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), json: async () => (typeof body === 'string' ? JSON.parse(body) : body)});

/** A fake GitLab for Pull: files {path: body}; the tree is served `perPage` entries a page with X-Next-Page. */
function fakeGitlab(files, {commit = C1, perPage = 2, fail = {}, filler = 0} = {}) {
  const calls = [], blobs = new Map(), tree = [];
  let n = 1;
  for (const [path, body] of Object.entries(files)) { const s = sha(n++); blobs.set(s, body); tree.push({id: s, name: path.split('/').pop(), type: 'blob', path, mode: '100644'}); }
  for (let i = 0; i < filler; i++) tree.push({id: sha(9000 + i), type: 'blob', path: `other/f${i}.md`});
  tree.push({id: sha(8888), type: 'tree', path: 'packs'});
  const fetch = async (url, opts) => {
    calls.push({url, opts});
    const u = new URL(url), p = u.pathname;
    for (const [frag, r] of Object.entries(fail)) if (p.includes(frag)) return res(...r);
    if (!p.startsWith(`/api/v4/projects/${ENC}`)) return res(404, {});
    const rest = p.slice(`/api/v4/projects/${ENC}`.length);
    if (rest === '') return res(200, {id: 1, path_with_namespace: PROJECT, visibility: 'private', default_branch: 'main'});
    let m = /^\/repository\/branches\/(.+)$/.exec(rest);
    if (m) return decodeURIComponent(m[1]) === 'main' ? res(200, {name: 'main', commit: {id: commit}}) : res(404, {});
    if (rest === '/repository/tree') {
      const page = Number(u.searchParams.get('page') || 1), start = (page - 1) * perPage, slice = tree.slice(start, start + perPage);
      return res(200, slice, start + perPage < tree.length ? {'x-next-page': String(page + 1)} : {'x-next-page': ''});
    }
    m = /^\/repository\/blobs\/([0-9a-f]{40})\/raw$/.exec(rest);
    if (m) return blobs.has(m[1]) ? res(200, blobs.get(m[1])) : res(404, {});
    return res(404, {});
  };
  return {fetch, calls, tree};
}

test('settings: GitLab projects (with subgroups) are accepted, web addresses refused; the old GitHub name reads as the GitLab project', () => {
  assert.equal(parseGitlabRepo('group/sub/project').ok, true);
  for (const bad of ['', 'project', 'https://gitlab.com/a/b', 'a/b.git', 'a /b', 'a/../b']) assert.equal(parseGitlabRepo(bad).ok, false, bad);
  assert.deepEqual(validateConfig({...CFG, paths: 'packs/main'}).config, CFG);
  assert.deepEqual(validateConfig({repo: 'owner/repo', branch: 'main', paths: 'a'}).config, {repo: 'owner/repo', branch: 'main', paths: ['a']});
  assert.equal(migrateRepo('robbmcgaw/ashen-gate-supplement'), PROJECT);
  assert.equal(migrateRepo('group/other'), 'group/other');
  assert.deepEqual(gh.loadConfig(GM, {store: mkStore({githubConfig: {repo: 'robbmcgaw/ashen-gate-supplement', branch: 'main', paths: ['packs/main']}})}).config, CFG);
  assert.equal(tokenProblem('glpat-abcdefghijklmnop.01.qrstuvwx', 'gitlab'), '');
  assert.notEqual(tokenProblem('••••••••abcd', 'gitlab'), '');
});

test('find and pull: every page of the file list is read, files are read by blob id at one commit, packs resolve', async () => {
  const g = fakeGitlab(PACK(), {perPage: 2, filler: 5});
  const found = await gh.findPacks(GM, {store: mkStore(), fetch: g.fetch, config: CFG});
  assert.equal(found.ok, true, found.message);
  assert.equal(found.commit, C1);
  assert.deepEqual(found.packs.map(p => p.label), ['Main pack']);
  assert.deepEqual(found.packs[0].files.map(f => f.path), ['packs/main/L02_b.json', 'packs/main/sub/L01_a.json', 'packs/shared/L03_c.json']);
  const pages = g.calls.filter(c => c.url.includes('/repository/tree')).map(c => new URL(c.url).searchParams.get('page'));
  assert.deepEqual(pages, ['1', '2', '3', '4', '5'], 'all pages listed (10 entries, 2 a page)');
  assert.ok(g.calls.filter(c => c.url.includes('/repository/tree')).every(c => new URL(c.url).searchParams.get('ref') === C1), 'listed at the commit, not the branch');
  const pulled = await gh.pullPacks(GM, {store: mkStore(), fetch: g.fetch, config: CFG, manifestPaths: ['packs/main/pack-manifest.json']});
  assert.equal(pulled.ok, true, pulled.message);
  assert.deepEqual(pulled.files.map(f => f.path), ['packs/main/L02_b.json', 'packs/main/sub/L01_a.json', 'packs/shared/L03_c.json']);
  assert.equal(pulled.files[0].body, item('MAT-B'));
  const synced = gh.syncFiles(GM, {files: pulled.files});
  assert.equal(synced.files[0].size, new TextEncoder().encode(item('MAT-B')).length, 'size comes from the body when GitLab lists none');
});

test('the GitLab token goes only to gitlab.com/api/v4, as a Bearer header; an old GitHub token is never sent', async () => {
  const g = fakeGitlab(PACK());
  await gh.pullPacks(GM, {store: mkStore(), fetch: g.fetch, config: CFG, manifestPaths: ['packs/main/pack-manifest.json']});
  assert.ok(g.calls.length > 3);
  for (const c of g.calls) {
    assert.ok(c.url.startsWith(`${API}/`), c.url);
    assert.equal(c.opts.headers.Authorization, `Bearer ${GL_TOKEN}`);
    assert.equal(c.opts.credentials, 'omit');
    assert.ok(!JSON.stringify(c.opts).includes(GH_TOKEN));
  }
});

test('saving and removing the token; an old GitHub token left on the device is cleared once and never used', async () => {
  const store = mkStore({gitlabToken: ''});
  const g = fakeGitlab(PACK());
  const saved = await gh.saveToken(GM, {store, token: ` ${GL_TOKEN}\n`, config: CFG, fetch: g.fetch});
  assert.equal(saved.ok, true, saved.message);
  assert.match(saved.message, /GitLab accepted the token/);
  assert.equal(store.data.gitlabToken, GL_TOKEN);
  assert.equal(gh.tokenStatus(GM, {store}).saved, true);
  assert.equal((await gh.clearOldGithubToken(PLAYER, {store})).ok, false);
  assert.equal(store.data.githubToken, GH_TOKEN, 'a player clears nothing');
  assert.equal((await gh.clearOldGithubToken(GM, {store})).cleared, true);
  assert.equal(store.data.githubToken, '');
  assert.equal((await gh.clearOldGithubToken(GM, {store})).cleared, false);
  await gh.removeToken(GM, {store});
  assert.equal(store.data.gitlabToken, '');
});

test('verify: GitLab 401 and 404 are told apart and nothing is saved; the token never appears in a message', async () => {
  for (const [status, re] of [[401, /GitLab rejected the token/], [404, /cannot see ashen-gate-group\/ashen-gate-supplement/], [403, /read_api/]]) {
    const store = mkStore({gitlabToken: ''});
    const g = fakeGitlab(PACK(), {fail: {[`/projects/${ENC}`]: [status, {message: GL_TOKEN}]}});
    const r = await gh.saveToken(GM, {store, token: GL_TOKEN, config: CFG, fetch: g.fetch});
    assert.equal(r.ok, false);
    assert.match(r.message, re);
    assert.ok(!r.message.includes(GL_TOKEN));
    assert.equal(store.data.gitlabToken, '');
  }
});

test('check for updates: one request when the branch has not moved; GitLab pulls are kept under their own key', async () => {
  const store = mkStore(), g = fakeGitlab(PACK());
  const pulled = await gh.pullPacks(GM, {store, fetch: g.fetch, config: CFG, manifestPaths: ['packs/main/pack-manifest.json']});
  await gh.recordPull(GM, {store, config: CFG, state: pulled.state});
  assert.ok(Object.keys(store.data.githubPullState).every(k => k.startsWith('gitlab:')));
  const before = g.calls.length;
  const r = await gh.checkForUpdates(GM, {store, fetch: g.fetch, config: CFG});
  assert.equal(r.ok, true);
  assert.equal(r.upToDate, true);
  assert.equal(g.calls.length - before, 1);
});

test('a non-GM is refused before any GitLab request', async () => {
  const g = fakeGitlab(PACK());
  assert.equal((await gh.findPacks(PLAYER, {store: mkStore(), fetch: g.fetch, config: CFG})).ok, false);
  assert.equal((await gh.pullPacks(PLAYER, {store: mkStore(), fetch: g.fetch, config: CFG, manifestPaths: ['x']})).ok, false);
  assert.equal(g.calls.length, 0);
});

test('errors: GitLab statuses map to plain words', () => {
  assert.equal(mapGitlabError(401).kind, 'token');
  assert.equal(mapGitlabError(403).kind, 'access');
  assert.equal(mapGitlabError(404, {what: 'x'}).kind, 'missing');
  assert.match(mapGitlabError(429, {headers: {get: k => (k === 'retry-after' ? '30' : null)}}).message, /30 seconds/);
  assert.equal(mapGitlabError(502).kind, 'server');
});

test('git blob ids match git hash-object (so an unchanged backup file is recognised)', async () => {
  assert.equal(await gitBlobSha(''), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  assert.equal(await gitBlobSha('hello\n'), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

// ---------- Backup ----------
const BK_TOKEN = 'glpat-TESTBACKUP0123456789abcd';
const bkStore = (init = {}) => { const data = {backupToken: GH_TOKEN, backupTokenGitlab: BK_TOKEN, backupConfig: {repo: PROJECT, branch: 'world-backup'}, backupLast: {}, ...init}; return {data, get: k => data[k], set: async (k, v) => { data[k] = v; }}; };
const GAME = {user: GM};
const PLAN = {ok: true, files: [{path: 'world-backup/quests.json', text: '{"q":1}\n', bytes: 8}, {path: 'world-backup/locations.json', text: '{"l":2}\n', bytes: 8}]};

/** A fake GitLab for Backup: `onBranch` {path: content} already on the backup branch; records every call. */
function fakeGitlabWrite({visibility = 'private', defaultBranch = 'main', branchExists = true, onBranch = {}, onDefault = {}, level = 40, fail = {}} = {}) {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    calls.push({url, opts, body: opts.body ? JSON.parse(opts.body) : null});
    const u = new URL(url), p = u.pathname;
    for (const [frag, r] of Object.entries(fail)) if (p.includes(frag) && (!r[2] || r[2] === opts.method)) return res(r[0], r[1]);
    const rest = p.slice(`/api/v4/projects/${ENC}`.length);
    if (rest === '') return res(200, {visibility, default_branch: defaultBranch, permissions: {project_access: {access_level: level}, group_access: null}});
    let m = /^\/repository\/branches\/(.+)$/.exec(rest);
    if (m && opts.method === 'GET') return branchExists ? res(200, {name: decodeURIComponent(m[1]), commit: {id: sha(1)}}) : res(404, {});
    if (rest === '/repository/branches' && opts.method === 'POST') return res(201, {name: u.searchParams.get('branch')});
    if (rest === '/repository/tree') {
      const files = u.searchParams.get('ref') === defaultBranch ? onDefault : onBranch;
      const entries = await Promise.all(Object.entries(files).map(async ([path, text]) => ({path, type: 'blob', id: await gitBlobSha(text)})));
      return entries.length ? res(200, entries) : res(404, {message: '404 Tree Not Found'});
    }
    if (rest === '/repository/commits' && opts.method === 'POST') return res(201, {id: sha(7), web_url: `https://gitlab.com/${PROJECT}/-/commit/${sha(7)}`});
    return res(404, {});
  };
  return {fetch, calls};
}
const commits = g => g.calls.filter(c => c.url.endsWith('/repository/commits'));

test('backup: an existing branch gets ONE commit with only the changed files; unchanged ones are not sent', async () => {
  const g = fakeGitlabWrite({onBranch: {'world-backup/quests.json': '{"q":1}\n', 'world-backup/locations.json': '{"l":1}\n'}});
  const r = await bk.runBackup(GAME, {store: bkStore(), fetch: g.fetch, plan: PLAN, now: new Date(2026, 10, 9, 14, 5)});
  assert.equal(r.ok, true, r.message);
  assert.equal(commits(g).length, 1);
  const body = commits(g)[0].body;
  assert.equal(body.branch, 'world-backup');
  assert.equal(body.start_branch, undefined);
  assert.equal(body.commit_message, 'World backup 2026-11-09 14:05');
  assert.deepEqual(body.actions.map(a => [a.action, a.file_path]), [['update', 'world-backup/locations.json']]);
  assert.match(r.message, /1 changed file.*1 unchanged file was not sent/);
  assert.equal(r.commitUrl, `https://gitlab.com/${PROJECT}/-/commit/${sha(7)}`);
});

test('backup: a missing branch is created from the default branch in the same commit (start_branch)', async () => {
  const g = fakeGitlabWrite({branchExists: false});
  const r = await bk.runBackup(GAME, {store: bkStore(), fetch: g.fetch, plan: PLAN});
  assert.equal(r.ok, true, r.message);
  assert.equal(r.created, true);
  const body = commits(g)[0].body;
  assert.equal(body.start_branch, 'main');
  assert.deepEqual(body.actions.map(a => a.action), ['create', 'create']);
});

test('backup: nothing changed sends no commit', async () => {
  const g = fakeGitlabWrite({onBranch: {'world-backup/quests.json': '{"q":1}\n', 'world-backup/locations.json': '{"l":2}\n'}});
  const r = await bk.runBackup(GAME, {store: bkStore(), fetch: g.fetch, plan: PLAN});
  assert.equal(r.ok, true);
  assert.equal(r.unchanged, true);
  assert.equal(commits(g).length, 0);
});

test('backup: a public or internal project, the default branch and a Reporter-only token are refused before any write', async () => {
  for (const visibility of ['public', 'internal']) {
    const g = fakeGitlabWrite({visibility});
    const r = await bk.runBackup(GAME, {store: bkStore(), fetch: g.fetch, plan: PLAN});
    assert.equal(r.kind, 'public'); assert.equal(commits(g).length, 0);
  }
  const d = fakeGitlabWrite({defaultBranch: 'world-backup'});
  assert.equal((await bk.runBackup(GAME, {store: bkStore(), fetch: d.fetch, plan: PLAN})).kind, 'default-branch');
  const low = fakeGitlabWrite({level: 20});
  const r = await bk.runBackup(GAME, {store: bkStore(), fetch: low.fetch, plan: PLAN});
  assert.equal(r.kind, 'access'); assert.match(r.message, /Developer/); assert.equal(commits(low).length, 0);
});

test('backup: the GitLab write token goes only to gitlab.com; failures are plain words without the token', async () => {
  const g = fakeGitlabWrite({fail: {'/repository/commits': [400, {message: `A file with this name already exists ${BK_TOKEN}`}, 'POST']}});
  const r = await bk.runBackup(GAME, {store: bkStore(), fetch: g.fetch, plan: PLAN});
  assert.equal(r.ok, false); assert.equal(r.kind, 'conflict');
  assert.ok(!r.message.includes(BK_TOKEN));
  for (const c of g.calls) { assert.ok(c.url.startsWith(`${API}/`)); assert.equal(c.opts.headers.Authorization, `Bearer ${BK_TOKEN}`); assert.ok(!JSON.stringify(c.opts).includes(GH_TOKEN)); }
  const none = await bk.runBackup(GAME, {store: bkStore({backupTokenGitlab: ''}), fetch: g.fetch, plan: PLAN});
  assert.equal(none.kind, 'token'); assert.match(none.message, /GitLab backup token/);
});

test('backup settings: the old GitHub repository name is saved as the GitLab project; the old GitHub token is not used', async () => {
  const store = bkStore({backupConfig: {repo: 'robbmcgaw/ashen-gate-supplement', branch: 'world-backup'}, backupTokenGitlab: ''});
  assert.equal(bk.loadBackupConfig(GM, {store}).config.repo, PROJECT);
  assert.equal(bk.backupTokenStatus(GM, {store}).saved, false, 'the GitHub token does not count');
  const r = await bk.saveBackupSettings(GM, {store, input: {repo: 'robbmcgaw/ashen-gate-supplement', branch: 'world-backup', token: BK_TOKEN}});
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(store.data.backupConfig, {repo: PROJECT, branch: 'world-backup'});
  assert.equal(store.data.backupTokenGitlab, BK_TOKEN);
  assert.equal(bk.backupTokenStatus(GM, {store}).saved, true);
  assert.equal((await bk.saveBackupSettings(GM, {store, input: {repo: 'main', branch: 'x'}})).ok, false);
});

test('screens: GitLab only; once a project and token are saved the settings fold into one line; GM Setup has no service field', () => {
  const fresh = githubView({draft: {repo: '', branch: 'main', paths: ''}, token: {saved: false}, packs: [], configured: false});
  assert.match(fresh, /Pull from GitLab/); assert.match(fresh, /Project \(group\/project\)/); assert.match(fresh, /read_api/);
  assert.doesNotMatch(fresh, /GitHub|data-ag-gh-field="host"|data-ag-action="gh-edit"/);
  assert.doesNotMatch(fresh, /data-ag-action="gh-pull"/, 'no Pull button before packs are found');
  const ready = githubView({draft: {repo: PROJECT, branch: 'main', paths: 'packs/main'}, token: {saved: true, masked: '••••abcd'}, packs: [], configured: true, editing: false});
  assert.match(ready, /<strong>ashen-gate-group\/ashen-gate-supplement<\/strong> · main · packs\/main/);
  assert.match(ready, /data-ag-action="gh-edit"/); assert.match(ready, /Change settings/);
  assert.doesNotMatch(ready, /id="agm-gh-repo"|data-ag-action="gh-save"/, 'the fields are folded away');
  assert.ok(ready.indexOf('gh-check') < ready.indexOf('gh-find'), 'Check for updates comes first');
  const editing = githubView({draft: {repo: PROJECT, branch: 'main', paths: 'packs/main'}, token: {saved: true, masked: '••••abcd'}, packs: [], configured: true, editing: true});
  assert.match(editing, /id="agm-gh-repo"/); assert.match(editing, /data-ag-action="gh-edit-cancel"/);
  const setup = settingsView({repo: PROJECT, branch: 'world-backup', token: {saved: false}});
  assert.doesNotMatch(setup, /data-ag-setup-backup-host|GitHub/); assert.match(setup, /Backup project \(group\/project\)/); assert.match(setup, /api scope/);
  const exp = exportView({target: {repo: PROJECT, branch: 'world-backup'}});
  assert.match(exp, /Back up world to GitLab/); assert.match(exp, /fa-gitlab/);
  const els = {'[data-ag-setup-backup-repo]': {value: PROJECT}, '[data-ag-setup-backup-branch]': {value: 'bk'}, '[data-ag-setup-backup-token]': {value: ''}};
  const values = readGmSetupForm({querySelector: s => els[s] ?? null, querySelectorAll: () => []});
  assert.deepEqual(values.backup, {repo: PROJECT, branch: 'bk', token: ''});
  const main = fs.readFileSync(new URL('../scripts/main.js', import.meta.url), 'utf8');
  for (const key of ['github.PULL_SETTINGS.token', 'backup.BACKUP_SETTINGS.token', 'github.PULL_SETTINGS.oldGithubToken', 'backup.BACKUP_SETTINGS.oldGithubToken'])
    assert.match(main, new RegExp(`${key.replaceAll('.', '\\.')},\\{[^}]*scope:"client"`));
  assert.match(main, /case "gh-edit"/); assert.match(main, /case "gh-edit-cancel"/);
});
