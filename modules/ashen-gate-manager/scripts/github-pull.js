/**
 * Pull from GitHub (0.59.0): reads a content pack from a GitHub repository the GM names, through the GitHub REST API, and
 * hands the files to Sync from package as if the GM had chosen them. GM only: every exported function checks the user
 * itself (hiding the section is not the guard). Reading never writes to the world.
 *
 *  - The token lives in a CLIENT-scope setting (this browser only; a world setting is readable by every player) and is
 *    sent to https://api.github.com only. It is never logged, never put in an error, and shown back only masked.
 *  - Nothing is read until the GM presses a button: no request is made at startup.
 *  - Every file is read at one commit, so a push in the middle of a pull cannot mix two versions of a pack.
 *  - If any file of a pull cannot be read, nothing is handed on: Sync treats "not in the files" as "delete", so a partly
 *    read pack must never reach it.
 *
 * `store` is {get(name), set(name, value)} over client-scope settings; `fetch` defaults to the browser's.
 */
import {
  validateConfig, encodePath, isSha, baseOf, dirOf, readManifest, readableName, folderFiles, FOLDER_PREFIX, looksLikeManifest, mapGithubError, isTooLarge, maskToken, tokenProblem, cleanToken, scrub
} from './github-paths.js';
import {GITLAB_API, hostOf, hostName, projectPath, mapGitlabError, nextPage} from './gitlab-paths.js';

export const GITHUB_API = 'https://api.github.com';
export const API_VERSION = '2022-11-28';
export const RAW_ACCEPT = 'application/vnd.github.raw+json';
export const JSON_ACCEPT = 'application/vnd.github+json';
export const SHA_ACCEPT = 'application/vnd.github.sha';
/** Settings (all client scope), registered by main.js. */
export const GITHUB_SETTINGS = Object.freeze({token: 'githubToken', config: 'githubConfig', state: 'githubPullState', gitlabToken: 'gitlabToken'});
/** 0.116.0: each service keeps its own token, so a token is only ever sent to the service it was made for. */
const tokenKey = host => (host === 'gitlab' ? 'gitlabToken' : 'token');
/** GitLab lists a repository 100 files a page; past this many pages the repository is refused as too large for packs. */
export const MAX_TREE_PAGES = 100;
/** Above this size a file is read through the git blobs API (the contents API stops returning bodies near 1 MB). */
export const BLOB_THRESHOLD = 1_000_000;
export const MAX_FILE_BYTES = 10_000_000;
export const MAX_FILES = 150;
export const MAX_MANIFESTS = 12;
export const CONCURRENCY = 4;
export const GM_ONLY = 'Only a GM can pull from GitHub or GitLab.';
/** The schema a Profession Ledger gathering node file carries; those files belong to the Ledger's own import. */
export const LEDGER_SCHEMA = /^ag-gathering-nodes\//;

const isGM = user => Boolean(user?.isGM);
const denied = extra => ({ok: false, message: GM_ONLY, ...extra});

class PullError extends Error {
  constructor(message, kind = 'other') { super(message); this.kind = kind; }
}
const cancelled = () => new PullError('Cancelled. Nothing in your world changed.', 'cancelled');

// ---------- Settings (client scope) ----------
const readStore = (store, name, fallback) => { try { return store?.get?.(GITHUB_SETTINGS[name]) ?? fallback; } catch { return fallback; } };

/** The saved repository, branch and paths; nothing is prefilled. */
export function loadConfig(user, {store} = {}) {
  if (!isGM(user)) return denied({config: {repo: '', branch: 'main', paths: []}});
  const c = readStore(store, 'config', {});
  const config = {repo: String(c.repo ?? ''), branch: String(c.branch ?? '') || 'main', paths: Array.isArray(c.paths) ? c.paths.map(String) : []};
  return {ok: true, config: hostOf(c) === 'gitlab' ? {host: 'gitlab', ...config} : config};
}

