/** Maintenance… dialog: the migration preview before and after, and an explicit copy. GM only; nothing here runs on open. */
import { esc, choiceDialog, confirmDanger } from './ag-dialogs.mjs';
import { previewMigration, runMigration, describeRows } from './presets/ashen-migration.js';

export function previewHtml(rows) {
  const described = describeRows(rows);
  const copyable = rows.filter(r => r.action === 'copy' || r.action === 'derived').length;
  const head = copyable ? `<p>${copyable} setting${copyable === 1 ? '' : 's'} from General Manager can still be copied.</p>` : '<p>Nothing to copy. Every setting is either already in the Dock or not stored in General Manager.</p>';
  const body = described.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.scope)}</td><td>${esc(r.from)}</td><td>${esc(r.to)}</td><td>${esc(r.text)}</td></tr>`).join('');
  return `${head}<table class="ag-table"><thead><tr><th>Setting</th><th>Applies to</th><th>In General Manager</th><th>In the Dock</th><th>What happens</th></tr></thead><tbody>${body}</tbody></table>
<p class="ag-field__hint">Copying only reads General Manager. It never changes or deletes anything there, and a value the Dock already holds is kept.</p>`;
}

export async function openMaintenance({ game, notify = () => {}, storage = globalThis.localStorage, resetGmView = null } = {}) {
  if (!game?.user?.isGM) throw new Error('Only GMs may open Dock maintenance');
  const rows = previewMigration({ game, storage });
  const choice = await choiceDialog('Dock maintenance', previewHtml(rows), [
    { action: 'copy', label: 'Copy settings now', icon: 'fa-solid fa-copy', default: true },
    { action: 'replace', label: 'Replace from General Manager…', icon: 'fa-solid fa-rotate', danger: true },
    ...(resetGmView ? [{ action: 'reset-gm', label: 'Reset GM view…', icon: 'fa-solid fa-eye', danger: true }] : [])
  ], { cancel: 'Close' });
  if (choice === 'copy') {
    const out = await runMigration({ game, replace: false, storage, notify });
    notify(out.failed ? 'Some settings could not be copied. Try again.' : out.copied ? `${out.copied} setting${out.copied === 1 ? '' : 's'} copied.` : 'Nothing to copy.');
  } else if (choice === 'reset-gm') {
    if (await confirmDanger('Put your GM view back to showing everything? Every hidden tab, scene tool, scene control group and interface switch in your GM profile is turned back on. Players are not affected.', { title: 'Reset GM view?', yes: 'Reset GM view' })) {
      try { await resetGmView(); notify('Your GM view shows everything again.'); } catch (error) { notify(error?.message ?? 'The GM view could not be reset.'); }
    }
  } else if (choice === 'replace') {
    if (await confirmDanger('Replace the Dock\'s settings with the values stored in General Manager? Changes you made in the Dock to those settings are overwritten. Nothing in General Manager changes.', { title: 'Replace Dock settings?', yes: 'Replace Dock settings' })) {
      const out = await runMigration({ game, replace: true, storage, notify });
      notify(out.failed ? 'Some settings could not be replaced.' : `${out.copied} setting${out.copied === 1 ? '' : 's'} replaced.`);
    }
  }
  return choice;
}
