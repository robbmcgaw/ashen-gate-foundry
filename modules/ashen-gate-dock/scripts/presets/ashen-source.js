/**
 * Where General Manager kept the settings the Dock took over (namespace `ashen-gate-manager`, SAME key names). Read-only: nothing in that
 * namespace is ever written, deleted or re-registered by the Dock. Used by the resolver (read-through) and the migration.
 */
import { readRaw } from '../rawstore.js';
import { policyFromLegacy, isEverything, serializePolicy } from '../sidebar-policy.js';

export const SOURCE_NAMESPACE = 'ashen-gate-manager';
/** Keys Manager never had under these names (or that stay with Manager). */
const NOT_COPIED = new Set(['migrationMarker']);
/** The three settings the sidebar checklist replaced in Manager 0.84.0. */
export const LEGACY_TAB_KEYS = Object.freeze({ chatOnlySidebar: 'chatOnlySidebar', hideJournalsTab: 'hideJournalsTab', hideCompendiumsTab: 'hideCompendiumsTab' });

const flag = (ctx, key) => {
  const raw = readRaw({ game: ctx.game, scope: 'world', namespace: SOURCE_NAMESPACE, key });
  return raw.found === true && !raw.invalid && raw.value === true;
};

/** What the old three switches meant, as the stored policy text; undefined when none was on. Read once, through the existing mapping. */
export function legacyTabsText(ctx) {
  const policy = policyFromLegacy({ chatOnlySidebar: flag(ctx, LEGACY_TAB_KEYS.chatOnlySidebar), hideJournalsTab: flag(ctx, LEGACY_TAB_KEYS.hideJournalsTab), hideCompendiumsTab: flag(ctx, LEGACY_TAB_KEYS.hideCompendiumsTab) });
  return isEverything(policy) ? undefined : serializePolicy(policy);
}

/**
 * Manager's STORED answer for a Dock setting, as {found, value, invalid, derived}. `found` false means Manager has nothing stored (unset),
 * null means this Foundry could not be asked.
 */
export function describeSource(def, ctx) {
  if (NOT_COPIED.has(def.key)) return { found: false };
  const raw = readRaw({ game: ctx.game, scope: def.scope, namespace: SOURCE_NAMESPACE, key: def.key, userId: ctx.userId, storage: ctx.storage });
  if (raw.found === true) {
    if (raw.invalid) return { found: true, invalid: true };
    const c = def.clean(raw.value);
    if (c.ok && !c.unset) return { found: true, value: c.value };
    if (!c.ok) return { found: true, invalid: true };
  }
  if (def.key === 'playerSidebarTabs' && raw.found !== null) {
    const legacy = legacyTabsText(ctx);
    if (legacy !== undefined) return { found: true, value: legacy, derived: true };
  }
  return { found: raw.found === null ? null : false };
}

/** The resolver's read-through: the valid value, else undefined (the default applies). */
export const ashenSource = Object.freeze({
  namespace: SOURCE_NAMESPACE,
  read(def, ctx) {
    const got = describeSource(def, ctx);
    if (got.found === true && !got.invalid) return got.value;
    if (got.found === null) {
      // This Foundry gave no way to look: ask Manager's registered setting, if it has one.
      try {
        if (ctx.game.settings.settings?.has?.(`${SOURCE_NAMESPACE}.${def.key}`) !== true) return undefined;
        const c = def.clean(ctx.game.settings.get(SOURCE_NAMESPACE, def.key));
        return c.ok && !c.unset ? c.value : undefined;
      } catch { return undefined; }
    }
    return undefined;
  }
});
