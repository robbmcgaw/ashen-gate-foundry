/**
 * GitLab (0.116.0): the pure helpers Pull from GitLab and Back up world to GitLab share. Nothing here touches the network, a
 * setting or a document. GitLab is a second service next to GitHub: a saved setting without `host: 'gitlab'` still means
 * GitHub, and each service keeps its own token, so a token is only ever sent to the service it was made for.
 */
export const GITLAB_API = 'https://gitlab.com/api/v4';
export const GITLAB_WEB = 'https://gitlab.com';
export const HOSTS = Object.freeze(['gitlab', 'github']);
/**
 * The service a saved or typed setting names. An explicit host wins. A setting with a repository but no host was saved before
 * 0.116.0 and is GitHub; a setting with nothing in it (a new device) is GitLab.
 */
export const hostOf = config => {
  if (config?.host === 'gitlab' || config?.host === 'github') return config.host;
  return String(config?.repo ?? '').trim() ? 'github' : 'gitlab';
};
export const hostName = host => (host === 'gitlab' ? 'GitLab' : 'GitHub');

const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,254}$/;
/** "group/project" or "group/subgroup/project" → {ok, repo} or {ok:false, message}. A web address, a space or ".git" is refused. */
export function parseGitlabRepo(text) {
  const value = String(text ?? '').trim();
  const parts = value.split('/');
  const bad = parts.length < 2 || parts.length > 20 || parts.some(p => !SEGMENT.test(p) || p.endsWith('.') || /\.git$|\.atom$/i.test(p));
  if (bad) return {ok: false, message: 'Enter the GitLab project as group/project, for example ashen-gate-group/ashen-gate-supplement (no web address).'};
  return {ok: true, repo: value, owner: parts.slice(0, -1).join('/'), name: parts[parts.length - 1]};
}

/** The project part of an API path: the whole "group/project" encoded as one segment, as GitLab expects. */
export const projectPath = repo => `/projects/${encodeURIComponent(String(repo))}`;

/** The page GitLab says comes next (X-Next-Page), or 0 when this was the last one. */
export function nextPage(headers) {
  let raw = null;
  try { raw = headers?.get?.('x-next-page') ?? null; } catch { raw = null; }
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Errors → {kind, message}. Only our own wording is used; nothing from GitLab's reply and never the token. */
export function mapGitlabError(status, {headers, what = 'that', now = Date.now()} = {}) {
  const header = name => { try { return headers?.get?.(name) ?? null; } catch { return null; } };
  if (status === 401) return {kind: 'token', message: 'GitLab did not accept the token. It may have expired or been revoked, or it was not copied completely. Make a new token on GitLab, then save it here.'};
  if (status === 429) {
    const retry = Number(header('retry-after')), reset = Number(header('ratelimit-reset'));
    let when = '';
    if (Number.isFinite(retry) && retry > 0) when = ` Try again in about ${Math.max(1, Math.ceil(retry))} second${retry > 1 ? 's' : ''}.`;
    else if (Number.isFinite(reset) && reset * 1000 > now) when = ` Try again after ${new Date(reset * 1000).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}.`;
    return {kind: 'rate', message: `GitLab is limiting requests from this token right now.${when || ' Wait a little and try again.'}`};
  }
  if (status === 403) return {kind: 'access', message: 'GitLab says this token may not do that. Check that the token has the read_api scope (to pull) or the api scope (to back up), and that it has not expired.'};
  if (status === 404) return {kind: 'missing', message: `GitLab could not find ${what}. Check the project, branch and path. A token that cannot see a private project also gets "not found".`};
  if (status >= 500) return {kind: 'server', message: `GitLab had a problem (error ${status}). Try again in a moment.`};
  return {kind: 'other', message: `GitLab could not complete the request (error ${status}).`};
}

/**
 * Git's own id for a file's content (SHA-1 of "blob <bytes>\0<content>"), the same id GitLab lists for a file. Used to tell
 * an unchanged file from a changed one before anything is sent. Needs Web Crypto (every browser on https, and Node 20+).
 */
export async function gitBlobSha(text) {
  const body = new TextEncoder().encode(String(text ?? ''));
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head, 0); all.set(body, head.length);
  const digest = await globalThis.crypto.subtle.digest('SHA-1', all);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
