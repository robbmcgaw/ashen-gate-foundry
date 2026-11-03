/**
 * Reads what is STORED for a setting key, whether or not the module that owns it is active or has registered it.
 * Returns {found, value, invalid}: found true/false, or null when this Foundry gives no way to look (unknown). Never throws, never writes.
 *   client scope: the browser's localStorage under "<namespace>.<key>" (how Foundry keeps client settings)
 *   world / user scope: the Setting documents Foundry loaded (a user-scope row belongs to one user id; checked against the 14.367 source)
 * `invalid` is true when something is stored but is not parseable JSON. Foundry stores every value as JSON text.
 */
const parse = text => {
  if (typeof text !== 'string') return { found: true, value: text, invalid: false };
  try { return { found: true, value: JSON.parse(text), invalid: false }; } catch { return { found: true, value: undefined, invalid: true }; }
};

export function readClientRaw({ namespace, key, storage = globalThis.localStorage }) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return { found: null };
    const text = storage.getItem(`${namespace}.${key}`);
    return text === null || text === undefined ? { found: false } : parse(text);
  } catch { return { found: null }; }
}

/** The Setting documents Foundry loaded (game.settings.storage.get('world'); the user scope shares it). */
const settingRows = game => game?.settings?.storage?.get?.('world') ?? game?.settings?.storage?.get?.('user') ?? null;

/**
 * World and user rows are Setting documents whose `value` Foundry has already parsed from its JSON text (JSONField), so it is used as is.
 * WorldSettings#getSetting(key, userId) finds a row by key and owner (null for a world setting), registered or not.
 */
export function readWorldRaw({ game, namespace, key, userId = null }) {
  try {
    const coll = settingRows(game);
    if (!coll || typeof coll.getSetting !== 'function') return { found: null };
    const doc = coll.getSetting(`${namespace}.${key}`, userId);
    return doc === undefined || doc === null ? { found: false } : { found: true, value: doc.value, invalid: false };
  } catch { return { found: null }; }
}

/** One reader for any scope. */
export function readRaw({ game, scope, namespace, key, userId = null, storage }) {
  if (scope === 'client') return readClientRaw({ namespace, key, storage });
  return readWorldRaw({ game, namespace, key, userId: scope === 'user' ? (userId ?? game?.user?.id ?? null) : null });
}
