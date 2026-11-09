/**
 * Back up world to GitHub (0.86.0): writes the GM's current content state, as pretty JSON, to a branch of a PRIVATE GitHub
 * repository, so it can be read from GitHub without pasting exports. GM only: every exported function checks the user itself
 * (hiding the button is not the guard).
 *
 *  - The write token is a CLIENT-scope setting (this browser only; a world setting is readable by every player). It is
 *    separate from the read-only Pull token, is sent to https://api.github.com only, is never logged, never put in an
 *    error or a notification, and is shown back only masked.
 *  - Nothing in the world is modified by a backup. The only thing remembered is "last backed up", on this device.
 *  - Before any write the repository is read: it must be private (play state never goes to a public repository) and the
 *    target branch must not be the repository's default branch.
 *  - One commit holds every file (Git Data API: tree on top of the branch's tree, commit, move the branch). A failure at any
 *    step leaves the branch as it was; a new branch is only created at the very end, pointing at the finished commit.
 *  - Which types are backed up is the GM's choice (0.87.0). A type left out is not written and is not removed from the branch:
 *    the commit is a tree on top of the branch's tree that replaces only the files that were written, so earlier files stay.
 *  - Each content file is in the format the content pack's reconcile script reads: Quests are Quest Log's own Export JSON
 *    (`ag-quest-source/0.1`), Factions and deities are Renown's own Export (`ag-factions-source-export/0.4`), Locations and
 *    Shops are their modules' export packages, and edited records are Manager's `ag-world-edits/0.1` bundle (0.96.0: plus an
 *    additive `npc_codex` key with the NPC Codex layer, so the schema string stays the same).
 *  - Renown standings (0.90.0, `standings.json`) are PLAY STATE, not content: Renown's `api.exportState()` in its own schema
 *    `ag-factions-state-export/0.1`, which the reconcile script does not read (it lists and skips unknown formats).
 *  - Skill Trees, Cinders, Profession Ledger and Headquarters state (0.97.0: `skill-trees.json`, `cinders.json`, `ledger.json`,
 *    `headquarters.json`) are PLAY STATE too: each partner's GM-only `api.exportState()` in its own schema
 *    (`ag-skill-trees-state-export/0.1`, `ag-cinders-state-export/0.1`, `ag-ledger-state-export/0.1`, `ag-headquarters-state-export/0.1`),
 *    written as returned and skipped by the reconcile script. A partner without `exportState` is skipped with a plain reason.
 *  - Party characters (0.93.0, `party.json`) are PLAY STATE too: a slim copy of the players' character sheets in the schema
 *    `ag-party-sheets-export/0.1` (see party-sheets.js), also skipped by the reconcile script. GM only; Ashen Gate module state is read
 *    through public apis, feature-detected.
 *  - Portrait and token art (0.102.0, `art.json`, `ag-art-export/0.1`, art-export.js): the art paths the GM set on imported Actors, Items and
 *    Journals (prototype tokens only), which the edits file never carries. Sorted, no timestamp, read-only, GM only.
 *  - Each module's data comes from its public api (`game.modules.get(id)?.api`), feature-detected. A module that is missing,
 *    inactive or has no such api is skipped with a reason; nothing reaches into another module's internals.
 *
 * `store` is {get(name), set(name, value)} over client-scope settings; `fetch` defaults to the browser's.
 */
import {parseRepo, parseBranch, encodePath, isSha, maskToken, cleanToken, tokenProblem, scrub, mapGithubError} from './github-paths.js';
import {scanWorldEdits, buildEditsFile, EDIT_TYPES} from './world-edits.js';
import {buildArtExport, ART_FILE} from './art-export.js';
import {buildPartySheets} from './party-sheets.js';
import {legacyBackupLayer} from './legacy-codex-backup.js';
import {MODULE_ID} from './core.js';
import {GITLAB_API, GITLAB_WEB, hostOf, hostName, parseGitlabRepo, projectPath, mapGitlabError, nextPage, gitBlobSha} from './gitlab-paths.js';

export const GITHUB_API = 'https://api.github.com';
export const API_VERSION = '2022-11-28';
export const JSON_ACCEPT = 'application/vnd.github+json';
/** Settings (all client scope), registered by main.js. */
export const BACKUP_SETTINGS = Object.freeze({token: 'backupToken', config: 'backupConfig', last: 'backupLast', types: 'backupTypes', gitlabToken: 'backupTokenGitlab'});
/** 0.116.0: each service keeps its own write token. */
const tokenKey = host => (host === 'gitlab' ? 'gitlabToken' : 'token');
export const DEFAULT_REPO = 'robbmcgaw/ashen-gate-supplement';
export const DEFAULT_REPO_GITLAB = 'ashen-gate-group/ashen-gate-supplement';
const defaultRepo = host => (host === 'gitlab' ? DEFAULT_REPO_GITLAB : DEFAULT_REPO);
export const DEFAULT_BRANCH = 'world-backup';
export const FOLDER = 'world-backup';
/** Branches that are never a backup target, whatever the repository calls its default. */
export const PROTECTED_BRANCHES = Object.freeze(['main', 'master']);
export const GM_ONLY = 'Only a GM can back up the world to GitHub or GitLab.';
export const MAX_TOTAL_BYTES = 40_000_000;

