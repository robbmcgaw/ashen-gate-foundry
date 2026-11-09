// A pretend GitLab REST API for the Manager suite (0.118.0): the read side for Pull, the write side for Back up.
// Not a test file itself (no .test.mjs); the suites import it. Synthetic data only.
import {gitBlobSha} from '../scripts/gitlab-paths.js';

export const sha = n => String(n).padStart(40, '0');
export const res = (status, body, headers = {}) => ({ok: status < 300, status, headers: {get: k => headers[k.toLowerCase()] ?? null},
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), json: async () => (typeof body === 'string' ? JSON.parse(body) : body)});
export const API = 'https://gitlab.com/api/v4';
const enc = p => encodeURIComponent(p);

/**
 * Read side: `files` {path: body} on one commit; the tree is served `perPage` entries a page with X-Next-Page.
 * `fail` maps a path fragment to [status, body] for every request whose path contains it.
 */
export function fakeGitlab(files, {project = 'group/project', commit = 'c'.repeat(40), perPage = 100, fail = {}} = {}) {
  const calls = [], blobs = new Map(), tree = [];
  let n = 1;
  for (const [path, body] of Object.entries(files)) { const s = sha(n++); blobs.set(s, body); tree.push({id: s, type: 'blob', path, mode: '100644'}); }
  const base = `/api/v4/projects/${enc(project)}`;
  const fetch = async (url, opts = {}) => {
    calls.push({url, opts});
    const u = new URL(url), p = u.pathname;
    for (const [frag, r] of Object.entries(fail)) if (p.includes(frag)) return res(...r);
    if (!p.startsWith(base)) return res(404, {});
    const rest = p.slice(base.length);
    if (rest === '') return res(200, {path_with_namespace: project, visibility: 'private', default_branch: 'main'});
    let m = /^\/repository\/branches\/(.+)$/.exec(rest);
    if (m) return res(200, {name: decodeURIComponent(m[1]), commit: {id: commit}});
    if (rest === '/repository/tree') {
      const page = Number(u.searchParams.get('page') || 1), start = (page - 1) * perPage;
      return res(200, tree.slice(start, start + perPage), start + perPage < tree.length ? {'x-next-page': String(page + 1)} : {'x-next-page': ''});
    }
    m = /^\/repository\/blobs\/([0-9a-f]{40})\/raw$/.exec(rest);
    if (m) return blobs.has(m[1]) ? res(200, blobs.get(m[1])) : res(404, {});
    return res(404, {});
  };
  return {fetch, calls, tree, shaOf: path => tree.find(t => t.path === path)?.id};
}

/**
 * Write side for Back up world: `onBranch` {path: text} already on the backup branch, `onDefault` on the default branch.
 * committed() -> the files of the one commit ({path, action, content}); requests are recorded in `calls`.
 */
export function fakeGitlabWrite({project = 'owner/priv', visibility = 'private', defaultBranch = 'main', branchExists = true, onBranch = {}, onDefault = {}, level = 40, fail = {}} = {}) {
  const calls = [];
  const base = `/api/v4/projects/${enc(project)}`;
  const fetch = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({url, method: opts.method ?? 'GET', auth: opts.headers?.Authorization, body, opts});
    const u = new URL(url), p = u.pathname;
    for (const [frag, r] of Object.entries(fail)) if (p.includes(frag) && (!r[2] || r[2] === opts.method)) return res(r[0], r[1]);
    if (!p.startsWith(base)) return res(404, {});
    const rest = p.slice(base.length);
    if (rest === '') return res(200, {visibility, default_branch: defaultBranch, permissions: {project_access: {access_level: level}, group_access: null}});
    if (/^\/repository\/branches\/.+$/.test(rest) && opts.method === 'GET') return branchExists ? res(200, {commit: {id: sha(1)}}) : res(404, {});
    if (rest === '/repository/branches' && opts.method === 'POST') return res(201, {name: u.searchParams.get('branch')});
    if (rest === '/repository/tree') {
      const files = u.searchParams.get('ref') === defaultBranch && !branchExists ? onDefault : onBranch;
      const entries = await Promise.all(Object.entries(files).map(async ([path, text]) => ({path, type: 'blob', id: await gitBlobSha(text)})));
      return entries.length ? res(200, entries) : res(404, {message: '404 Tree Not Found'});
    }
    if (rest === '/repository/commits' && opts.method === 'POST') return res(201, {id: sha(7), web_url: `https://gitlab.com/${project}/-/commit/${sha(7)}`});
    return res(404, {});
  };
  const commits = () => calls.filter(c => c.url.endsWith('/repository/commits') && c.method === 'POST');
  const committed = () => (commits()[0]?.body?.actions ?? []).map(a => ({path: a.file_path, action: a.action, content: a.content}));
  return {fetch, calls, commits, committed, writes: () => calls.filter(c => c.method !== 'GET')};
}