/** Validates and saves the form. A bad value is refused with a plain message and nothing is saved. */
export async function saveConfig(user, {store, input} = {}) {
  if (!isGM(user)) return denied();
  const checked = validateConfig(input);
  if (!checked.ok) return checked;
  await store.set(GITHUB_SETTINGS.config, checked.config);
  return {ok: true, config: checked.config};
}

/** Whether a token is kept on this device, and how it ends. The token itself is never returned. */
export function tokenStatus(user, {store, host = 'github'} = {}) {
  if (!isGM(user)) return denied({saved: false, masked: ''});
  const token = String(readStore(store, tokenKey(host), '') ?? '');
  return {ok: true, saved: Boolean(token), masked: maskToken(token)};
}

/**
 * Checks a token against the chosen repository WITHOUT saving it: a plain-language reason it was refused, or ok.
 * "The text is not a token" (tokenProblem) and "GitHub says no" are told apart, and the token is never echoed.
 */
export async function verifyToken(user, {fetch, signal, token, config} = {}) {
  if (!isGM(user)) return denied();
  const problem = tokenProblem(token, hostOf(config));
  if (problem) return {ok: false, kind: 'text', message: problem};
  const input = checkInput(config);
  if (!input.ok) return input;
  const ctx = {token: cleanToken(token), fetch: fetch ?? globalThis.fetch?.bind(globalThis), signal, host: input.host};
  try {
    if (input.host === 'gitlab') {
      await request(ctx, projectPath(input.config.repo), JSON_ACCEPT, input.config.repo);
      return {ok: true};
    }
    await request(ctx, `/repos/${input.repo.owner}/${input.repo.name}`, JSON_ACCEPT, input.config.repo);
    return {ok: true};
  } catch (error) {
    if (!(error instanceof PullError)) return {ok: false, kind: 'other', message: 'The token could not be checked, so it was not saved.'};
    const tail = ' The token was not saved.';
    if (input.host === 'gitlab') {
      if (error.status === 401) return {ok: false, kind: 'token', message: `GitLab rejected the token (401): it is expired, revoked or was not copied completely.${tail}`};
      if (error.status === 404) return {ok: false, kind: 'access', message: `The text is a well-formed token, but GitLab cannot see ${input.config.repo} with it (404). Check the project path, and that the token belongs to an account that is a member of the project, with the read_api scope.${tail}`};
      if (error.status === 403) return {ok: false, kind: 'access', message: `GitLab refused the token for ${input.config.repo} (403). It needs the read_api scope.${tail}`};
      if (error.kind === 'cancelled') return {ok: false, kind: 'cancelled', message: `Cancelled.${tail}`};
      return {ok: false, kind: error.kind, message: `${error.message}${tail}`};
    }
    if (error.status === 401) return {ok: false, kind: 'token', message: `GitHub rejected the token (401): it is expired, revoked or was not copied completely.${tail}`};
    if (error.status === 404) return {ok: false, kind: 'access', message: `The text is a well-formed token, but GitHub cannot see ${input.config.repo} with it (404). Check the repository name, and that the token was made for this repository with Contents set to read-only.${tail}`};
    if (error.kind === 'cancelled') return {ok: false, kind: 'cancelled', message: `Cancelled.${tail}`};
    return {ok: false, kind: error.kind, message: `${error.message}${tail}`};
  }
}

/**
 * Stores the token on this device. The text is cleaned and checked first; when `config` is given it is also checked against
 * GitHub, and "saved" is reported only when GitHub accepted it.
 */
export async function saveToken(user, {store, token, config, fetch, signal, host = config ? hostOf(config) : 'github'} = {}) {
  if (!isGM(user)) return denied();
  const problem = tokenProblem(token, host);
  if (problem) return {ok: false, kind: 'text', message: problem};
  if (config) {
    const checked = await verifyToken(user, {fetch, signal, token, config});
    if (!checked.ok) return checked;
  }
  await store.set(GITHUB_SETTINGS[tokenKey(host)], cleanToken(token));
  return {ok: true, message: config ? `${hostName(host)} accepted the token. It is kept on this device only.` : 'Token saved on this device only.', ...tokenStatus(user, {store, host})};
}