const isGM = user => Boolean(user?.isGM);
const denied = extra => ({ok: false, message: GM_ONLY, ...extra});

class BackupError extends Error {
  constructor(message, kind = 'other') { super(message); this.kind = kind; }
}

// ---------- Settings (client scope) ----------
const readStore = (store, name, fallback) => { try { return store?.get?.(BACKUP_SETTINGS[name]) ?? fallback; } catch { return fallback; } };

/** Repository and branch with their defaults. */
export function loadBackupConfig(user, {store} = {}) {
  if (!isGM(user)) return denied({config: {repo: DEFAULT_REPO, branch: DEFAULT_BRANCH}});
  const c = readStore(store, 'config', {}) ?? {}, host = hostOf(c);
  const config = {repo: String(c.repo ?? '').trim() || defaultRepo(host), branch: String(c.branch ?? '').trim() || DEFAULT_BRANCH};
  return {ok: true, config: host === 'gitlab' ? {host, ...config} : config};
}

/** Whether a write token is kept on this device, and how it ends. The token itself is never returned. */
export function backupTokenStatus(user, {store, host = hostOf(readStore(store, 'config', {}))} = {}) {
  if (!isGM(user)) return denied({saved: false, masked: ''});
  const token = String(readStore(store, tokenKey(host), '') ?? '');
  return {ok: true, saved: Boolean(token), masked: maskToken(token)};
}

/** Checks the backup settings form without saving anything. */
export function checkBackupInput(input = {}) {
  const host = hostOf(input);
  let typedRepo = String(input.repo ?? '').trim() || defaultRepo(host);
  // Switching to GitLab with the old GitHub default still in the box means the same campaign repository, now on GitLab.
  if (host === 'gitlab' && typedRepo === DEFAULT_REPO) typedRepo = DEFAULT_REPO_GITLAB;
  const repo = host === 'gitlab' ? parseGitlabRepo(typedRepo) : parseRepo(typedRepo);
  if (!repo.ok) return repo;
  const branch = parseBranch(String(input.branch ?? '').trim() || DEFAULT_BRANCH, hostName(host));
  if (!branch.ok) return branch;
  if (PROTECTED_BRANCHES.includes(branch.branch.toLowerCase()))
    return {ok: false, message: `The backup branch cannot be ${branch.branch}. Use a branch of its own, for example ${DEFAULT_BRANCH}.`};
  const config = {repo: repo.repo, branch: branch.branch};
  return {ok: true, host, repo, config: host === 'gitlab' ? {host, ...config} : config};
}

/**
 * Saves the GM Setup values: repository and branch, and the token only when one was typed (an empty box leaves the saved
 * token alone). Nothing is saved if any value is refused. Returns {ok, message, saved:[labels]}.
 */
export async function saveBackupSettings(user, {store, input} = {}) {
  if (!isGM(user)) return denied({saved: []});
  const checked = checkBackupInput(input);
  if (!checked.ok) return {ok: false, saved: [], message: checked.message};
  const typed = String(input?.token ?? '').trim();
  let token = '';
  if (typed) {
    const problem = tokenProblem(typed, checked.host);
    if (problem) return {ok: false, saved: [], message: problem};
    token = cleanToken(typed);
  }
  const saved = [];
  const before = loadBackupConfig(user, {store}).config;
  if (before.repo !== checked.config.repo || before.branch !== checked.config.branch || hostOf(before) !== checked.host) {
    await store.set(BACKUP_SETTINGS.config, checked.config);
    saved.push(hostOf(before) !== checked.host ? `backup service (${hostName(checked.host)}), repository and branch` : 'backup repository and branch');
  }
  if (token) { await store.set(BACKUP_SETTINGS[tokenKey(checked.host)], token); saved.push(`${hostName(checked.host)} backup token`); }
  return {ok: true, saved, message: saved.length ? `Saved: ${saved.join(' and ')}.` : 'Nothing had changed.'};
}

export async function clearBackupToken(user, {store, host = hostOf(readStore(store, 'config', {}))} = {}) {
  if (!isGM(user)) return denied();
  await store.set(BACKUP_SETTINGS[tokenKey(host)], '');
  return {ok: true, message: 'Backup token removed from this device.', saved: false, masked: ''};
}

