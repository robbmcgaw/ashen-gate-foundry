/**
 * The settings migration from General Manager 0.107.0: copy only, never delete or overwrite in the Manager namespace, never overwrite a key
 * the Dock already stored, idempotent, and a malformed value reads as the default and is reported, not repaired.
 *
 *   preview({game}) -> rows {key, scope, from, to, action}; writes nothing
 *   run({game, replace}) -> {copied, failed, rows, marker}; GM only (rejected here)
 * action: copy | replace | derived | skip-present | skip-unset | skip-unreadable | default-invalid
 */
import { MODULE_ID, LOG } from '../config.js';
import { SETTING_DEFS } from '../settings.js';
import { createDockState, CLIENT_MARKER_KEY } from '../state.js';
import { describeSource, ashenSource } from './ashen-source.js';

export const MARKER_VERSION = 1;
const comparable = value => JSON.stringify(value);

function stateFor(game, storage) { return createDockState({ game, source: ashenSource, storage }); }

/** The plan for this device and user. `replace` also plans keys the Dock already holds when Manager's valid value differs. */
export function planMigration({ game, replace = false, storage = globalThis.localStorage } = {}) {
  const state = stateFor(game, storage);
  const userId = game?.user?.id ?? null;
  const rows = [];
  for (const def of SETTING_DEFS) {
    if (def.key === 'migrationMarker') continue;
    const own = state.ownValue(def);
    const src = describeSource(def, { game, storage, userId });
    const row = { key: def.key, scope: def.scope, from: src.found === true && !src.invalid ? src.value : null, to: null, action: 'skip-unset' };
    if (own.state === 'valid' || own.state === 'invalid') {
      row.to = own.state === 'valid' ? own.value : def.default;
      if (replace && src.found === true && !src.invalid && (own.state === 'invalid' || comparable(own.value) !== comparable(src.value))) { row.to = src.value; row.action = 'replace'; }
      else row.action = 'skip-present';
    } else if (src.found === null) { row.action = 'skip-unreadable'; }
    else if (src.found === true && src.invalid) { row.to = def.default; row.action = 'default-invalid'; }
    else if (src.found === true) { row.to = src.value; row.action = src.derived ? 'derived' : 'copy'; }
    rows.push(row);
  }
  return rows;
}

export const previewMigration = args => planMigration({ ...args, replace: false });

const writable = row => row.action === 'copy' || row.action === 'derived' || row.action === 'replace';

/** Copies what the plan says. GM only. Each key is its own write; a failed write leaves that key unset and is retried next load. */
export async function runMigration({ game, replace = false, storage = globalThis.localStorage, notify = () => {}, managerVersion = game?.modules?.get?.('ashen-gate-manager')?.version ?? null } = {}) {
  if (!game?.user?.isGM) throw new Error('Only GMs may copy the Dock settings');
  const rows = planMigration({ game, replace, storage });
  const state = stateFor(game, storage);
  let copied = 0, failed = 0;
  for (const row of rows.filter(writable)) {
    try { await game.settings.set(MODULE_ID, row.key, row.to); copied++; }
    catch (error) { failed++; console.warn(`${LOG} Could not copy ${row.key}`, error); }
  }
  let marker = state.copied('world');
  // Client keys are per device: this device is done once its keys were copied (or Manager had none).
  if (failed === 0) {
    try {
      if (!marker) {
        await game.settings.set(MODULE_ID, 'migrationMarker', JSON.stringify({ v: MARKER_VERSION, from: managerVersion }));
        marker = true;
      }
      if (!state.copied('client')) storage?.setItem?.(CLIENT_MARKER_KEY, '1');
    } catch (error) { console.warn(`${LOG} Marker not written`, error); failed++; }
  }
  if (copied > 0 && failed === 0) notify('Dock settings were copied from General Manager. Nothing changed for your players.');
  return { copied, failed, rows, marker };
}

const ACTION_TEXT = Object.freeze({
  copy: 'Will be copied', replace: 'Will replace the Dock\'s value', derived: 'Built from the old sidebar tab switches', 'skip-present': 'Already set in the Dock, kept',
  'skip-unset': 'Nothing stored in General Manager', 'skip-unreadable': 'Could not be read', 'default-invalid': 'Stored value is not valid, the default is used'
});
const show = value => value === null || value === undefined ? '' : typeof value === 'boolean' ? (value ? 'On' : 'Off') : typeof value === 'object' ? 'Custom' : String(value).length > 40 ? 'Custom' : String(value);

/** Rows in plain words for the Maintenance dialog: [{name, scope, from, to, action, text}]. No raw keys. */
export function describeRows(rows) {
  const names = new Map(SETTING_DEFS.map(d => [d.key, d.name]));
  const scopes = { world: 'Everyone', user: 'You', client: 'This device' };
  return rows.map(r => ({ name: names.get(r.key) ?? 'Setting', scope: scopes[r.scope] ?? '', from: show(r.from), to: show(r.to), action: r.action, text: ACTION_TEXT[r.action] ?? '' }));
}