export async function removeToken(user, {store, host = 'github'} = {}) {
  if (!isGM(user)) return denied();
  await store.set(GITHUB_SETTINGS[tokenKey(host)], '');
  return {ok: true, message: 'Token removed from this device.', saved: false, masked: ''};
}

// ---------- Requests ----------
function makeContext(user, {store, fetch: fetchImpl, signal, host = 'github'} = {}) {
  const token = String(readStore(store, tokenKey(host), '') ?? '');
  const f = fetchImpl ?? globalThis.fetch?.bind(globalThis);
  return {token, fetch: f, signal, host};
}

/** One GET to api.github.com. The Authorization header is attached to nothing else. */
async function request(ctx, path, accept, what) {
  const gitlab = ctx.host === 'gitlab', service = hostName(ctx.host);
  if (!ctx.token) throw new PullError(`Save a ${service} token first (Settings, Token).`, 'token');
  if (!ctx.fetch) throw new PullError(`This browser cannot reach ${service} from here.`, 'network');
  if (ctx.signal?.aborted) throw cancelled();
  const url = `${gitlab ? GITLAB_API : GITHUB_API}${path}`;
  // 0.116.0: GitLab takes the token as a Bearer header too (its API allows that header from any site, so this works from Forge).
  const headers = gitlab ? {Accept: accept === RAW_ACCEPT ? '*/*' : 'application/json', Authorization: `Bearer ${ctx.token}`}
    : {Accept: accept, Authorization: `Bearer ${ctx.token}`, 'X-GitHub-Api-Version': API_VERSION};
  let res;
  try {
    res = await ctx.fetch(url, {
      method: 'GET', mode: 'cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctx.signal, headers
    });
  } catch (error) {
    if (error?.name === 'AbortError' || ctx.signal?.aborted) throw cancelled();
    throw new PullError(`Could not reach ${service}. Check your connection and try again.`, 'network');
  }
  if (!res.ok) {
    let bodyText = '';
    try { bodyText = (await res.text()).slice(0, 400); } catch { /* the status is enough */ }
    const mapped = gitlab ? mapGitlabError(res.status, {headers: res.headers, what}) : mapGithubError(res.status, {headers: res.headers, bodyText, what});
    const error = new PullError(scrub(mapped.message, ctx.token), mapped.kind);
    error.status = res.status;
    error.tooLarge = !gitlab && isTooLarge(res.status, bodyText);
    throw error;
  }
  return res;
}

const refQuery = ref => `?ref=${encodeURIComponent(ref)}`;

async function branchCommit(ctx, repo, branch) {
  if (ctx.host === 'gitlab') {
    const res = await request(ctx, `${projectPath(repo.full)}/repository/branches/${encodeURIComponent(branch)}`, JSON_ACCEPT, `the branch "${branch}"`);
    const sha = String((await res.json())?.commit?.id ?? '');
    if (!isSha(sha)) throw new PullError('GitLab sent an unexpected answer for the branch. Try again.', 'other');
    return sha;
  }
  const res = await request(ctx, `/repos/${repo.owner}/${repo.name}/commits/${encodePath(branch)}`, SHA_ACCEPT, `the branch "${branch}"`);
  const sha = (await res.text()).trim();
  if (!isSha(sha)) throw new PullError('GitHub sent an unexpected answer for the branch. Try again.', 'other');
  return sha;
}