// ---------- What to back up (this device) ----------
/** The types the GM can tick. The first five come from Manager's edits bundle (one file); the rest are one file each. */
export const BACKUP_TYPES = Object.freeze([
  {id: 'Item', label: 'Edited Items', source: 'manager'},
  {id: 'JournalEntry', label: 'Edited Journals', source: 'manager'},
  {id: 'Actor', label: 'Edited Actors', source: 'manager'},
  {id: 'RollTable', label: 'Edited Roll Tables', source: 'manager'},
  {id: 'Macro', label: 'Edited Macros', source: 'manager'},
  {id: 'locations', label: 'Locations', source: 'locations'},
  {id: 'quests', label: 'Quests, Orders and Contracts', source: 'quests'},
  {id: 'factions', label: 'Factions and deities', source: 'factions'},
  {id: 'shops', label: 'Shops', source: 'shops'},
  {id: 'standings', label: 'Renown standings and claims', source: 'standings'},
  {id: 'party', label: 'Party characters', source: 'party'},
  {id: 'art', label: 'Portrait and token art', source: 'art'},
  {id: 'skilltrees', label: 'Skill Trees layouts and progress', source: 'skilltrees'},
  {id: 'cinders', label: 'Cinders instances and Strain', source: 'cinders'},
  {id: 'ledger', label: 'Profession Ledger state', source: 'ledger'},
  {id: 'headquarters', label: 'Headquarters state', source: 'headquarters'}
]);
export const ALL_TYPE_IDS = Object.freeze(BACKUP_TYPES.map(t => t.id));
/** The types that existed before 0.90.0. A selection remembered before then did not know the newer ones (standings 0.90.0, party 0.93.0, the four partner play-state types 0.97.0), so they start ticked. */
const LEGACY_TYPE_IDS = Object.freeze(ALL_TYPE_IDS.filter(id => !['standings', 'party', 'art', 'skilltrees', 'cinders', 'ledger', 'headquarters'].includes(id)));
const cleanSelection = list => ALL_TYPE_IDS.filter(id => Array.isArray(list) && list.includes(id));

/** The types ticked last time on this device; every type when nothing was remembered. */
export function loadBackupSelection(user, {store} = {}) {
  if (!isGM(user)) return denied({selection: [...ALL_TYPE_IDS]});
  const stored = readStore(store, 'types', {}) ?? {};
  if (!Array.isArray(stored.types)) return {ok: true, selection: [...ALL_TYPE_IDS]};
  // A type added after this choice was saved (not in `seen`) is new to the GM: ticked by default, until they untick it once.
  const seen = Array.isArray(stored.seen) ? stored.seen : LEGACY_TYPE_IDS;
  return {ok: true, selection: ALL_TYPE_IDS.filter(id => stored.types.includes(id) || !seen.includes(id))};
}
/** Remembers the selection on this device only (a client setting). Unknown ids are dropped. */
export async function saveBackupSelection(user, {store, selection} = {}) {
  if (!isGM(user)) return denied();
  const types = cleanSelection(selection);
  try { await store.set(BACKUP_SETTINGS.types, {types, seen: [...ALL_TYPE_IDS]}); } catch { return {ok: false, message: 'Your choice could not be remembered on this device.'}; }
  return {ok: true, selection: types};
}

