// 0.87.0: Back up world (to GitLab since 0.118.0). Mocked Foundry globals and a mocked GitLab (fetch); synthetic [TEST] data only.
// The write path itself (one commit, only changed files, new branches, refusals) is in v1160-gitlab-sync.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as bk from '../scripts/world-backup.js';
import {settingsView, exportView, confirmFields} from '../scripts/backup-view.js';
import {readGmSetupForm, saveGmSetup} from '../scripts/gm-setup.js';
import {fakeGitlabWrite, API} from './fake-gitlab.mjs';

const TOKEN = 'glpat-TESTBACKUP0123456789abcd';
const mkStore = (init = {}) => { const data = {backupTokenGitlab: TOKEN, backupConfig: {repo: 'owner/priv', branch: 'world-backup'}, backupLast: {}, ...init}; return {data, get: k => data[k], set: async (k, v) => { data[k] = v; }}; };

function mkGame({gm = true, modules} = {}) {
  const mods = modules ?? {
    'ashen-gate-locations': {active: true, version: '0.0.0', api: {exportPackage: () => ({manifest: {package_id: 'PKG-TEST'}, records: [{id: 'LOC-TEST', name: '[TEST] Place'}]})}},
    'ashen-gate-quest-manager': {active: true, api: {exportSource: () => ({schema_version: 'ag-quest-source/0.1', domain: 'quests_orders', version: '0.4.0', records: [{id: 'QUEST-TEST', name: '[TEST] Quest'}]})}},
    'ashen-gate-factions': {active: true, api: {exportDefinitions: () => ({schema_version: 'ag-factions-source-export/0.4', definitions: [{id: 'FAC-TEST'}], note: 'Excludes all mutable campaign state and user discovery state.'})}},
    'ashen-gate-utilities': {active: true, api: {shops: {exportShops() { return {shops: [{id: 'SHOP-TEST'}]}; }}}}
  };
  return {user: {isGM: gm}, world: {id: 'w'}, modules: new Map(Object.entries(mods)), items: {contents: []}, journal: {contents: []}, actors: {contents: []}, tables: {contents: []}, macros: {contents: []}};
}

const plan = game => bk.collectBackup(game);

test('collects the five files from public apis, pretty JSON under world-backup/', () => {
  const p = plan(mkGame());
  assert.equal(p.ok, true);
  assert.deepEqual(p.files.map(f => f.path), ['manager-edits', 'locations', 'quests', 'factions', 'shops', 'party', 'art'].map(n => `world-backup/${n === 'manager-edits' ? n : n}.json`));
  assert.match(p.files[1].text, /\n  "manifest"/);
  assert.ok(p.files.every(f => f.bytes === new TextEncoder().encode(f.text).length));
  assert.equal(JSON.parse(p.files[2].text).schema_version, 'ag-quest-source/0.1');
  assert.equal(JSON.parse(p.files[3].text).schema_version, 'ag-factions-source-export/0.4');
  assert.match(p.files[3].note, /standings/);
  assert.equal(JSON.parse(p.files[0].text).schema, 'ag-world-edits/0.1');
});

test('a missing, inactive or export-less module is skipped with a reason', () => {
  const g = mkGame({modules: {'ashen-gate-locations': {active: false, api: {}}, 'ashen-gate-quest-manager': {active: true, api: {}}, 'ashen-gate-factions': {active: true}}});
  const p = plan(g);
  assert.deepEqual(p.files.map(f => f.path), ['world-backup/manager-edits.json', 'world-backup/party.json', 'world-backup/art.json']);
  const why = Object.fromEntries(p.skipped.map(s => [s.label.split(/\W/)[0], s.reason]));
  assert.match(why.Locations, /not active/);
  assert.match(why.Quests, /no source export/);
  assert.match(why.Factions, /no export/);
  assert.match(why.Shops, /not installed/);
  const field = confirmFields(p, {repo: 'owner/priv', branch: 'world-backup'}, bk.ALL_TYPE_IDS)[0];
  assert.match(field.hint, /not installed/);
  assert.match(field.hint, /private/);
  assert.deepEqual(field.options.map(o => o.value), ['Item', 'JournalEntry', 'Actor', 'RollTable', 'Macro', 'party', 'art']);
  assert.match(field.options[0].label, /manager-edits\.json/);
});