/** Every file of the commit: Map path → {sha, size}. A repository too large to list in one answer is refused plainly. */
async function commitTree(ctx, repo, commit) {
  if (ctx.host === 'gitlab') {
    // GitLab lists 100 entries a page and gives no sizes; a file's size is checked once it is read (fileText).
    const entries = new Map();
    for (let page = 1, pages = 0; page; pages++) {
      if (pages >= MAX_TREE_PAGES) throw new PullError(`This project has more than ${MAX_TREE_PAGES * 100} files, too many to list for a pull. Use a smaller project (or a branch with fewer files) for packs.`, 'other');
      const res = await request(ctx, `${projectPath(repo.full)}/repository/tree?ref=${encodeURIComponent(commit)}&recursive=true&per_page=100&page=${page}`, JSON_ACCEPT, 'the repository contents');
      const data = await res.json();
      for (const e of Array.isArray(data) ? data : []) if (e?.type === 'blob' && typeof e.path === 'string' && isSha(e.id)) entries.set(e.path, {sha: e.id, size: 0});
      page = nextPage(res.headers);
    }
    return entries;
  }
  const res = await request(ctx, `/repos/${repo.owner}/${repo.name}/git/trees/${commit}?recursive=1`, JSON_ACCEPT, 'the repository contents');
  const data = await res.json();
  if (data?.truncated) throw new PullError('This repository is too large for GitHub to list in one request. Use a smaller repository (or a branch with fewer files) for packs.', 'other');
  const entries = new Map();
  for (const e of Array.isArray(data?.tree) ? data.tree : []) if (e?.type === 'blob' && typeof e.path === 'string' && isSha(e.sha)) entries.set(e.path, {sha: e.sha, size: Number(e.size) || 0});
  return entries;
}

/** One file's text, exactly as GitHub holds it. Large files go through the blobs API. */
async function fileText(ctx, repo, commit, path, entry) {
  if (ctx.host === 'gitlab') {
    // The blob is fixed by its id, so this is the file exactly as it is at the pulled commit.
    const res = await request(ctx, `${projectPath(repo.full)}/repository/blobs/${entry.sha}/raw`, RAW_ACCEPT, path);
    const text = await res.text();
    if (new TextEncoder().encode(text).length > MAX_FILE_BYTES) throw new PullError(`${path} is larger than 10 MB, the limit for a package file.`, 'other');
    return text;
  }
  const blob = () => request(ctx, `/repos/${repo.owner}/${repo.name}/git/blobs/${entry.sha}`, RAW_ACCEPT, path);
  let res;
  if (entry.size > BLOB_THRESHOLD) res = await blob();
  else {
    try { res = await request(ctx, `/repos/${repo.owner}/${repo.name}/contents/${encodePath(path)}${refQuery(commit)}`, RAW_ACCEPT, path); }
    catch (error) { if (error.tooLarge) res = await blob(); else throw error; }
  }
  return res.text();
}

async function pool(items, limit, worker, signal) {
  let next = 0;
  const run = async () => { while (next < items.length && !signal?.aborted) { const item = items[next++]; await worker(item); } };
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, run));
}

/** What resolveEntry needs to know about the repository: does a path exist, and which files of that bare name sit under a folder. */
function existence(entries) {
  const exists = path => entries.has(path);
  exists.under = (dir, name) => [...entries.keys()].filter(p => p.startsWith(dir ? `${dir}/` : '') && baseOf(p) === name);
  return exists;
}

/** The configured paths → manifest candidates and folder candidates in the tree. A path ending .json is a manifest; any other is a folder to search. */
function candidates(entries, paths) {
  const manifests = [], folders = [], problems = [];
  for (const path of paths) {
    if (/\.json$/i.test(path)) {
      if (entries.has(path)) manifests.push(path); else problems.push(`${baseOf(path)} was not found on that branch.`);
      continue;
    }
    const prefix = `${path}/`;
    const inside = [...entries.keys()].filter(p => p.startsWith(prefix));
    if (!inside.length) { problems.push(`The folder ${path} was not found on that branch.`); continue; }
    manifests.push(...inside.filter(looksLikeManifest).sort());
    folders.push(...new Set(inside.filter(p => /\.json$/i.test(p)).map(dirOf)));
  }
  return {manifests: [...new Set(manifests)], folders: [...new Set(folders)].sort(), problems};
}