// ---------- Last backed up (this device) ----------
export function lastBackup(user, {store} = {}) {
  if (!isGM(user)) return null;
  const at = Number((readStore(store, 'last', {}) ?? {}).at);
  return Number.isFinite(at) && at > 0 ? at : null;
}
/** "just now", "5 minutes ago", "yesterday"... for the line under the button. */
export function relativeLabel(at, now = Date.now()) {
  const sec = Math.max(0, Math.round((now - at) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

// ---------- What is sent ----------
const encoder = new TextEncoder();
const pretty = data => `${JSON.stringify(data, null, 2)}\n`;
const activeApi = (game, id) => { const mod = game?.modules?.get?.(id); return {mod, api: mod?.active ? (mod.api ?? null) : null}; };
const fn = (api, ...path) => { let at = api; for (const key of path) at = at?.[key]; return typeof at === 'function' ? at : null; };

/**
 * The files of a backup, in order. `ids` are the type ids a file serves. `build(game, now, found, picked)` returns
 * {data, counts?} or throws `Skip(reason)`.
 */
class Skip extends Error {}
/** The `npc_codex` rows: Codex's People layer when it can supply one, else Manager's legacy flags (read only). */
export function npcLayer(game) {
  const people = activeApi(game, 'ashen-gate-locations').api?.people;
  const fromPeople = fn(people, 'backupLayer');
  if (fromPeople) { try { const rows = fromPeople.call(people); if (Array.isArray(rows)) return rows; } catch { /* fall back to the legacy read below */ } }
  return legacyBackupLayer({game, moduleId: MODULE_ID});
}
/**
 * The module whose shop export the backup reads: Ashen Gate | Merchants when it is active and exports shops, else Utilities' older
 * `api.shops` (up to 0.48.1) when that is, else whichever is installed (so the skip reason names the right module).
 */
function shopsBackupModule(game) {
  for (const id of ['ashen-gate-merchants', 'ashen-gate-utilities']) {
    const {api} = activeApi(game, id);
    if (typeof api?.shops?.exportShops === 'function') return id;
  }
  // Neither exports: name the one that is installed (Merchants first), so the skip reason is about the right module.
  return ['ashen-gate-merchants', 'ashen-gate-utilities'].find(id => game?.modules?.get?.(id)) ?? 'ashen-gate-merchants';
}
const SOURCES = [
  {id: 'manager', ids: EDIT_TYPES, path: 'manager-edits.json', label: 'Edited records (General Manager)',
    build: (game, now, found, picked) => {
      const scan = scanWorldEdits(game, {types: picked, includeUnchanged: false, includeWorldOnly: true});
      const file = buildEditsFile(game, scan, {now}).file;
      // 0.96.0: the NPC layer (edits, status, learned, notes, links, reveals) rides in the same file as an additive `npc_codex`
      // array beside `records` and `world_only`; the schema string is unchanged. Written with the Actors tick (NPC Actors).
      // 0.104.0: the layer comes from Codex > People (`api.people.backupLayer()`, same row shape plus `group`); when Codex is missing or too old,
      // Manager reads its own legacy flags (read only) so the backup is still complete. Nothing is written or deleted either way.
      if (picked.includes('Actor')) file.npc_codex = npcLayer(game);
      return {data: file, counts: scan.counts};
    }},
  {id: 'locations', ids: ['locations'], path: 'locations.json', label: 'Locations', module: 'ashen-gate-locations',
    build: (game, now, {api}) => {
      const exportPackage = fn(api, 'exportPackage');
      if (!exportPackage) throw new Skip('this version of Codex has no export');
      return {data: exportPackage.call(api)};
    }},
  // Quest Log's Export JSON (ag-quest-source/0.1): every quest, order and contract, definitions only.
  {id: 'quests', ids: ['quests'], path: 'quests.json', label: 'Quests, Orders and Contracts (Quest Log)', module: 'ashen-gate-quest-manager',
    build: (game, now, {api}) => {
      const exportSource = fn(api, 'exportSource');
      if (!exportSource) throw new Skip('this version of Quest Log has no source export; update Quest Log');
      return {data: exportSource.call(api)};
    }},
  // Renown's Export (ag-factions-source-export/0.4): faction and deity definitions, no standings.
  {id: 'factions', ids: ['factions'], path: 'factions.json', label: 'Factions and deities (Renown), definitions only',
    module: 'ashen-gate-factions',
    note: 'Definitions only; standings are a separate type.',
    build: (game, now, {api}) => {
      const exportDefinitions = fn(api, 'exportDefinitions');
      if (!exportDefinitions) throw new Skip('this version of Renown has no definitions export; update Renown');
      return {data: exportDefinitions.call(api)};
    }},
  {id: 'shops', ids: ['shops'], path: 'shops.json', label: 'Shops (Merchants)', module: 'ashen-gate-merchants', moduleFor: shopsBackupModule,
    build: (game, now, {api}) => {
      const exportShops = fn(api, 'shops', 'exportShops');
      if (!exportShops) throw new Skip('this version of Merchants has no shop export');
      return {data: exportShops.call(api.shops)};
    }},
  // Renown's play state (ag-factions-state-export/0.1): standings, claims, requests, reveals, membership, Vows. Not content.
  {id: 'standings', ids: ['standings'], path: 'standings.json', label: 'Renown standings and claims (Renown), play state',
    module: 'ashen-gate-factions',
    note: 'Play state, not content.',
    build: (game, now, {api}) => {
      const exportState = fn(api, 'exportState');
      if (!exportState) throw new Skip('this version of Renown has no standings export; update Renown');
      return {data: exportState.call(api)};
    }},
  // Players' character sheets (ag-party-sheets-export/0.1), built from world Actors here; Ashen Gate state through public apis. Play state.
  {id: 'party', ids: ['party'], path: 'party.json', label: 'Party characters (character sheets), play state',
    note: 'Holds character sheets; play state, not content.',
    build: game => ({data: buildPartySheets(game)})},
  // 0.102.0: the portrait and token art the GM set (ag-art-export/0.1). Content, not play state; separate from manager-edits.json, whose shape is unchanged.
  {id: 'art', ids: ['art'], path: ART_FILE, label: 'Portrait and token art (General Manager)',
    note: 'Art paths only; no images are copied.',
    build: game => ({data: buildArtExport(game)})},
  // 0.97.0: partner play state, each the module's own GM-only api.exportState() in its own schema, written as returned. Not content; never imported.
  ...[
    ['skilltrees', 'skill-trees.json', 'Skill Trees layouts and progress (Skill Trees), play state', 'ashen-gate-skill-trees', 'Skill Trees'],
    ['cinders', 'cinders.json', 'Cinders instances, stage art and Strain (Cinders), play state', 'ashen-gate-cinders', 'Cinders'],
    ['ledger', 'ledger.json', 'Profession Ledger state (Profession Ledger), play state', 'ashen-gate-profession-ledger', 'Profession Ledger'],
    ['headquarters', 'headquarters.json', 'Headquarters state (Headquarters), play state', 'ashen-gate-headquarters', 'Headquarters']
  ].map(([id, path, label, module, name]) => ({
    id, ids: [id], path, label, module, note: 'Play state, not content.',
    build: (game, now, {api}) => {
      const exportState = fn(api, 'exportState');
      if (!exportState) throw new Skip(`this version of ${name} has no state export; update ${name}`);
      return {data: exportState.call(api)};
    }
  }))
];
const labelOf = id => BACKUP_TYPES.find(t => t.id === id)?.label ?? id;

/**
 * Gathers the files a backup would send for the ticked types (`selection`: type ids; every type when omitted). Read-only. GM only.
 * A type that is not ticked is not read and not listed. Returns
 * {ok, files:[{path, label, bytes, text, note, types}], skipped:[{label, reason}], types:[{id, label, path, available, reason?, bytes?, edited?, notFromPack?}], bytes}
 * or {ok:false, message}.
 */
export function collectBackup(game, {now = new Date(), selection} = {}) {
  if (!isGM(game?.user)) return denied({files: [], skipped: [], types: []});
  const chosen = new Set(selection === undefined ? ALL_TYPE_IDS : cleanSelection(selection));
  const files = [], skipped = [], types = [];
  for (const source of SOURCES) {
    const picked = source.ids.filter(id => chosen.has(id));
    if (!picked.length) continue;
    const rows = reason => picked.map(id => ({id, label: labelOf(id), path: `${FOLDER}/${source.path}`, available: false, reason}));
    const moduleId = source.moduleFor ? source.moduleFor(game) : source.module;
    const found = moduleId ? activeApi(game, moduleId) : {api: null};
    if (moduleId && !found.mod) { skipped.push({label: source.label, reason: 'the module is not installed'}); types.push(...rows('the module is not installed')); continue; }
    if (moduleId && !found.mod.active) { skipped.push({label: source.label, reason: 'the module is not active in this world'}); types.push(...rows('the module is not active in this world')); continue; }
    if (moduleId && !found.api) { skipped.push({label: source.label, reason: 'this version of the module has no export'}); types.push(...rows('this version of the module has no export')); continue; }
    try {
      const out = source.build(game, now, found, picked);
      const text = pretty(out.data);
      const bytes = encoder.encode(text).length, path = `${FOLDER}/${source.path}`;
      files.push({path, label: source.label, bytes, text, types: picked, ...(source.note ? {note: source.note} : {})});
      for (const id of picked) {
        const c = out.counts?.[id];
        types.push({id, label: labelOf(id), path, available: true, ...(c ? {edited: c.edited, notFromPack: c.worldOnly} : {bytes})});
      }
    } catch (error) {
      const reason = error instanceof Skip ? error.message : 'it could not be read just now';
      skipped.push({label: source.label, reason});
      types.push(...rows(reason));
    }
  }
  const bytes = files.reduce((n, f) => n + f.bytes, 0);
  if (!files.length) return {ok: false, files, skipped, types, bytes, message: chosen.size ? 'There is nothing to back up: no ticked type gave any data.' : 'Tick at least one type to back up.'};
  if (bytes > MAX_TOTAL_BYTES) return {ok: false, files, skipped, types, bytes, message: 'The backup is too large to send in one commit.'};
  return {ok: true, files, skipped, types, bytes};
}

// ---------- GitHub requests ----------
function writeErrorMessage(status, {headers, bodyText = '', what, step}) {
  const lower = String(bodyText).toLowerCase();
  const base = mapGithubError(status, {headers, bodyText, what});
  if (status === 401) return {kind: 'token', message: 'GitHub did not accept the backup token. It may have expired or been revoked. Make a new token on GitHub, then save it in GM Setup.'};
  if (base.kind === 'rate') return {kind: 'rate', message: base.message};
  if (status === 403) return {kind: 'access', message: /not accessible|permission/.test(lower) || step !== 'repo'
    ? 'The token is not allowed to write to that repository. Make a fine-grained token for this repository only, with Contents set to Read and write, and save it in GM Setup.'
    : 'The token is not allowed to use that repository. Check that it was made for this repository and has not expired.'};
  if (status === 404) return {kind: 'missing', message: step === 'repo'
    ? `GitHub cannot find ${what}, or the token was not granted that repository. Check the name in GM Setup, and that the token was made for this repository.`
    : 'GitHub could not find the repository or branch while writing. The token may lack Contents Read and write for this repository.'};
  if (status === 409) return {kind: 'conflict', message: 'GitHub could not take the backup: the repository is empty or the branch changed while the backup ran. Try again.'};
  if (status === 422) return {kind: 'refused', message: 'GitHub refused the backup (error 422). The branch may have changed while it ran, or a branch rule blocks the write. Try again, or choose another backup branch in GM Setup.'};
  return base;
}

async function call(ctx, method, path, {body, what, step} = {}) {
  if (!ctx.fetch) throw new BackupError('This browser cannot reach GitHub from here.', 'network');
  let res;
  try {
    res = await ctx.fetch(`${GITHUB_API}${path}`, {
      method, mode: 'cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: {Accept: JSON_ACCEPT, Authorization: `Bearer ${ctx.token}`, 'X-GitHub-Api-Version': API_VERSION, ...(body ? {'Content-Type': 'application/json'} : {})},
      ...(body ? {body: JSON.stringify(body)} : {})
    });
  } catch {
    throw new BackupError('Could not reach GitHub. Check your connection and try again. Nothing was written.', 'network');
  }
  if (!res.ok) {
    let bodyText = '';
    try { bodyText = (await res.text()).slice(0, 400); } catch { /* the status is enough */ }
    const mapped = writeErrorMessage(res.status, {headers: res.headers, bodyText, what, step});
    const error = new BackupError(scrub(mapped.message, ctx.token), mapped.kind);
    error.status = res.status;
    throw error;
  }
  try { return await res.json(); } catch { throw new BackupError('GitHub sent an answer that could not be read. Try again.', 'other'); }
}

const two = n => String(n).padStart(2, '0');
/** "World backup 2026-10-30 14:05" in the GM's local time. */
export const commitMessage = (now = new Date()) =>
  `World backup ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;

/** Where the confirmation and the run send things: {repo, branch}, or a plain reason. Network is not touched. */
export function backupTarget(user, {store} = {}) {
  if (!isGM(user)) return denied();
  const loaded = loadBackupConfig(user, {store});
  const checked = checkBackupInput(loaded.config);
  if (!checked.ok) return checked;
  return {ok: true, host: checked.host, repo: checked.repo, config: checked.config};
}

/**
 * Sends `plan.files` (from collectBackup) as one commit. Safety checks come first and stop everything: the repository must be
 * private and the branch must not be its default branch. Returns {ok:true, branch, commitUrl, created, unchanged, count} or
 * {ok:false, kind, message}. Never throws; no message holds the token.
 */
export async function runBackup(game, {store, fetch: fetchImpl, plan, now = new Date()} = {}) {
  if (!isGM(game?.user)) return denied();
  const target = backupTarget(game.user, {store});
  if (!target.ok) return {...target, kind: 'settings'};
  const token = String(readStore(store, tokenKey(target.host), '') ?? '');
  if (!token) return {ok: false, kind: 'token', message: `Save a ${hostName(target.host)} backup token first (GM Setup, World backup).`};
  const files = plan?.files;
  if (!plan?.ok || !Array.isArray(files) || !files.length) return {ok: false, kind: 'plan', message: plan?.message ?? 'There is nothing to back up.'};
  if (target.host === 'gitlab') return runGitlabBackup({store, token, fetchImpl, files, target, now});
  const {owner, name} = target.repo, repoName = target.config.repo, branch = target.config.branch;
  const ctx = {token, fetch: fetchImpl ?? globalThis.fetch?.bind(globalThis)};
  const base = `/repos/${owner}/${name}`;
  try {
    const repo = await call(ctx, 'GET', base, {what: repoName, step: 'repo'});
    if (repo?.private !== true)
      return {ok: false, kind: 'public', message: `Backup stopped: ${repoName} is not a private repository, and a backup holds play state (reveals, notes and standings). Nothing was sent. Use a private repository.`};
    const defaultBranch = String(repo.default_branch ?? '');
    if (!defaultBranch || branch === defaultBranch || PROTECTED_BRANCHES.includes(branch.toLowerCase()))
      return {ok: false, kind: 'default-branch', message: `Backup stopped: ${branch} is the default branch of ${repoName}. A backup never writes there. Choose a branch of its own in GM Setup. Nothing was sent.`};
    if (repo.permissions && repo.permissions.push === false)
      return {ok: false, kind: 'access', message: 'The token cannot write to that repository. Make a fine-grained token for this repository only, with Contents set to Read and write, and save it in GM Setup. Nothing was sent.'};

    let created = false, parent;
    try {
      const ref = await call(ctx, 'GET', `${base}/git/ref/heads/${encodePath(branch)}`, {step: 'ref'});
      parent = ref?.object?.sha;
    } catch (error) {
      if (!(error instanceof BackupError) || error.status !== 404) throw error;
      const from = await call(ctx, 'GET', `${base}/git/ref/heads/${encodePath(defaultBranch)}`, {step: 'ref'});
      parent = from?.object?.sha;
      created = true;
    }
    if (!isSha(parent)) throw new BackupError('GitHub sent an unexpected answer for the branch. Try again.', 'other');
    const parentCommit = await call(ctx, 'GET', `${base}/git/commits/${parent}`, {step: 'commit'});
    const baseTree = parentCommit?.tree?.sha;
    if (!isSha(baseTree)) throw new BackupError('GitHub sent an unexpected answer for the branch. Try again.', 'other');
    // A tree on top of the branch's tree replaces these paths and leaves everything else alone; no blob sha is needed.
    const tree = await call(ctx, 'POST', `${base}/git/trees`, {step: 'tree', body: {base_tree: baseTree,
      tree: files.map(f => ({path: f.path, mode: '100644', type: 'blob', content: f.text}))}});
    if (!created && tree?.sha === baseTree)
      return {ok: true, unchanged: true, created: false, branch, count: files.length, message: `Nothing has changed since the last backup on ${branch}, so nothing was sent.`};
    const commit = await call(ctx, 'POST', `${base}/git/commits`, {step: 'commit', body: {message: commitMessage(now), tree: tree?.sha, parents: [parent]}});
    if (!isSha(commit?.sha)) throw new BackupError('GitHub sent an unexpected answer for the commit. Try again.', 'other');
    if (created) await call(ctx, 'POST', `${base}/git/refs`, {step: 'ref', body: {ref: `refs/heads/${branch}`, sha: commit.sha}});
    else await call(ctx, 'PATCH', `${base}/git/refs/heads/${encodePath(branch)}`, {step: 'ref', body: {sha: commit.sha, force: false}});
    const commitUrl = typeof commit.html_url === 'string' && commit.html_url.startsWith('https://github.com/') ? commit.html_url : `https://github.com/${owner}/${name}/commit/${commit.sha}`;
    try { await store.set(BACKUP_SETTINGS.last, {at: now.getTime()}); } catch { /* the label is a convenience */ }
    return {ok: true, created, unchanged: false, branch, commitUrl, count: files.length,
      message: `Backed up ${files.length} file${files.length === 1 ? '' : 's'} to the ${branch} branch${created ? ' (new branch)' : ''}.`};
  } catch (error) {
    if (error instanceof BackupError) return {ok: false, kind: error.kind, message: scrub(error.message, token)};
    return {ok: false, kind: 'other', message: 'The backup could not be completed. Nothing in your world changed.'};
  }
}

// ---------- GitLab (0.116.0) ----------
// The same promises as the GitHub backup: the project must be private, the branch is never the default branch, every file goes
// in ONE commit (GitLab's commits API applies all actions or none), and a file whose content is unchanged is not sent.

/** GitLab's role numbers: 30 is Developer, the lowest role that may push to an unprotected branch. */
const DEVELOPER = 30;

function gitlabWriteError(status, {headers, what, step}) {
  const base = mapGitlabError(status, {headers, what});
  if (status === 401) return {kind: 'token', message: 'GitLab did not accept the backup token. It may have expired or been revoked. Make a new token on GitLab with the api scope, then save it in GM Setup.'};
  if (status === 403) return {kind: 'access', message: step === 'repo'
    ? 'The token is not allowed to use that project. Check that it has the api scope and has not expired.'
    : 'GitLab refused the write. The token needs the api scope, its account needs at least the Developer role, and the backup branch must not be protected.'};
  if (status === 404) return {kind: 'missing', message: step === 'repo'
    ? `GitLab cannot find ${what}, or the token's account is not a member of it. Check the project path in GM Setup.`
    : 'GitLab could not find the project or branch while writing. Try again.'};
  if (status === 400 || status === 409) return {kind: 'conflict', message: 'GitLab could not take the backup: the branch changed while the backup ran. Try again.'};
  return base;
}

async function gitlabCall(ctx, method, path, {body, what, step, raw = false} = {}) {
  if (!ctx.fetch) throw new BackupError('This browser cannot reach GitLab from here.', 'network');
  let res;
  try {
    res = await ctx.fetch(`${GITLAB_API}${path}`, {
      method, mode: 'cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: {Accept: 'application/json', Authorization: `Bearer ${ctx.token}`, ...(body ? {'Content-Type': 'application/json'} : {})},
      ...(body ? {body: JSON.stringify(body)} : {})
    });
  } catch {
    throw new BackupError('Could not reach GitLab. Check your connection and try again. Nothing was written.', 'network');
  }
  if (!res.ok) {
    const mapped = gitlabWriteError(res.status, {headers: res.headers, what, step});
    const error = new BackupError(scrub(mapped.message, ctx.token), mapped.kind);
    error.status = res.status;
    throw error;
  }
  if (raw) return res;
  try { return await res.json(); } catch { throw new BackupError('GitLab sent an answer that could not be read. Try again.', 'other'); }
}

/** path → blob id of every file under `folder` on `ref` (all pages). A folder that is not there yet is an empty map. */
async function gitlabFolder(ctx, project, ref, folder) {
  const out = new Map();
  for (let page = 1, pages = 0; page && pages < 50; pages++) {
    let res;
    try {
      res = await gitlabCall(ctx, 'GET', `${project}/repository/tree?ref=${encodeURIComponent(ref)}&path=${encodeURIComponent(folder)}&recursive=true&per_page=100&page=${page}`, {step: 'tree', raw: true});
    } catch (error) {
      if (error instanceof BackupError && error.status === 404) return out;
      throw error;
    }
    let data;
    try { data = await res.json(); } catch { throw new BackupError('GitLab sent an answer that could not be read. Try again.', 'other'); }
    for (const e of Array.isArray(data) ? data : []) if (e?.type === 'blob' && typeof e.path === 'string') out.set(e.path, String(e.id ?? ''));
    page = nextPage(res.headers);
  }
  return out;
}

async function runGitlabBackup({store, token, fetchImpl, files, target, now}) {
  const repoName = target.config.repo, branch = target.config.branch, project = projectPath(repoName);
  const ctx = {token, fetch: fetchImpl ?? globalThis.fetch?.bind(globalThis)};
  try {
    const repo = await gitlabCall(ctx, 'GET', project, {what: repoName, step: 'repo'});
    if (repo?.visibility !== 'private')
      return {ok: false, kind: 'public', message: `Backup stopped: ${repoName} is not a private project, and a backup holds play state (reveals, notes and standings). Nothing was sent. Use a private project.`};
    const defaultBranch = String(repo.default_branch ?? '');
    if (!defaultBranch || branch === defaultBranch || PROTECTED_BRANCHES.includes(branch.toLowerCase()))
      return {ok: false, kind: 'default-branch', message: `Backup stopped: ${branch} is the default branch of ${repoName}. A backup never writes there. Choose a branch of its own in GM Setup. Nothing was sent.`};
    const level = Math.max(Number(repo.permissions?.project_access?.access_level) || 0, Number(repo.permissions?.group_access?.access_level) || 0);
    if (repo.permissions && level < DEVELOPER)
      return {ok: false, kind: 'access', message: 'The token cannot write to that project: its account needs at least the Developer role there. Nothing was sent.'};

    let created = false;
    try { await gitlabCall(ctx, 'GET', `${project}/repository/branches/${encodeURIComponent(branch)}`, {step: 'ref'}); }
    catch (error) {
      if (!(error instanceof BackupError) || error.status !== 404) throw error;
      created = true;
    }
    // What is on the branch now (or, for a new branch, on the default branch it starts from), by Git's own content id.
    const folders = [...new Set(files.map(f => f.path.split('/')[0]))];
    const existing = new Map();
    for (const folder of folders) for (const [path, id] of await gitlabFolder(ctx, project, created ? defaultBranch : branch, folder)) existing.set(path, id);
    const actions = [];
    for (const f of files) {
      const id = existing.get(f.path);
      if (id && id === await gitBlobSha(f.text)) continue;
      actions.push({action: id ? 'update' : 'create', file_path: f.path, content: f.text, encoding: 'text'});
    }
    if (!actions.length && !created)
      return {ok: true, unchanged: true, created: false, branch, count: files.length, message: `Nothing has changed since the last backup on ${branch}, so nothing was sent.`};
    let commit;
    if (actions.length) {
      commit = await gitlabCall(ctx, 'POST', `${project}/repository/commits`, {step: 'commit', body: {
        branch, ...(created ? {start_branch: defaultBranch} : {}), commit_message: commitMessage(now), actions}});
    } else {
      // A new branch whose files already match the default branch: make the branch, nothing else to write.
      await gitlabCall(ctx, 'POST', `${project}/repository/branches?branch=${encodeURIComponent(branch)}&ref=${encodeURIComponent(defaultBranch)}`, {step: 'ref'});
    }
    const sha = String(commit?.id ?? '');
    if (commit && !isSha(sha)) throw new BackupError('GitLab sent an unexpected answer for the commit. Try again.', 'other');
    const web = typeof commit?.web_url === 'string' && commit.web_url.startsWith(`${GITLAB_WEB}/`) ? commit.web_url
      : sha ? `${GITLAB_WEB}/${repoName}/-/commit/${sha}` : null;
    try { await store.set(BACKUP_SETTINGS.last, {at: now.getTime()}); } catch { /* the label is a convenience */ }
    const sent = actions.length, same = files.length - sent;
    return {ok: true, created, unchanged: false, branch, commitUrl: web, count: sent,
      message: `Backed up ${sent} changed file${sent === 1 ? '' : 's'} to the ${branch} branch${created ? ' (new branch)' : ''}${same ? `; ${same} unchanged file${same === 1 ? ' was' : 's were'} not sent` : ''}.`};
  } catch (error) {
    if (error instanceof BackupError) return {ok: false, kind: error.kind, message: scrub(error.message, token)};
    return {ok: false, kind: 'other', message: 'The backup could not be completed. Nothing in your world changed.'};
  }
}