test('a non-GM is refused everywhere, before any request', async () => {
  const g = mkGame({gm: false}), gl = fakeGitlabWrite(), store = mkStore(), before = JSON.stringify(store.data);
  const P = {isGM: false};
  assert.equal(plan(g).ok, false);
  assert.equal((await bk.runBackup(g, {store, fetch: gl.fetch, plan: plan(mkGame())})).message, bk.GM_ONLY);
  for (const r of [bk.loadBackupConfig(P, {store}), bk.backupTokenStatus(P, {store}), bk.backupTarget(P, {store}), await bk.saveBackupSettings(P, {store, input: {repo: 'o/r', token: TOKEN}}), await bk.clearBackupToken(P, {store})])
    assert.equal(r.ok, false);
  assert.equal(bk.lastBackup(P, {store}), null);
  assert.equal(gl.calls.length, 0);
  assert.equal(JSON.stringify(store.data), before);
});

test('failures are told in plain words, with no token in them, and nothing is remembered as backed up', async () => {
  const g = mkGame(), P = plan(g);
  const cases = [
    [{'/projects/owner%2Fpriv': [401, {}]}, /did not accept the backup token/],
    [{'/projects/owner%2Fpriv': [404, {}]}, /cannot find owner\/priv, or the token's account is not a member/],
    [{'/repository/commits': [403, {message: 'insufficient_scope'}, 'POST']}, /needs the api scope/],
    [{'/repository/commits': [400, {message: 'A file with this name already exists'}, 'POST']}, /changed while the backup ran/],
    [{'/projects/owner%2Fpriv': [429, {}]}, /limiting requests/],
    [{'/projects/owner%2Fpriv': [502, {}]}, /GitLab had a problem/]
  ];
  for (const [fail, re] of cases) {
    const gl = fakeGitlabWrite({fail}), store = mkStore();
    const r = await bk.runBackup(g, {store, fetch: gl.fetch, plan: P});
    assert.equal(r.ok, false, String(re)); assert.match(r.message, re); assert.ok(!r.message.includes(TOKEN));
    assert.equal(bk.lastBackup({isGM: true}, {store}), null);
  }
  const net = await bk.runBackup(g, {store: mkStore(), fetch: async () => { throw new TypeError(`boom ${TOKEN}`); }, plan: P});
  assert.match(net.message, /Could not reach GitLab/); assert.ok(!net.message.includes(TOKEN));
  assert.equal((await bk.runBackup(g, {store: mkStore({backupTokenGitlab: ''}), fetch: fakeGitlabWrite().fetch, plan: P})).kind, 'token');
});

test('the token stays out of console, notifications and thrown errors; it is sent only to gitlab.com/api/v4', async () => {
  const seen = [], orig = {};
  for (const k of ['log', 'info', 'warn', 'error', 'debug']) { orig[k] = console[k]; console[k] = (...a) => seen.push(a.join(' ')); }
  const g = mkGame(), gl = fakeGitlabWrite({fail: {'/repository/commits': [500, {message: TOKEN}, 'POST']}});
  let out;
  try { out = await bk.runBackup(g, {store: mkStore(), fetch: gl.fetch, plan: plan(g)}); } finally { Object.assign(console, orig); }
  assert.ok(!JSON.stringify(out).includes(TOKEN));
  assert.ok(!seen.join('\n').includes(TOKEN));
  assert.ok(gl.calls.every(c => c.url.startsWith(`${API}/`) && c.opts.credentials === 'omit'));
  assert.doesNotMatch(fs.readFileSync(new URL('../scripts/world-backup.js', import.meta.url), 'utf8'), /console\./);
  const html = settingsView({repo: 'owner/priv', branch: 'world-backup', token: {saved: true, masked: '••••••••abcd'}});
  assert.ok(!html.includes(TOKEN)); assert.match(html, /value=""/); assert.match(html, /Clear token…/); assert.match(html, /api scope/);
});

test('settings: defaults, validation, token kept when the box is empty, token cleared; an old GitHub project name reads as GitLab', async () => {
  const GM = {isGM: true}, store = mkStore({backupTokenGitlab: '', backupConfig: {}});
  assert.deepEqual(bk.loadBackupConfig(GM, {store}).config, {repo: 'ashen-gate-group/ashen-gate-supplement', branch: 'world-backup'});
  assert.deepEqual(bk.loadBackupConfig(GM, {store: mkStore({backupConfig: {repo: 'robbmcgaw/ashen-gate-supplement'}})}).config.repo, 'ashen-gate-group/ashen-gate-supplement');
  assert.equal((await bk.saveBackupSettings(GM, {store, input: {repo: 'not a repo', branch: ''}})).ok, false);
  assert.equal((await bk.saveBackupSettings(GM, {store, input: {repo: 'owner/priv', branch: '', token: 'short'}})).ok, false);
  assert.equal((await bk.saveBackupSettings(GM, {store, input: {repo: 'owner/priv', branch: 'main'}})).ok, false, 'never the default branch');
  assert.equal(store.data.backupTokenGitlab, '');
  const ok = await bk.saveBackupSettings(GM, {store, input: {repo: 'owner/priv', branch: 'bk', token: ` ${TOKEN}\n`}});
  assert.equal(ok.ok, true); assert.equal(store.data.backupTokenGitlab, TOKEN);
  assert.ok(!ok.message.includes(TOKEN));
  await bk.saveBackupSettings(GM, {store, input: {repo: 'owner/priv', branch: 'bk', token: ''}});
  assert.equal(store.data.backupTokenGitlab, TOKEN);
  const st = bk.backupTokenStatus(GM, {store});
  assert.equal(st.saved, true); assert.ok(!JSON.stringify(st).includes(TOKEN));
  await bk.clearBackupToken(GM, {store});
  assert.equal(store.data.backupTokenGitlab, '');
  assert.equal(bk.relativeLabel(1000, 1000 + 5 * 60000), '5 minutes ago');
  assert.equal(bk.relativeLabel(0, 30 * 3600000), 'yesterday');
});

test('an old GitHub write token is cleared from the device once (0.118.0)', async () => {
  const store = mkStore({backupToken: 'github_pat_OLD0123456789abcdefghij'});
  assert.equal((await bk.clearOldGithubBackupToken({isGM: false}, {store})).ok, false);
  assert.equal(store.data.backupToken, 'github_pat_OLD0123456789abcdefghij', 'a player clears nothing');
  assert.equal((await bk.clearOldGithubBackupToken({isGM: true}, {store})).cleared, true);
  assert.equal(store.data.backupToken, '');
  assert.equal((await bk.clearOldGithubBackupToken({isGM: true}, {store})).cleared, false, 'nothing left to clear');
  assert.equal(store.data.backupTokenGitlab, TOKEN, 'the GitLab token is untouched');
});

test('GM Setup form reads the backup fields and saves them through the injected saver', async () => {
  const els = {'[data-ag-setup-backup-repo]': {value: 'owner/priv'}, '[data-ag-setup-backup-branch]': {value: 'bk'}, '[data-ag-setup-backup-token]': {value: TOKEN}};
  const root = {querySelector: s => els[s] ?? null, querySelectorAll: () => []};
  const values = readGmSetupForm(root);
  assert.deepEqual(values.backup, {repo: 'owner/priv', branch: 'bk', token: TOKEN});
  let got;
  const out = await saveGmSetup({backup: values.backup}, {game: {user: {isGM: true}, settings: {get() {}}}, moduleId: 'm', codexAccessKey: 'k', backup: {save: async i => { got = i; return {ok: true, saved: ['backup token'], message: 'x'}; }}});
  assert.equal(out.ok, true); assert.deepEqual(got, values.backup);
  assert.ok(!out.message.includes(TOKEN));
  await assert.rejects(saveGmSetup({backup: values.backup}, {game: {user: {isGM: false}}, moduleId: 'm', codexAccessKey: 'k', backup: {save: async () => ({ok: true, saved: []})}}));
});

test('the action lives in the Export area and the settings in GM Setup; help explains it; no GitHub choice is left', () => {
  const main = fs.readFileSync(new URL('../scripts/main.js', import.meta.url), 'utf8');
  const hbs = fs.readFileSync(new URL('../templates/manager.hbs', import.meta.url), 'utf8');
  assert.match(hbs, /\{\{\{backupSettingsHtml\}\}\}/); assert.match(hbs, /\{\{\{backupExportHtml\}\}\}/);
  assert.ok(hbs.indexOf('backupSettingsHtml') < hbs.indexOf('setupPanels.screen'));
  assert.match(main, /case "backup-run"/); assert.match(main, /case "backup-token-clear"/);
  assert.match(main, /<strong>Back up world to GitLab:<\/strong>/);
  const view = exportView({target: {branch: 'world-backup'}, lastLabel: '2 hours ago', message: {tone: 'ok', text: 'Done.', url: 'https://gitlab.com/o/r/-/commit/x'}});
  assert.match(view, /Back up world now…/); assert.match(view, /2 hours ago/); assert.match(view, /rel="noopener/); assert.match(view, /View the commit on GitLab/);
  const setup = settingsView({});
  assert.doesNotMatch(setup + view, /GitHub|data-ag-setup-backup-host/);
  assert.doesNotMatch(setup + view + JSON.stringify(confirmFields({types: []}, {repo: 'a/b', branch: 'c'})), /\b(Alpha|Beta|Preview)\b/);
});