/** A folder with no manifest as a pack: its .json files in name order, gathering node files left for the Ledger. */
function folderPack(entries, dir) {
  const {files, ledger} = folderFiles(entries.keys(), dir);
  return {id: `${FOLDER_PREFIX}${dir}`, kind: 'folder', manifestPath: null, manifestSha: null, label: readableName(dir), folder: baseOf(dir),
    files: files.map(path => ({path, sha: entries.get(path).sha, size: entries.get(path).size, missing: false})), ledgerFiles: ledger, invalid: 0};
}

/** Reads each manifest (and builds each folder pack) among `ids`, keeping the order of `ids`. */
async function resolvePacks(ctx, repo, commit, entries, ids) {
  const notes = [], exists = existence(entries), manifests = ids.filter(id => !id.startsWith(FOLDER_PREFIX)), bodies = new Map();
  await pool(manifests.slice(0, MAX_MANIFESTS), CONCURRENCY, async path => {
    bodies.set(path, await fileText(ctx, repo, commit, path, entries.get(path)));
  }, ctx.signal);
  if (ctx.signal?.aborted) throw cancelled();
  const packs = [];
  for (const id of ids) {
    if (id.startsWith(FOLDER_PREFIX)) {
      const dir = id.slice(FOLDER_PREFIX.length);
      const pack = folderPack(entries, dir);
      if (pack.files.length) packs.push(pack); else notes.push(`${readableName(dir)} has no JSON files to pull.`);
      continue;
    }
    if (!bodies.has(id)) continue;
    const manifest = readManifest(bodies.get(id), id, exists);
    if (!manifest.ok) { notes.push(`${baseOf(id)} ${manifest.message}`); continue; }
    const files = manifest.files.map(f => ({path: f.path, sha: entries.get(f.path)?.sha ?? null, size: entries.get(f.path)?.size ?? 0, missing: !f.found}));
    if (manifest.invalid.length) notes.push(`${baseOf(id)} lists ${manifest.invalid.length} entr${manifest.invalid.length === 1 ? 'y' : 'ies'} that are not paths inside the repository (${manifest.invalid.slice(0, 3).join(', ')}).`);
    packs.push({id, kind: 'manifest', manifestPath: id, manifestSha: entries.get(id).sha, label: manifest.label, files, ledgerFiles: [], invalid: manifest.invalid.length});
  }
  if (manifests.length > MAX_MANIFESTS) notes.push(`Only the first ${MAX_MANIFESTS} manifests are read. Narrow the path to see the others.`);
  return {packs, notes};
}

function fail(error, host = 'github') {
  if (error instanceof PullError) return {ok: false, message: error.message, kind: error.kind, cancelled: error.kind === 'cancelled'};
  return {ok: false, message: `Something went wrong talking to ${hostName(host)}. Nothing in your world changed.`, kind: 'other'};
}

const checkInput = input => {
  const checked = validateConfig(input);
  if (!checked.ok) return checked;
  return {ok: true, host: hostOf(checked.config), repo: {owner: checked.owner, name: checked.name, full: checked.config.repo}, config: checked.config};
};

/**
 * Find the packs: the manifests under the saved paths, each with the files it lists. Reads the branch, the file list and
 * the manifests only (no pack file). → {ok, commit, packs:[{id, manifestPath, label, files:[{path, sha, size, missing}]}], notes}
 */
