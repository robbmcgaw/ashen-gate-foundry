/**
 * Pull from GitLab (0.59.0; GitLab only since 0.118.0): the pure helpers. Nothing here touches the network, a setting or a document, so the GM check
 * lives in pack-pull.js, which is the only caller. Repository, branch and path strings come from the GM's own input and
 * are validated before they reach a URL; errors are worded here so no token can ever be part of one.
 */

import {parseGitlabRepo} from './gitlab-paths.js';

const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const FORBIDDEN_BRANCH = /[\u0000- \u007f~^:?*[\\]|\.\.|@\{|\/\/|\.lock$|[./]$|^[/.-]/;

export const MAX_PATH_LINES = 8;
export const MAX_PATH_LENGTH = 300;


/** A branch name git would accept; empty means main. */
export function parseBranch(text) {
  const value = String(text ?? '').trim() || 'main';
  if (value.length > 200 || FORBIDDEN_BRANCH.test(value)) return {ok: false, message: `That branch name is not valid. Use the name exactly as GitLab shows it, for example main.`};
  return {ok: true, branch: value};
}

/** A path inside the repository: no leading slash, no "." or ".." parts, no backslash. Returns '' for an invalid one. */
export function cleanPath(text) {
  const value = String(text ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (!value || value.length > MAX_PATH_LENGTH || /[\\\u0000-\u001f\u007f]/.test(value)) return '';
  const parts = value.split('/');
  return parts.some(part => !part || part === '.' || part === '..') ? '' : value;
}

/** The textarea (one path per line) → {ok, paths} or {ok:false, message}. A path may be a folder or a manifest .json file. */
export function parsePaths(text) {
  const lines = String(text ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!lines.length) return {ok: false, message: 'Enter the folder (or manifest file) of the pack, for example the folder that holds its manifest.'};
  if (lines.length > MAX_PATH_LINES) return {ok: false, message: `Enter at most ${MAX_PATH_LINES} pack paths.`};
  const paths = [];
  for (const line of lines) {
    const path = cleanPath(line);
    if (!path) return {ok: false, message: `"${line.slice(0, 60)}" is not a valid path. Use a folder or file path inside the repository, such as folder/subfolder, with no leading slash and no "..".`};
    if (!paths.includes(path)) paths.push(path);
  }
  return {ok: true, paths};
}

/** The GM's form → {ok, config:{repo, branch, paths}} or {ok:false, message}. */
export function validateConfig(input) {
  const repo = parseGitlabRepo(input?.repo);
  if (!repo.ok) return repo;
  const branch = parseBranch(input?.branch);
  if (!branch.ok) return branch;
  const paths = parsePaths(Array.isArray(input?.paths) ? input.paths.join('\n') : input?.paths);
  if (!paths.ok) return paths;
  return {ok: true, config: {repo: repo.repo, branch: branch.branch, paths: paths.paths}, owner: repo.owner, name: repo.name};
}

/** Each path segment encoded, so a space or # in a folder name cannot change the request. */
export const encodePath = path => String(path).split('/').map(encodeURIComponent).join('/');
export const isSha = value => SHA.test(String(value ?? ''));
export const dirOf = path => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
export const baseOf = path => path.slice(path.lastIndexOf('/') + 1);

/**
 * A manifest entry, resolved against the manifest's folder. "./a.json", "sub/b.json" and "../c.json" all work; a path that
 * would climb out of the repository, or that is a URL, is refused. A leading "/" means from the repository root.
 * Returns the repository path or null.
 */
export function resolveRelative(dir, entry) {
  let raw = typeof entry === 'string' ? entry : (typeof entry?.path === 'string' ? entry.path : '');
  raw = raw.trim();
  if (!raw || raw.length > MAX_PATH_LENGTH + 200 || /[\\\u0000-\u001f\u007f]|^[A-Za-z][A-Za-z0-9+.-]*:|\?|#/.test(raw)) return null;
  const out = raw.startsWith('/') ? [] : (dir ? dir.split('/') : []);
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!out.length) return null; out.pop(); } else out.push(part);
  }
  return out.length ? out.join('/') : null;
}

/**
 * One manifest entry → the repository path to read. A manifest may list repo-root paths (as a pack built in the repository
 * does), paths relative to its own folder, or bare file names (as in a ZIP). With the repository's file list the entry is
 * tried root-relative first, then manifest-folder-relative, then (for a bare name) as the one file of that name under the
 * manifest's folder. With no file list it is manifest-relative. Never climbs out of the repository. → {path, found} or null.
 */
export function resolveEntry(dir, entry, exists) {
  const rootPath = resolveRelative('', typeof entry === 'string' ? entry.replace(/^\/+/, '') : entry);
  const folderPath = resolveRelative(dir, entry);
  if (!rootPath && !folderPath) return null;
  if (typeof exists !== 'function') return {path: folderPath ?? rootPath, found: true};
  for (const path of [rootPath, folderPath]) if (path && exists(path)) return {path, found: true};
  const raw = typeof entry === 'string' ? entry : entry?.path;
  if (typeof raw === 'string' && !raw.includes('/') && typeof exists.under === 'function') {
    const hits = exists.under(dir, raw);
    if (hits.length === 1) return {path: hits[0], found: true};
  }
  // Not in the repository: report the reading that matches how the manifest wrote it (root-style when it starts with its own folder).
  return {path: rootPath && dir && (rootPath === dir || rootPath.startsWith(`${dir}/`)) ? rootPath : (folderPath ?? rootPath), found: false};
}

const stripDate = text => text.replace(/[-_ ]?\d{4}[-_]\d{2}[-_]\d{2}(?:[-_]\d{2}[-_]?\d{2})?/g, '');
/** "ALPHA_IMPORT_MANIFEST_2026-10-22.json" → "Alpha import"; "sandbox-v0.1.0" → "Sandbox v0.1.0". */
export function readableName(fileOrFolder) {
  let text = baseOf(String(fileOrFolder ?? '')).replace(/\.(?:json|md|txt)$/i, '');
  text = stripDate(text).replace(/[_]+/g, ' ').replace(/(^|[ -])manifest(?=$|[ -])/gi, ' ').replace(/(?<![\d.v])-+(?![\d])/g, ' ').replace(/\s+/g, ' ').trim();
  text = text || baseOf(String(fileOrFolder ?? ''));
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase().replace(/\bv(\d)/g, 'v$1');
}

/** A manifest body → {ok, files:[{path, found}] in order, invalid:[entries that could not be resolved], label}. */
export function readManifest(body, manifestPath, exists) {
  let data;
  try { data = JSON.parse(body); } catch { return {ok: false, message: 'is not valid JSON.'}; }
  if (!data || typeof data !== 'object' || Array.isArray(data) || !/^ag-[a-z-]*manifest\//.test(String(data.schema ?? '')) || !Array.isArray(data.ordered_files))
    return {ok: false, message: 'is not a pack manifest (it has no list of ordered files).'};
  const dir = dirOf(manifestPath), files = [], invalid = [];
  for (const entry of data.ordered_files) {
    const hit = resolveEntry(dir, entry, exists);
    if (!hit) invalid.push(String(typeof entry === 'string' ? entry : entry?.path ?? '').slice(0, 80));
    else if (!files.some(f => f.path === hit.path)) files.push(hit);
  }
  const text = key => (typeof data[key] === 'string' && data[key].trim() ? data[key].trim() : '');
  const named = ['title', 'name', 'pack_name', 'package_name', 'description'].map(text).find(Boolean);
  const version = text('version') || text('pack_version');
  const base = (named && named.length <= 70 ? named : named ? `${named.slice(0, 67)}\u2026` : readableName(manifestPath));
  return {ok: true, files, invalid, label: version && !base.includes(version) ? `${base} v${version.replace(/^v/i, '')}` : base};
}

/** Gathering node files (the Profession Ledger imports them) are named like S01.gathering-nodes.json. */
export const isGatheringNodeFile = path => /gathering[-_ ]?nodes[^/]*\.json$/i.test(path);
export const FOLDER_PREFIX = 'folder:';
/** The .json files directly in a folder, in plain name order, without gathering node files: a pack that has no manifest. */
export function folderFiles(paths, dir) {
  const prefix = dir ? `${dir}/` : '';
  const direct = [...paths].filter(p => p.startsWith(prefix) && !p.slice(prefix.length).includes('/') && /\.json$/i.test(p) && !looksLikeManifest(p));
  const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return {files: direct.filter(p => !isGatheringNodeFile(p)).sort(byCode), ledger: direct.filter(isGatheringNodeFile).sort(byCode)};
}

/** Pack manifests are named like pack-manifest.json or manifest_v0.1.json. */
export const looksLikeManifest = path => /manifest[^/]*\.json$/i.test(path);



/** The token shown back to the GM: never the token, only whether one is kept and how it ends. */
export function maskToken(token) {
  const value = String(token ?? '');
  if (!value) return '';
  return value.length >= 20 ? `••••••••${value.slice(-4)}` : '••••••••';
}

/**
 * What a paste of a token really holds: invisible and whitespace characters (a trailing newline, a zero-width space from a
 * web page), wrapping quotes or backticks and a leading "Bearer " are removed before anything is checked or saved.
 */
export function cleanToken(text) {
  let value = String(text ?? '').replace(/[\u200b-\u200f\u2060\ufeff\u00a0]/g, '').trim();
  value = value.replace(/^(?:authorization:\s*)?(?:bearer|token)\s+/i, '');
  value = value.replace(/^["'`\u2018\u2019\u201c\u201d<]+|["'`\u2018\u2019\u201c\u201d>;,]+$/g, '');
  return value.replace(/\s+/g, '');
}

/**
 * Why pasted text cannot be a token, in words that say what was wrong with the TEXT (as opposed to GitLab refusing a real
 * token). Empty string when it looks like one. Never repeats the text.
 */
export function tokenProblem(text) {
  const value = cleanToken(text);
  // A GitLab token (glpat-…) may contain dots in its newer formats.
  if (!value) return 'The token box is empty. Paste the token exactly as GitLab showed it.';
  if (/[^A-Za-z0-9_.-]/.test(value)) return 'The pasted text does not look like a GitLab token: it contains characters a token never has (such as \u2022 or a slash). The box may hold a masked value or a saved password. Paste the token itself.';
  if (value.length < 20) return `The pasted text does not look like a GitLab token: it is only ${value.length} characters long. A GitLab token starts with glpat- and is longer. It may be a password or a cut-off copy.`;
  if (value.length > 255) return 'The pasted text does not look like a token: it is too long. Paste only the token.';
  return '';
}

/** Removes any occurrence of the token from text, as a last guard for text that is about to be shown or logged. */
export function scrub(text, token) {
  const value = String(text ?? '');
  return token ? value.split(String(token)).join('••••') : value;
}

/** The plain sentence for a checkForUpdates result ({ok, upToDate, changed, packs:[{label, changed, added, removed, gone}]}). */
export function updateSummary(result) {
  if (!result?.ok) return result?.message ?? '';
  if (result.upToDate) return 'Up to date: nothing has changed since your last pull.';
  const changed = result.packs.filter(p => p.changed + p.added + p.removed > 0 || p.gone);
  return `${result.changed} file${result.changed === 1 ? '' : 's'} changed since your last pull (${changed.map(p => `${p.label}: ${p.changed + p.added + p.removed}`).join(', ')}).`;
}