export async function findPacks(user, {store, fetch, signal, config} = {}) {
  if (!isGM(user)) return denied({packs: []});
  try {
    const input = checkInput(config ?? loadConfig(user, {store}).config);
    if (!input.ok) return input;
    const ctx = makeContext(user, {store, fetch, signal, host: input.host});
    const commit = await branchCommit(ctx, input.repo, input.config.branch);
    const entries = await commitTree(ctx, input.repo, commit);
    const found = candidates(entries, input.config.paths), problems = found.problems;
    const read = await resolvePacks(ctx, input.repo, commit, entries, found.manifests);
    const notes = [...read.notes];
    // A folder becomes a pack of its own only when no manifest lists its files and it has none of its own.
    const listed = new Set(read.packs.flatMap(p => p.files.map(f => f.path)));
    const folderIds = found.folders.filter(dir => {
      if ([...entries.keys()].some(p => dirOf(p) === dir && looksLikeManifest(p))) return false;
      const own = folderFiles(entries.keys(), dir);
      return own.files.length > 0 && !own.files.some(f => listed.has(f));
    }).map(dir => `${FOLDER_PREFIX}${dir}`);
    const extra = await resolvePacks(ctx, input.repo, commit, entries, folderIds);
    const packs = [...read.packs, ...extra.packs];
    notes.push(...extra.notes);
    const all = [...problems, ...notes];
    if (!packs.length) return {ok: false, message: all[0] ?? 'No pack manifest was found.', notes: all, commit, packs: []};
    return {ok: true, commit, packs, notes: all};
  } catch (error) { return {...fail(error, hostOf(config ?? loadConfig(user, {store}).config)), packs: []}; }
}

/**
 * Pull the chosen packs (by manifest path): every listed file, in manifest order, at one commit, four at a time.
 * onProgress({path, status, done, total}) with status waiting | reading | done | failed | ledger | skipped.
 * → {ok, commit, files:[{path, pack, body, size, sha, ledger}], failed:[{path, message}], notes, state}
 * `state` is what to remember for Check for updates (see recordPull); `ok` is false if any file could not be read.
 */
export async function pullPacks(user, {store, fetch, signal, config, manifestPaths, onProgress = () => {}, concurrency = CONCURRENCY} = {}) {
  if (!isGM(user)) return denied({files: [], failed: []});
  const controller = new AbortController();
  const relay = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener?.('abort', relay);
  try {
    const input = checkInput(config ?? loadConfig(user, {store}).config);
    if (!input.ok) return {...input, files: [], failed: []};
    if (!manifestPaths?.length) return {ok: false, message: 'Tick at least one pack to pull.', files: [], failed: []};
    const ctx = makeContext(user, {store, fetch, signal: controller.signal, host: input.host});
    const commit = await branchCommit(ctx, input.repo, input.config.branch);
    const entries = await commitTree(ctx, input.repo, commit);
    const {packs, notes} = await resolvePacks(ctx, input.repo, commit, entries, manifestPaths.filter(p => (p.startsWith(FOLDER_PREFIX) ? true : entries.has(p))));
    const missingPacks = manifestPaths.filter(p => !packs.some(pk => pk.id === p));
    if (missingPacks.length) return {ok: false, message: notes[0] ?? `${missingPacks[0].replace(FOLDER_PREFIX, '')} is no longer a pack on that branch. Find packs again.`, notes, files: [], failed: []};

    const jobs = [], seen = new Set(), failed = [];
    for (const pack of packs) for (const f of pack.files) {
      if (seen.has(f.path)) continue;
      seen.add(f.path);
      if (f.missing) failed.push({path: f.path, message: `${f.path} is listed in the manifest but is not in the repository.`});
      else jobs.push({...f, pack: pack.id});
    }
    if (jobs.length + failed.length > MAX_FILES) return {ok: false, message: `These packs list ${jobs.length + failed.length} files; one pull handles at most ${MAX_FILES}. Pull the packs separately.`, files: [], failed: []};
    const total = jobs.length;
    let done = 0;
    const bodies = new Map(), skipped = [];
    let stop = null;
    const emit = (path, status) => onProgress({path, status, done, total});
    for (const f of failed) { emit(f.path, 'failed'); }
    jobs.forEach(j => emit(j.path, 'waiting'));
    await pool(jobs, Math.max(1, Math.min(concurrency, CONCURRENCY)), async job => {
      if (controller.signal.aborted) return;
      if (!/\.json$/i.test(job.path)) { skipped.push(job.path); done++; emit(job.path, 'skipped'); return; }
      if (job.size > MAX_FILE_BYTES) { failed.push({path: job.path, message: `${job.path} is larger than 10 MB, the limit for a package file.`}); done++; emit(job.path, 'failed'); return; }
      emit(job.path, 'reading');
      try { bodies.set(job.path, await fileText(ctx, input.repo, commit, job.path, job)); done++; emit(job.path, 'done'); }
      catch (error) {
        if (error.kind === 'cancelled' || controller.signal.aborted) { return; }
        done++; failed.push({path: job.path, message: `${job.path}: ${error.message}`}); emit(job.path, 'failed');
        // A bad token, no access or a rate limit would fail every remaining file the same way: stop now, say it once.
        if (['token', 'access', 'rate', 'network'].includes(error.kind)) { stop = error; controller.abort(); }
      }
    }, controller.signal);
    if (stop) return {ok: false, message: stop.message, kind: stop.kind, files: [], failed, notes};
    if (signal?.aborted) return {ok: false, cancelled: true, message: 'Cancelled. Nothing in your world changed.', files: [], failed: [], notes};

    const files = [];
    for (const job of jobs) {
      const body = bodies.get(job.path);
      if (body === undefined) continue;
      let ledger = false;
      try { ledger = LEDGER_SCHEMA.test(String(JSON.parse(body)?.schema ?? '')); }
      catch { failed.push({path: job.path, message: `${job.path} is not valid JSON.`}); emit(job.path, 'failed'); continue; }
      if (ledger) emit(job.path, 'ledger');
      files.push({path: job.path, pack: job.pack, body, size: job.size, sha: job.sha, ledger});
    }
    const state = {commit, at: new Date().toISOString(), packs: Object.fromEntries(packs.map(p => [p.id, {
      label: p.label, manifestSha: p.manifestSha, files: Object.fromEntries(p.files.filter(f => f.sha).map(f => [f.path, f.sha]))
    }]))};
    const ledgerListed = packs.flatMap(p => p.ledgerFiles ?? []);
    const result = {commit, files, failed, ledgerListed, notes: [...notes, ...(skipped.length ? [`${skipped.length} listed file${skipped.length === 1 ? ' is' : 's are'} not JSON and ${skipped.length === 1 ? 'was' : 'were'} skipped.`] : [])], state, skipped};
    if (failed.length) return {ok: false, message: `${failed.length} file${failed.length === 1 ? '' : 's'} could not be read, so nothing was sent to Sync. A pack that is only partly read could delete records.`, ...result, files: []};
    return {ok: true, ...result};
  } catch (error) { return {...fail(error, hostOf(config ?? loadConfig(user, {store}).config)), files: [], failed: []}; }
  finally { signal?.removeEventListener?.('abort', relay); }
}

/**
 * The fetched files as File-like objects, byte for byte what GitHub sent, for Sync from package's input stage
 * (readSyncInput). Gathering node files are left out: the Profession Ledger imports them.
 */
export function syncFiles(user, {files} = {}) {
  if (!isGM(user)) return denied({files: [], ledger: []});
  const usable = (files ?? []).filter(f => !f.ledger);
  const encoder = new TextEncoder();
  return {
    ok: true,
    ledger: (files ?? []).filter(f => f.ledger).map(f => f.path),
    files: usable.map(f => ({name: f.path, size: f.size || encoder.encode(f.body).length, text: async () => f.body, arrayBuffer: async () => encoder.encode(f.body).buffer, github: true}))
  };
}

// ---------- Remembering a pull, and Check for updates (no secrets stored) ----------
const stateKey = config => `${hostOf(config) === 'gitlab' ? 'gitlab:' : ''}${config.repo}@${config.branch}`;

/** Keeps the commit and each file's blob SHA of a finished pull, per repository and branch. */
export async function recordPull(user, {store, config, state} = {}) {
  if (!isGM(user)) return denied();
  const all = {...(readStore(store, 'state', {}) ?? {})};
  const key = stateKey(config);
  all[key] = {commit: state.commit, at: state.at, packs: {...(all[key]?.packs ?? {}), ...state.packs}};
  await store.set(GITHUB_SETTINGS.state, all);
  return {ok: true};
}

export function lastPull(user, {store, config} = {}) {
  if (!isGM(user)) return denied({last: null});
  const entry = readStore(store, 'state', {})?.[stateKey(config)] ?? null;
  return {ok: true, last: entry};
}

/**
 * Compares the branch with the last pull, file by file (blob SHAs). One request when the branch has not moved.
 * → {ok, upToDate, changed, packs:[{id, label, changed, added, removed, upToDate}], commit}
 */
export async function checkForUpdates(user, {store, fetch, signal, config} = {}) {
  if (!isGM(user)) return denied({packs: []});
  try {
    const input = checkInput(config ?? loadConfig(user, {store}).config);
    if (!input.ok) return input;
    const last = readStore(store, 'state', {})?.[stateKey(input.config)];
    if (!last?.packs || !Object.keys(last.packs).length) return {ok: false, message: 'Nothing has been pulled from this repository and branch yet, so there is nothing to compare.', packs: []};
    const ctx = makeContext(user, {store, fetch, signal, host: input.host});
    const commit = await branchCommit(ctx, input.repo, input.config.branch);
    const quiet = Object.entries(last.packs).map(([id, p]) => ({id, label: p.label, changed: 0, added: 0, removed: 0, upToDate: true}));
    if (commit === last.commit) return {ok: true, upToDate: true, changed: 0, packs: quiet, commit};
    const entries = await commitTree(ctx, input.repo, commit);
    const packs = [];
    for (const [id, was] of Object.entries(last.packs)) {
      const isFolder = id.startsWith(FOLDER_PREFIX);
      if (!isFolder && !entries.has(id)) { packs.push({id, label: was.label, changed: Object.keys(was.files).length, added: 0, removed: Object.keys(was.files).length, upToDate: false, gone: true}); continue; }
      let paths = Object.keys(was.files);
      if (isFolder) paths = folderFiles(entries.keys(), id.slice(FOLDER_PREFIX.length)).files;
      // The manifest itself changed: its list of files may have too, so read it again.
      else if (entries.get(id).sha !== was.manifestSha) {
        const read = readManifest(await fileText(ctx, input.repo, commit, id, entries.get(id)), id, existence(entries));
        if (read.ok) paths = read.files.map(f => f.path);
      }
      const wasPaths = Object.keys(was.files);
      const changed = paths.filter(p => wasPaths.includes(p) && entries.get(p)?.sha !== was.files[p]).length;
      const added = paths.filter(p => !wasPaths.includes(p)).length;
      const removed = wasPaths.filter(p => !paths.includes(p)).length;
      // The manifest file is part of the pack: a change to it alone counts as one changed file.
      const manifestOnly = !isFolder && entries.get(id).sha !== was.manifestSha && changed + added + removed === 0 ? 1 : 0;
      packs.push({id, label: was.label, changed: changed + manifestOnly, added, removed, upToDate: changed + added + removed + manifestOnly === 0});
    }
    const total = packs.reduce((sum, p) => sum + p.changed + p.added + p.removed, 0);
    return {ok: true, upToDate: total === 0, changed: total, packs, commit};
  } catch (error) { return {...fail(error, hostOf(config ?? loadConfig(user, {store}).config)), packs: []}; }
}
