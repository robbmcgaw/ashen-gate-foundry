/** HTML for the Battle Sim window. Pure: context in, string out. Uses the shared kit's classes. */
import {esc} from './ag-dialogs.mjs';
import {subTabs, tabPanelAttrs, fold} from './ag-html.mjs';
import {TARGETS, STANCES, SPELLS, PREFER, DOWNED, DEFAULT_PARAMS, DEFAULT_RULES, effectiveParams, DISPOSITION_LABELS, DEATH_LABELS, OUT} from './plan.mjs';
import {OBJECTIVES, OBJECTIVE_FIELDS, MARKER_WORD, AI_SWITCH_HINT} from './objectives.mjs';
import {skipLabel} from './skips.mjs';
import {AI_GROUPS, groupFoldKey, groupDiffers} from './priorities.mjs';
import {describe} from './log.mjs';
import {MAX_SIDES, SIDE_KEYS} from './constants.mjs';
import {skinStatusText} from './skin.mjs';

/** Battle Ledger decoration. These render in every look but only the Battle Ledger stylesheet shows them (battle-sim.css hides them). */
const CRESTS = {a: 'shield', b: 'sword', c: 'crown', d: 'flame'};
export const crestHtml = key => `<span class="bsim-crest" data-crest="${CRESTS[key] ?? 'shield'}" aria-hidden="true"></span>`;
export const iconHtml = name => `<span class="bsim-ic" data-ic="${esc(name)}" aria-hidden="true"></span>`;
const initialsOf = name => { const w = String(name ?? '').replace(/^\[[^\]]*\]\s*/, '').split(/\s+/).filter(Boolean); return ((w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? '').slice(0, 2)) || '?').toUpperCase(); };

const icon = c => (c ? `<i class="${esc(c)}" aria-hidden="true"></i> ` : '');
export const btn = (action, label, {kind = '', ic = '', data = {}, disabled = false, tip = ''} = {}) =>
  `<button type="button" class="ag-btn${kind ? ` ag-btn--${kind.split(' ').join(' ag-btn--')}` : ''}" data-action="${esc(action)}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${disabled ? ' disabled' : ''}${tip ? ` data-tooltip="${esc(tip)}"` : ''}>${icon(ic)}${esc(label)}</button>`;
const options = (map, value) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}"${k === value ? ' selected' : ''}>${esc(v)}</option>`).join('');
const field = (label, control, hint = '') => `<label class="ag-field"><span>${esc(label)}</span>${control}${hint ? `<span class="ag-field__hint">${esc(hint)}</span>` : ''}</label>`;
const checkbox = (bind, label, checked, hint = '') => `<label class="ag-field bsim-check"><span><input type="checkbox" data-bind="${esc(bind)}"${checked ? ' checked' : ''}> ${esc(label)}</span>${hint ? `<span class="ag-field__hint">${esc(hint)}</span>` : ''}</label>`;

/** Parameter controls. `prefix` makes data-bind names; `inherit` (side params) adds a "Side default" choice for overrides. */
function paramFields(prefix, values, {inherit = null} = {}) {
  const sel = (name, label, map) => {
    const cur = values?.[name];
    const opts = (inherit ? `<option value=""${cur === undefined ? ' selected' : ''}>Side default: ${esc(map[inherit[name]])}</option>` : '') + options(map, cur ?? (inherit ? '' : DEFAULT_PARAMS[name]));
    return field(label, `<select data-bind="${esc(prefix)}:${name}">${opts}</select>`);
  };
  const num = (name, label, hint) => field(label, `<input type="number" min="0" max="100" step="5" data-bind="${esc(prefix)}:${name}" value="${esc(values?.[name] ?? '')}" ${inherit ? `placeholder="${esc(inherit[name])}"` : ''}>`, hint);
  return `<div class="ag-form-grid">${sel('target', 'Who it attacks', TARGETS)}${sel('stance', 'Stance', STANCES)}${sel('prefer', 'Melee or ranged', PREFER)}${sel('spells', 'Leveled spells', SPELLS)}${sel('attackDowned', 'Downed enemies at 0 HP', DOWNED)}
    ${num('healBelow', 'Heal allies below (% HP)', 'Healers only. 0 turns healing off.')}${num('fleeAt', 'Flee at or below (% HP)', '0 means it never flees.')}</div>`;
}

const DISPOSITION = {1: 'Friendly', 0: 'Neutral', '-1': 'Hostile', '-2': 'Secret'};

function sceneTab(c) {
  const s = c.scene;
  if (!s) return `<div class="ag-empty"><p class="ag-empty__title">No scene is being viewed</p><p class="ag-empty__text">View a scene, then make a test copy of it or mark it as a sim scene here.</p></div>`;
  const list = c.simScenes.length ? `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Sim scenes</h3></div><ul class="ag-rows">${c.simScenes.map(x => `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(x.name)}</span><span class="ag-row__meta">${x.kind === 'copy' ? 'Test copy' : 'Dedicated sim scene'}${x.viewed ? ' · Viewing now' : ''}</span></span><span class="ag-row__end">${btn('view-scene', 'View scene', {kind: 'sm', data: {scene: x.id}, disabled: x.viewed})}</span></li>`).join('')}</ul></div>` : '';
  const head = `<span class="ag-badge ag-badge--accent bsim-now">Applies now</span>`;
  if (s.sim) {
    return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">${esc(s.name)}</h3><span class="ag-badge ag-badge--ok">${s.sim.kind === 'copy' ? 'Test copy' : 'Dedicated sim scene'}</span>${head}</div>
      ${s.sim.kind === 'copy' && s.sourceName ? `<p class="ag-field__hint">Copied from ${esc(s.sourceName)}. The original is never changed.</p>` : ''}
      ${c.blocked ? `<p class="ag-notice ag-notice--warn" role="status"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span class="bsim-pre">${esc(c.blocked)}</span></p>` : '<p class="ag-notice ag-notice--ok" role="status"><i class="fa-solid fa-circle-check" aria-hidden="true"></i><span>This scene is ready to run.</span></p>'}
      <p class="ag-field__hint">Put creatures on this scene by dragging actors onto it, or use Add creature… on the Creatures tab. They are copied as unlinked tokens, so real actors are never changed.</p>
      <div class="ag-card__actions">${btn('save-baseline', 'Save baseline…', {ic: 'fa-solid fa-floppy-disk'})}${btn('reset-scene', 'Reset scene…', {ic: 'fa-solid fa-rotate-left'})}${s.sim.kind === 'copy' ? btn('discard-copy', 'Discard test scene…', {kind: 'danger', ic: 'fa-solid fa-trash'}) : btn('unmark-scene', 'Unmark scene…', {kind: 'danger', ic: 'fa-solid fa-ban'})}</div></div>${list}`;
  }
  return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">${esc(s.name)}</h3><span class="ag-badge">Live scene</span>${head}</div>
    <p class="ag-field__hint">A simulation runs only on a sim scene, so your real scenes and actors stay untouched. Pick one way to get one.</p>
    <div class="ag-card__actions">${btn('make-copy', 'Make a test copy of this scene…', {ic: 'fa-solid fa-copy'})}${btn('mark-scene', 'Mark this scene as a sim scene…', {ic: 'fa-solid fa-map-pin'})}</div></div>${list}`;
}

function appearanceTab(c) {
  return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Look</h3><span class="ag-badge ag-badge--accent bsim-now">Applies now</span></div>
    ${checkbox('look:useDefault', 'Use the default look', c.useDefaultLook === true, 'Turn on to show Battle Sim in the standard Ashen Gate look instead of the Battle Ledger look. Kept on this device only.')}
    <p class="ag-notice ag-notice--info bsim-look-status" role="status"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>${esc(skinStatusText(c.skin, {managerPresent: c.managerPresent === true}))}</span></p></div>`;
}

const sideOptions = (sides, value, {first = ''} = {}) => `${first}${sides.map(s => `<option value="${s.key}"${value === s.key ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="${OUT}"${value === OUT || value === '' && !first ? ' selected' : ''}>Sits out</option>`;
const DISP_ORDER = [['hostile', '-1'], ['neutral', '0'], ['friendly', '1'], ['secret', '-2']];

/** Options for a token picker: the tokens wanted, plus the current choice when it no longer fits (so a stale pick is visible). */
function tokenOptions(rows, wanted, current) {
  const list = rows.filter(wanted);
  const stale = current && !list.some(r => r.id === current) ? rows.find(r => r.id === current) : null;
  return `<option value="">Choose…</option>${list.map(r => `<option value="${esc(r.id)}"${r.id === current ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}${stale ? `<option value="${esc(stale.id)}" selected>${esc(stale.name)} (does not fit)</option>` : ''}`;
}

/** The objective of one side: its kind and the inputs that kind uses. */
function objectiveBlock(c, s) {
  const o = s.objective, F = OBJECTIVE_FIELDS[o.kind], bind = f => `sideObj:${s.key}:${f}`;
  const problems = (c.objectiveProblems ?? []).filter(p => p.side === s.key);
  const num = (f, label, hint, min, max, step = 1) => field(label, `<input type="number" min="${min}" max="${max}" step="${step}" data-bind="${bind(f)}" value="${esc(o[f])}">`, hint);
  const own = r => r.side === s.key, other = r => r.side && r.side !== s.key, sitting = r => !r.side;
  const fields = [
    F.includes('target') ? field(o.kind === 'protect' ? 'Creature to protect' : o.kind === 'rescue' ? 'Captive' : 'Target', `<select data-bind="${bind('targetId')}">${tokenOptions(c.tokens, o.kind === 'assassinate' ? other : own, o.targetId)}</select>`,
      o.kind === 'assassinate' ? 'A creature on another side.' : o.kind === 'rescue' ? 'Starts restrained until a rescuer frees it with an action.' : 'A creature on this side.') : '',
    F.includes('marker') ? field(`Marker token for the ${MARKER_WORD[o.kind]}`, `<select data-bind="${bind('markerId')}">${tokenOptions(c.tokens, sitting, o.markerId)}</select>`, 'A token on the scene set to Sits out on the Creatures tab. It marks the place and never blocks movement.') : '',
    F.includes('radius') ? num('radius', `${MARKER_WORD[o.kind] === 'point' ? 'Point' : 'Exit'} radius (ft)`, 'A creature this close to the marker counts, measured the way the sim measures distance.', 0, 120, 5) : '',
    F.includes('rounds') ? num('rounds', o.kind === 'protect' ? 'Rounds to survive' : o.kind === 'holdpoint' ? 'Rounds to hold, in a row' : 'Rounds to hold out', 'The round limit in Rules must be at least this.', 1, 200) : '',
    F.includes('count') ? num('count', o.kind === 'rescue' ? 'Other creatures that must reach the exit' : 'Creatures that must reach the exit', o.kind === 'rescue' ? 'Besides the captive.' : '', o.kind === 'rescue' ? 0 : 1, 50) : ''
  ].filter(Boolean).join('');
  return `<div class="bsim-objective">${field('Objective', `<select data-bind="${bind('kind')}">${options(OBJECTIVES, o.kind)}</select>`, o.kind === 'defeat' ? 'The fight ends when one side is left standing, as it always has.' : '')}
    ${fields ? `<div class="ag-form-grid">${fields}</div>` : ''}
    ${o.kind !== 'defeat' ? checkbox(bind('ai'), 'Weight the AI toward this objective', o.ai, AI_SWITCH_HINT[o.kind]) : ''}
    ${problems.length ? `<div class="ag-notice ag-notice--warn" role="alert"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><ul class="bsim-needs">${problems.map(p => `<li>${esc(p.text)}</li>`).join('')}</ul></div>` : ''}</div>`;
}

function sidesTab(c) {
  const d = c.draft;
  const table = `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Token dispositions</h3></div>
    <p class="ag-field__hint">Choose which side fights for each Foundry token disposition. A creature can still be given its own side on the Creatures tab.</p>
    <div class="ag-table-wrap"><table class="ag-table"><thead><tr><th scope="col">Disposition</th><th scope="col">Tokens on this scene</th><th scope="col">Fights for</th></tr></thead><tbody>
    ${DISP_ORDER.map(([k, n]) => `<tr><th scope="row">${esc(DISPOSITION_LABELS[k])}</th><td>${c.dispCounts?.[n] ?? 0}</td><td><select data-bind="disp:${k}" aria-label="Side for ${esc(DISPOSITION_LABELS[k])} tokens">${sideOptions(d.sides, d.dispositions[k] || OUT)}</select></td></tr>`).join('')}</tbody></table></div></div>`;
  return `<div class="ag-stack">${table}${d.sides.map((s, i) => `<div class="ag-card bsim-side--${s.key}"><div class="ag-card__head"><h3 class="ag-card__title">${esc(s.name)}</h3><span class="ag-badge">${c.counts[s.key] ?? 0} ${(c.counts[s.key] ?? 0) === 1 ? 'creature' : 'creatures'}</span></div>
      ${field('Side name', `<input type="text" maxlength="40" data-bind="sideName:${s.key}" value="${esc(s.name)}">`, 'For example Party or Ashen. Used in the running report and the results.')}
      ${checkbox(`sideSurprised:${s.key}`, `${s.name} is surprised`, s.surprised === true, "Uses dnd5e's own Surprised condition, which gives disadvantage on the initiative roll. It is removed once initiative is rolled, and nobody loses a turn. Tick any number of sides, or none.")}
      ${objectiveBlock(c, s)}
      ${field('This side makes death saves', `<select data-bind="sideDeath:${s.key}">${options(DEATH_LABELS, s.deathSaves ?? 'auto')}</select>`, 'At 0 HP a creature that makes death saves falls unconscious and rolls one each turn; one that does not is dead.')}
      <p class="ag-field__hint">Defaults for every creature on this side. A single creature can override them on the Creatures tab.</p>
      ${paramFields(`sideParam:${s.key}`, s.params)}</div>`).join('')}
    <div class="ag-cluster">${d.sides.length < MAX_SIDES ? btn('add-side', 'Add side', {ic: 'fa-solid fa-plus'}) : ''}${d.sides.length > 2 ? btn('remove-side', `Remove ${esc(d.sides.at(-1).name)}`, {ic: 'fa-solid fa-minus'}) : ''}</div></div>`;
}

function creaturesTab(c) {
  const d = c.draft;
  const rows = c.tokens;
  const sel = rows.find(r => r.id === c.selectedToken) ?? rows[0];
  const via = r => { const k = d.dispositions[{1: 'friendly', 0: 'neutral', '-1': 'hostile', '-2': 'secret'}[r.disposition]]; return k ? d.sides.find(x => x.key === k)?.name : 'Sits out'; };
  const sideSelect = r => `<select data-bind="side:${esc(r.id)}" aria-label="Side for ${esc(r.name)}">${sideOptions(d.sides, d.assignments[r.id]?.side || '', {first: `<option value=""${d.assignments[r.id]?.side ? '' : ' selected'}>Follow disposition (${esc(via(r))})</option>`})}</select>`;
  const list = rows.length ? `<ul class="ag-rows">${rows.map(r => `<li class="ag-row${sel?.id === r.id ? ' is-selected' : ''}"${sel?.id === r.id ? ' aria-current="true"' : ''}>
      <span class="ag-row__main"><button type="button" class="ag-link" data-action="select-token" data-token="${esc(r.id)}">${esc(r.name)}</button><span class="ag-row__meta">${r.problem ? `<span class="ag-badge ag-badge--danger">Blocked</span> ` : ''}${r.side ? `<span class="ag-badge bsim-chip bsim-side--${r.side}">${esc(d.sides.find(x => x.key === r.side)?.name ?? '')}</span>` : '<span class="ag-badge">Sits out</span>'} HP ${esc(r.hp)} · AC ${esc(r.ac)} · ${esc(DISPOSITION[r.disposition] ?? '')}</span></span>
      <span class="ag-row__end">${sideSelect(r)}</span></li>`).join('')}</ul>`
    : `<div class="ag-empty"><p class="ag-empty__title">No creatures on this scene</p><p class="ag-empty__text">Drag actors onto the scene, or choose Add creature….</p></div>`;
  let detail = '<div class="ag-empty"><p class="ag-empty__text">Pick a creature to see its actions and parameters.</p></div>';
  if (sel) {
    const a = d.assignments[sel.id] ?? {};
    const side = sel.side ? d.sides.find(s => s.key === sel.side) : null;
    detail = `<h3 class="ag-section__title">${esc(sel.name)}</h3>
      ${sel.problem ? `<p class="ag-notice ag-notice--danger" role="alert"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span>${esc(sel.problem)}</span></p>` : ''}
      <dl class="ag-kv"><dt>Actor</dt><dd>${esc(sel.actorName || 'None')}</dd><dt>Hit points</dt><dd>${esc(sel.hp)}</dd><dt>Armor class</dt><dd>${esc(sel.ac)}</dd><dt>Speed</dt><dd>${esc(sel.speed)} ft</dd><dt>Actions it can use</dt><dd>${sel.usable.length ? sel.usable.map(esc).join(', ') : 'None'}</dd></dl>
      ${sel.skipped.length ? `<p class="ag-notice ag-notice--info" role="note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>Not used in combat: ${sel.skipped.map(s => `${esc(s.name)} (${esc(skipLabel(s.kind))}: ${esc(s.reason)})`).join(' ')}</span></p>` : ''}
      ${side ? `<h4 class="ag-eyebrow">Overrides for ${esc(sel.name)}</h4><p class="ag-field__hint">Leave a choice on "Side default" to follow ${esc(side.name)}.</p>${paramFields(`override:${sel.id}`, a.override ?? {}, {inherit: effectiveParams(side.params, null)})}` : '<p class="ag-field__hint">This creature sits out, so it has no parameters.</p>'}`;
  }
  const warn = c.multiRows?.length ? `<div class="ag-notice ag-notice--warn" role="note"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><div><strong>Needs Multiattack data</strong><ul class="bsim-needs">${c.multiRows.map(m => `<li>${esc(m.creature)}: ${esc(m.feature)}, ${esc(m.problem)}. ${esc(MULTI_HINT)}</li>`).join('')}</ul></div></div>` : '';
  return `${warn}<div class="ag-toolbar"><span class="ag-toolbar__count">${rows.length} ${rows.length === 1 ? 'token' : 'tokens'}</span><span class="ag-toolbar__end">${btn('add-creature', 'Add creature…', {ic: 'fa-solid fa-plus'})}</span></div>
    <div class="ag-split"><div class="ag-split__list" data-keep="creature-list">${list}</div><div class="ag-split__detail" data-keep="creature-detail">${detail}</div></div>`;
}

/** One priority number as a collapsible group. Open when any of its switches is off its default, unless the GM has opened or closed it. */
export function priorityGroupsHtml(rules) {
  return AI_GROUPS.map(g => {
    const switches = g.items.filter(i => !i.number), on = switches.filter(i => rules[i.rule] !== false).length;
    const body = g.items.map(i => i.number
      ? field(i.label, `<input type="number" min="${i.number.min}" max="${i.number.max}" step="${i.number.step}" data-bind="rule:${i.rule}" value="${esc(rules[i.rule])}">`, i.hint)
      : checkbox(`rule:${i.rule}`, i.label, rules[i.rule], i.hint)).join('');
    return fold({key: groupFoldKey(g), title: `Priority ${g.n}: ${g.title}`, count: `${on} of ${switches.length} on`, open: groupDiffers(g, rules, DEFAULT_RULES), body});
  }).join('');
}

function rulesTab(c) {
  const r = c.draft.rules;
  return `<div class="ag-card">
    ${checkbox('rule:fullStart', 'Start at full HP and resources', r.fullStart, 'Every creature begins with full hit points, spell slots and uses. Only the sim copies change; real actors never do.')}
    ${checkbox('rule:fledDefeated', 'Fled creatures count as defeated', r.fledDefeated, 'When off, a fight where the other side only has fled creatures left is called a draw.')}
    ${field('Round limit', `<input type="number" min="1" max="200" step="1" data-bind="rule:roundCap" value="${esc(r.roundCap)}">`, 'The fight ends in a draw after this many rounds.')}
    ${checkbox('rule:chatCards', 'Post sim chat cards (GM only)', r.chatCards, 'Off by default: the running report in this window shows every action instead.')}
    ${checkbox('rule:avoidFriendlyFire', 'Avoid hitting allies with area effects', r.avoidFriendlyFire, 'On: an area that also catches allies is chosen only when its score, enemy damage minus ally damage times the weight below, beats the best area that catches none by the margin below. Off: allies are ignored when choosing, but still affected.')}
    ${field('Ally damage weight', `<input type="number" min="0" max="5" step="0.25" data-bind="rule:allyWeight" value="${esc(r.allyWeight)}">`, '1 counts a point of damage to an ally the same as a point to an enemy.')}
    ${field('Margin over the best area with no allies (%)', `<input type="number" min="0" max="500" step="5" data-bind="rule:allyMargin" value="${esc(r.allyMargin)}">`, 'How much better an area that catches allies must be.')}
    ${checkbox('rule:neverDropAlly', 'Never use an area that could drop a nearly-dead ally', r.neverDropAlly, 'On: an area ability or spell is not used when an ally in it could be reduced to 0 HP by its average damage on a failed save (no save: the average damage). The creature picks another area, or its best non-area option. Independent of the weight and margin above.')}
    ${checkbox('rule:allowDownedAllyHits', 'Allow areas to hit downed allies', r.allowDownedAllyHits, 'Off: an area that would also hit a dying ally (0 HP, not stable) is not used, because the hit adds a death-save failure. Only matters while the switch above is on.')}
    ${field('Legendary actions: use when worth at least (% of a normal action)', `<input type="number" min="0" max="100" step="5" data-bind="rule:legendaryMinPct" value="${esc(r.legendaryMinPct)}">`, 'Used after an enemy turn when worth at least this much; leftover points are used at the end of the round.')}
    ${checkbox('rule:legendaryResistance', 'Spend Legendary Resistance on failed saves', r.legendaryResistance, "A creature with Legendary Resistance left turns a failed saving throw into a success, as dnd5e's rule does.")}
    ${checkbox('rule:allowFlagWrites', "Allow other modules' flag writes on real actors during a run", r.allowFlagWrites, 'Off: a flag write by another installed module on a real actor is cancelled and listed in Results. On: only flag writes from modules other than Ashen Gate, dnd5e and core are let through and listed. System data, items and effects on real actors are always blocked.')}
    ${checkbox('rule:showBars', "Show health bars on the test copy's tokens", r.showBars, 'Only on a test copy, which is thrown away later. Real scenes and actors are never changed.')}
    ${checkbox('rule:pan', 'Pan to the active creature while watching', r.pan)}</div>
    <div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">AI priorities</h3></div>
    <p class="ag-field__hint">Each turn the AI works down these five priorities in order. A group opens by itself when one of its switches is changed from the default; open or close any group and the window remembers it for you.</p>
    <div class="bsim-prio">${priorityGroupsHtml(r)}</div></div>`;
}

export function setupHtml(c) {
  const tabs = [{id: 'scene', label: 'Scene'}, {id: 'sides', label: 'Sides'}, {id: 'creatures', label: 'Creatures', count: c.tokens.length}, {id: 'rules', label: 'Rules'}, {id: 'appearance', label: 'Appearance'}];
  const body = {scene: sceneTab, sides: sidesTab, creatures: creaturesTab, rules: rulesTab, appearance: appearanceTab}[c.subtab] ?? sceneTab;
  return `${subTabs({group: 'bsim-setup', label: 'Setup sections', tabs, selected: c.subtab})}
    <div ${tabPanelAttrs('bsim-setup', c.subtab)} class="bsim-panel ag-scroll" data-keep="setup-panel">${c.scene?.sim || c.subtab === 'scene' || c.subtab === 'appearance' ? body(c) : sceneTab(c)}</div>`;
}

/** One log line, as HTML. */
export function lineHtml(ev) {
  const d = describe(ev);
  if (d.tone === 'hidden' || !d.text) return '';
  const tone = esc(d.tone);
  if (d.tone === 'round') return `<li class="bsim-line bsim-line--round"><h4>${esc(d.text)}</h4></li>`;
  const why = d.why ? `<details class="bsim-why"><summary>Why</summary><p>${esc(d.why)}</p></details>` : '';
  return `<li class="bsim-line bsim-line--${tone}"${d.tone === 'turn' ? ' data-turn="1"' : ''}><span>${esc(d.text)}</span>${why}</li>`;
}
/** Plan events carry the reason for the turn; they attach to the turn line as its "Why". */
export const planHtml = text => `<details class="bsim-why"><summary>Why</summary><p>${esc(text)}</p></details>`;
export function logHtml(events) {
  const out = [];
  for (const ev of events) {
    if (ev.kind === 'plan') { const last = out.at(-1); if (last?.turn) last.why = ev.text; continue; }
    const html = lineHtml(ev);
    if (html) out.push({html, turn: ev.kind === 'turn'});
  }
  return out.map(l => (l.why ? l.html.replace('</li>', `${planHtml(l.why)}</li>`) : l.html)).join('');
}

const MULTI_HINT = "Add the flag to the creature's Multiattack item; the format is in Help.";
const HP_WORDS = {healthy: 'Healthy', bloodied: 'Bloodied', critical: 'Critical'};
/** Healthy above half, Bloodied at half or less, Critical at a quarter or less. */
export function hpBand(hp, max) { const f = max > 0 ? hp / max : 0; return f <= 0.25 ? 'critical' : f <= 0.5 ? 'bloodied' : 'healthy'; }
const BAND_TONE = {healthy: 'ok', bloodied: 'warn', critical: 'danger'};
const stateWord = (c, activeId) => ({dead: 'Dead', down: 'Down', stable: 'Stable', fled: 'Fled'}[c.state] ?? (c.id === activeId ? 'Acting' : 'Waiting'));
const STATE_ICON = {Acting: 'act', Waiting: 'prog', Down: 'down', Stable: 'stable', Dead: 'dead', Fled: 'fled'};
const statCell = (label, v) => `<span class="bsim-stat"><span class="bsim-stat__v">${v}</span><span class="bsim-stat__k">${label}</span></span>`;
const sideIndex = (sides, key) => Math.max(0, sides.findIndex(x => x.key === key));

/** One health bar: the kit meter with the numbers and a word beside it, so colour is never the only signal. */
export function hpBar(c, {label = 'Hit points'} = {}) {
  const max = Math.max(0, c.maxHp ?? 0), hp = Math.max(0, c.hp ?? 0);
  const out = ['dead', 'fled', 'down', 'stable'].includes(c.state);
  const band = out ? 'critical' : hpBand(hp, max);
  const pct = max ? Math.min(100, Math.round(hp / max * 100)) : 0;
  const word = c.state === 'dead' ? 'Dead' : c.state === 'down' ? 'Down' : c.state === 'stable' ? 'Stable' : c.state === 'fled' ? 'Fled' : HP_WORDS[band];
  return `<span class="ag-meter ag-meter--${BAND_TONE[band]} bsim-hpbar"><span class="ag-meter__track" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${hp}" aria-valuetext="${hp} of ${max} hit points, ${word}" aria-label="${esc(label)} for ${esc(c.name)}" style="--ag-meter:${pct}%"><span class="ag-meter__fill"></span></span></span>
    <span class="bsim-hptext">${hp}/${max}${c.tempHp ? ` +${c.tempHp} temp` : ''} <span class="ag-badge ag-badge--${BAND_TONE[band]}">${word}</span></span>`;
}

/** The creatures, grouped by side (winner order is not used here), in roster order or by initiative within each side. */
export function combatantsListHtml({list = [], sides = [], activeId = null, order = 'roster', statusInfo = () => null, stats = null} = {}) {
  if (!list.length) return '<div class="ag-empty"><p class="ag-empty__title">No combatants yet</p><p class="ag-empty__text">They appear here when the run starts.</p></div>';
  return sides.map(side => {
    let rows = list.filter(c => c.side === side.key);
    if (!rows.length) return '';
    if (order === 'initiative') rows = [...rows].sort((a, b) => (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity) || a.name.localeCompare(b.name));
    const standing = rows.filter(c => c.state === 'up').length;
    return `<section class="bsim-group bsim-side--${side.key}" aria-label="${esc(side.name)}"><h4 class="bsim-group__head">${crestHtml(side.key)}<span class="ag-badge bsim-chip bsim-side--${side.key}">${esc(side.name)}</span> <span class="ag-field__hint">${standing} of ${rows.length} standing</span></h4>
      <ul class="bsim-combatants">${rows.map(c => {
        const conds = (c.statuses ?? []).filter(id => id !== 'concentrating').map(id => statusInfo(id)).filter(Boolean);
        const conc = (c.statuses ?? []).includes('concentrating');
        return `<li class="bsim-combatant${c.id === activeId ? ' is-active' : ''}${c.state !== 'up' ? ' is-out' : ''}">
          ${c.img ? `<img class="bsim-thumb" src="${esc(c.img)}" alt="">` : `<span class="bsim-thumb" aria-hidden="true"><span class="bsim-skin-only">${esc(initialsOf(c.name))}</span></span>`}
          <span class="bsim-combatant__main"><span class="bsim-combatant__name">${esc(c.name)}</span>
            <span class="bsim-combatant__meta"><span class="ag-badge${c.id === activeId ? ' ag-badge--accent' : ''}">${iconHtml(STATE_ICON[stateWord(c, activeId)])}${stateWord(c, activeId)}</span> AC ${esc(c.ac ?? '-')}${c.initiative !== null && c.initiative !== undefined ? ` · Initiative ${esc(Math.round(c.initiative * 100) / 100)}` : ''}</span>
            ${stats ? (s => `<span class="bsim-cstats bsim-skin-only">${statCell('Dmg', s?.dealt ?? 0)}${statCell('Taken', s?.taken ?? 0)}${statCell('KO', s?.kills ?? 0)}</span>`)(stats.get?.(c.id)) : ''}
            <span class="bsim-hp">${hpBar(c)}</span>
            ${c.state === 'down' && c.death ? `<span class="bsim-death">Death saves: ${c.death.success} of 3 successes, ${c.death.failure} of 3 failures</span>` : ''}
            ${conds.length || conc ? `<span class="bsim-conds">${conc ? '<span class="ag-badge ag-badge--accent">Concentrating</span> ' : ''}${conds.map(i => `<span class="bsim-cond">${i.img ? `<img src="${esc(i.img)}" alt="" width="16" height="16">` : ''} ${esc(i.name)}</span>`).join(' ')}</span>` : ''}
          </span></li>`;
      }).join('')}</ul></section>`;
  }).join('');
}

/** Standing, damage dealt and team hit points per side, from the latest snapshot and the per-creature stats. Pure. */
export function sideScores({sides = [], combatants = [], stats = null} = {}) {
  return sides.map(s => {
    const mine = combatants.filter(x => x.side === s.key);
    const get = x => stats?.get?.(x.id);
    return {key: s.key, name: s.name, total: mine.length, standing: mine.filter(x => x.state === 'up').length,
      hp: mine.reduce((n, x) => n + (x.state === 'up' ? Math.max(0, x.hp ?? 0) : 0), 0), max: mine.reduce((n, x) => n + Math.max(0, x.maxHp ?? 0), 0),
      dealt: mine.reduce((n, x) => n + (get(x)?.dealt ?? 0), 0)};
  });
}

/** What an objective row shows: the label, the latest progress text from the report events, and a state (icon and word). */
export function objectiveRows({sides = [], events = [], finished = false} = {}) {
  const end = events.find(e => e.kind === 'end');
  return sides.filter(s => s.objective && s.objective.kind !== 'defeat').map(s => {
    const mine = events.filter(e => e.kind === 'objective' && e.side === s.key);
    const last = mine.filter(e => e.phase !== 'start').at(-1) ?? mine[0];
    const mark = end?.objective?.side === s.key ? (end.objective.result === 'won' ? ['met', 'Achieved'] : ['failed', 'Failed']) : null;
    const [state, word] = mark ?? (finished ? ['na', 'Not achieved'] : ['prog', 'In progress']);
    return {key: s.key, name: s.name, label: OBJECTIVES[s.objective.kind] ?? s.objective.kind, text: last?.text ?? '', state, word};
  });
}

/** The Run tab's score header: round shield, a tile per side and the objectives row. Shown only in the Battle Ledger look. */
export function scoreHtml(c) {
  const sides = c.draft?.sides ?? [], r = c.run ?? {round: 0, events: []};
  const cap = c.draft?.rules?.roundCap ?? 30;
  const scores = sideScores({sides, combatants: c.combatants ?? [], stats: c.stats});
  const tiles = scores.map(s => {
    const pct = s.max ? Math.min(100, Math.round(s.hp / s.max * 100)) : 0;
    return `<div class="bsim-tile bsim-side--${esc(s.key)}${s.total && !s.standing ? ' is-out' : ''}"><span class="bsim-tile__name">${crestHtml(s.key)}${esc(s.name)}</span>
      <span class="bsim-tile__stat">${s.standing} of ${s.total} standing · ${s.dealt} damage</span>
      <span class="bsim-tile__bar" role="progressbar" aria-label="Team hit points, ${esc(s.name)}" aria-valuemin="0" aria-valuemax="${s.max}" aria-valuenow="${s.hp}" aria-valuetext="${s.hp} of ${s.max} hit points"><i style="width:${pct}%"></i></span>
      <span class="bsim-tile__stat">Team HP ${s.hp}/${s.max}</span></div>`;
  }).join('');
  const rows = objectiveRows({sides, events: r.events ?? [], finished: r.status === 'finished'});
  const obj = rows.length ? `<ul class="bsim-objrow" aria-label="Objectives">${rows.map(o => `<li class="bsim-obj bsim-side--${esc(o.key)}"><span class="bsim-obj__g">${crestHtml(o.key)}</span><span class="bsim-obj__t"><b>${esc(o.name)}</b><span>${esc(o.label)}${o.text ? `. ${esc(o.text)}` : ''}</span></span><span class="bsim-obj__state is-${o.state}">${iconHtml(o.state)}${esc(o.word)}</span></li>`).join('')}</ul>` : '';
  return `<div class="bsim-scorebar"><div class="bsim-roundbox" role="group" aria-label="Round ${r.round ?? 0} of ${cap}"><span class="bsim-roundbox__k">Round</span><span class="bsim-roundbox__v">${String(r.round ?? 0).padStart(2, '0')}<small> / ${cap}</small></span></div><div class="bsim-tiles">${tiles}</div></div>${obj}`;
}

export function runHtml(c) {
  const r = c.run, running = r.status === 'running' || r.status === 'paused';
  const speeds = [['watch', 'Watch'], ['fast', 'Fast'], ['instant', 'Instant']];
  const toolbar = `<div class="ag-toolbar"><div class="ag-segmented" role="radiogroup" aria-label="Speed">${speeds.map(([k, l]) => `<button type="button" role="radio" aria-checked="${c.speed === k}" tabindex="${c.speed === k ? 0 : -1}" data-action="speed" data-speed="${k}" class="${c.speed === k ? 'active' : ''}">${l}</button>`).join('')}</div>
    <span class="ag-badge ag-badge--accent bsim-now">Applies now</span>
    <span class="ag-toolbar__end">${btn(r.status === 'paused' ? 'resume' : 'pause', r.status === 'paused' ? 'Resume' : 'Pause', {ic: r.status === 'paused' ? 'fa-solid fa-play' : 'fa-solid fa-pause', disabled: !running})}${btn('step', 'Step', {ic: 'fa-solid fa-forward-step', disabled: !running, tip: 'Run one action, then pause'})}${btn('stop', 'Stop', {kind: 'danger', ic: 'fa-solid fa-stop', disabled: !running})}</span></div>`;
  const status = `<p class="bsim-status" role="status" aria-live="polite"><span class="ag-badge" data-status>${esc(statusLabel(r.status))}</span> <span data-round>${r.round ? `Round ${r.round}` : ''}</span></p>`;
  const log = r.events.length ? `<ol class="bsim-log" role="log" aria-label="Running report" tabindex="0" data-keep="log">${logHtml(r.events)}</ol>`
    : `<div class="ag-empty"><p class="ag-empty__title">Nothing has run yet</p><p class="ag-empty__text">Choose Run simulation. Each move, attack and spell appears here as it happens, and the tokens act on the scene.</p></div>`;
  const panel = `<section class="bsim-panel-combatants" aria-label="Combatants"><div class="ag-section__head"><h3 class="ag-section__title">Combatants</h3>
    <div class="ag-segmented" role="radiogroup" aria-label="Order">${[['roster', 'Roster'], ['initiative', 'Initiative']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${c.order === k}" tabindex="${c.order === k ? 0 : -1}" data-action="combatant-order" data-order="${k}" class="${c.order === k ? 'active' : ''}">${l}</button>`).join('')}</div></div>
    <div class="bsim-combatants-list" data-keep="combatants" data-combatants>${combatantsListHtml({list: c.combatants ?? [], sides: c.draft.sides, activeId: c.activeId, order: c.order, statusInfo: c.statusInfo, stats: c.stats})}</div></section>`;
  const note = !running ? `<p class="ag-field__hint">Other installed modules may react to the sim's combat, for example movement restrictions or targeting helpers. Results lists any writes to real actors that Battle Sim blocked or allowed.</p>` : '';
  return `${toolbar}${status}<div class="bsim-score bsim-skin-only" data-score>${scoreHtml(c)}</div><div class="bsim-run">${panel}<div class="bsim-run__log">${log}</div></div>${note}`;
}
export const statusLabel = s => ({idle: 'Ready', running: 'Running', paused: 'Paused', finished: 'Finished'}[s] ?? 'Ready');

const STATUS_TONE = {Winner: 'ok', Defeated: 'danger', Fled: 'warn', Draw: 'accent', Stopped: 'accent', 'Stopped by a problem': 'danger'};
/** One banner per side, in the side's colour with its status as text; the winner first (the report already sorts them). */
export function bannerHtml(s, rep) {
  const status = s.status ?? 'Draw';
  return `<section class="bsim-banner bsim-side--${esc(s.key)}" aria-label="${esc(s.name)}, ${esc(status)}">
    <header class="bsim-banner__head"><h3 class="bsim-banner__name">${esc(s.name)}</h3><span class="ag-badge ag-badge--${STATUS_TONE[status] ?? 'accent'}">${esc(status)}</span></header>
    <dl class="ag-kv"><dt>Standing</dt><dd>${s.standing} of ${s.creatures.length}</dd><dt>Damage dealt</dt><dd>${s.dealt}</dd><dt>Damage taken</dt><dd>${s.taken}</dd><dt>Kills</dt><dd>${s.kills ?? 0}</dd>
      <dt>Rounds survived</dt><dd>${s.survived ?? 0} of ${rep.rounds}</dd><dt>First to fall</dt><dd>${s.firstFall ? `${esc(s.firstFall.name)} (round ${s.firstFall.round})` : 'Nobody'}</dd><dt>Most damage</dt><dd>${s.mvp ? `${esc(s.mvp.name)} (${s.mvp.dealt})` : 'Nobody dealt damage'}</dd>
      ${s.objective ? `<dt>Objective</dt><dd>${esc(s.objective.label)}: <strong>${esc(s.objective.result)}</strong>. ${esc(s.objective.text)}</dd>` : ''}</dl>
    <ul class="bsim-minibars">${s.creatures.map(x => `<li class="bsim-minibar"><span class="bsim-minibar__name">${esc(x.name)}</span>${hpBar({...x, tempHp: 0}, {label: 'Final hit points'})}</li>`).join('')}</ul></section>`;
}

const END_STATE = {up: 'Standing', down: 'Down', stable: 'Stable', dead: 'Dead', fled: 'Fled'};
const END_ICON = {up: 'up', down: 'down', stable: 'stable', dead: 'dead', fled: 'fled'};
const RESULT_ICON = {Winner: 'crown', Defeated: 'dead', Fled: 'fled', Draw: 'na', Stopped: 'na', 'Stopped by a problem': 'na'};

/** The Match MVP: the creature that dealt the most damage over the whole fight (damage only, as the per-side figure always did). */
export function matchMvp(rep) {
  if (rep?.errored) return null;
  const all = (rep?.sides ?? []).flatMap(s => (s.creatures ?? []).map(x => ({...x, sideName: s.name, sideKey: s.key})));
  const top = [...all].sort((a, b) => b.dealt - a.dealt || b.kills - a.kills)[0];
  return top && top.dealt > 0 ? top : null;
}

/** Verdict: the result in large type, the round count, the winner's objective and the Match MVP. Battle Ledger look only. */
export function verdictHtml(rep) {
  const win = rep.sides?.find(s => s.key === rep.winner) ?? null;
  const mvp = matchMvp(rep);
  const title = rep.winnerName ? `<span class="bsim-verdict__crown">${iconHtml('crown')}</span><em>${esc(rep.winnerName)}</em> wins` : esc(rep.errored ? 'Stopped by a problem' : rep.stopped ? 'Stopped' : 'Draw');
  const obj = win?.objective ? `<span>Objective: <b>${esc(win.objective.result)}</b>, ${esc(win.objective.label)}</span>` : '';
  return `<section class="bsim-verdict bsim-skin-only${win ? ` bsim-side--${esc(win.key)}` : ''}" aria-label="Result"><h2 class="bsim-verdict__title">${title}</h2>
    <p class="bsim-verdict__sub"><span><b>${rep.rounds} ${rep.rounds === 1 ? 'round' : 'rounds'}</b></span>${obj}<span>${esc(rep.reason)}</span>
    <span class="bsim-mvp">${iconHtml('laurel')}Match MVP: <b>${rep.errored ? 'not decided, the run stopped' : mvp ? `${esc(mvp.name)} (${esc(mvp.sideName)})` : 'Nobody dealt damage'}</b>${mvp ? `, ${mvp.dealt} damage, ${mvp.kills} ${mvp.kills === 1 ? 'knockout' : 'knockouts'}` : ''}</span></p></section>`;
}

/** One banner and one stat table per side, the winner first (the report already orders them). Battle Ledger look only. */
export function ledgersHtml(rep) {
  const mvp = matchMvp(rep);
  const head = ['#|Rank', 'Creature', 'Status', 'Hit points', 'Dmg|Damage dealt', 'Taken|Damage taken', 'Hit/Miss|Hits and misses', 'Crit|Critical hits', 'Heal|Healing given', 'KO|Knockouts'];
  return `<div class="bsim-ledgers bsim-skin-only">${(rep.sides ?? []).map((s, i) => {
    const status = s.status ?? 'Draw';
    const members = [...(s.creatures ?? [])].sort((a, b) => b.dealt - a.dealt || b.kills - a.kills);
    const healed = members.reduce((n, x) => n + (x.healGiven ?? 0), 0);
    const rows = members.map((x, j) => {
      const isMvp = mvp && x.id === mvp.id;
      return `<div class="bsim-srow bsim-side--${esc(s.key)}${isMvp ? ' is-mvp' : ''}${x.state !== 'up' ? ' is-out' : ''}" role="row"><span class="bsim-srow__n" role="cell">${j + 1}</span>
        <span class="bsim-srow__who" role="cell"><span class="bsim-srow__name">${esc(x.name)}</span>${isMvp ? `<span class="bsim-mvp-tag">${iconHtml('laurel')}MVP</span>` : ''}</span>
        <span class="bsim-srow__state" role="cell"><span class="bsim-state is-${esc(x.state)}">${iconHtml(END_ICON[x.state] ?? 'na')}${esc(END_STATE[x.state] ?? x.state)}</span></span>
        <span class="bsim-srow__hp bsim-hp" role="cell">${hpBar({...x, tempHp: 0}, {label: 'Final hit points'})}</span>
        <span class="bsim-srow__stats">${[['Dmg', x.dealt], ['Taken', x.taken], ['Hit/Miss', `${x.hits}/${x.misses}`], ['Crit', x.crits], ['Heal', x.healGiven], ['KO', x.kills]].map(([k, v]) => `<span class="bsim-num" role="cell" data-label="${k}">${v}</span>`).join('')}</span></div>`;
    }).join('');
    return `<section class="bsim-ledger bsim-side--${esc(s.key)}" aria-label="${esc(s.name)}, ${esc(status)}">
      <header class="bsim-lbanner" data-rank="${i + 1}">${crestHtml(s.key)}<h3 class="bsim-lbanner__name">${esc(s.name)}</h3><span class="bsim-res">${iconHtml(RESULT_ICON[status] ?? 'na')}${esc(status)}</span>
        <p class="bsim-tot"><span><b>${s.standing}/${s.creatures.length}</b> standing</span><span><b>${s.dealt}</b> dealt</span><span><b>${s.taken}</b> taken</span><span><b>${s.kills ?? 0}</b> ${(s.kills ?? 0) === 1 ? 'knockout' : 'knockouts'}</span><span><b>${healed}</b> healed</span>${s.objective ? `<span>Objective <b>${esc(s.objective.result)}</b></span>` : ''}</p></header>
      <div class="bsim-board" role="table" aria-label="${esc(s.name)} stats"><div role="rowgroup"><div class="bsim-srow bsim-srow--head" role="row">${head.map(h => { const [a, b] = h.split('|'); return `<span role="columnheader"${b ? ` aria-label="${esc(b)}"` : ''}>${esc(a)}</span>`; }).join('')}</div></div><div role="rowgroup">${rows}</div></div></section>`;
  }).join('')}</div>`;
}

export function resultsHtml(c) {
  const rep = c.report;
  if (!rep) return `<div class="ag-empty"><p class="ag-empty__title">No results yet</p><p class="ag-empty__text">Run a simulation, and its report appears here.</p></div>`;
  const tone = rep.winner ? 'ok' : 'warn';
  const head = `<p class="ag-notice ag-notice--${tone}" role="status"><i class="fa-solid ${rep.winner ? 'fa-trophy' : 'fa-handshake'}" aria-hidden="true"></i><span><strong>${esc(rep.winnerName ? `${rep.winnerName} wins` : rep.errored ? 'Stopped by a problem' : rep.stopped ? 'Stopped' : 'Draw')}</strong> after ${rep.rounds} ${rep.rounds === 1 ? 'round' : 'rounds'}. ${esc(rep.reason)}${rep.firstFall ? ` First to fall: ${esc(rep.firstFall.name)} (round ${rep.firstFall.round}).` : ''}${rep.skipped ? ` ${rep.skipped} ${rep.skipped === 1 ? 'action was' : 'actions were'} skipped or not combat actions, see the table below.` : ''}</span></p>`;
  const needs = rep.needsMulti?.length ? `<p class="ag-notice ag-notice--warn" role="note"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span><strong>Needs Multiattack data:</strong> ${rep.needsMulti.map(n => esc(n.creature)).join(', ')}. ${esc(MULTI_HINT)}</span></p>` : '';
  const banners = `<div class="bsim-banners">${rep.sides.map(s => bannerHtml(s, rep)).join('')}</div>`;
  const tables = rep.sides.map(s => `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">${esc(s.name)}</h3><span class="ag-badge">${s.standing} of ${s.creatures.length} standing</span></div>
    <div class="ag-table-wrap"><table class="ag-table"><thead><tr><th scope="col">Creature</th><th scope="col">Dealt</th><th scope="col">Taken</th><th scope="col">Hits</th><th scope="col">Misses</th><th scope="col">Crits</th><th scope="col">Healed</th><th scope="col">Kills</th><th scope="col">End state</th></tr></thead><tbody>
    ${s.creatures.map(x => `<tr><th scope="row">${esc(x.name)}</th><td>${x.dealt}</td><td>${x.taken}</td><td>${x.hits}</td><td>${x.misses}</td><td>${x.crits}</td><td>${x.healGiven}</td><td>${x.kills}</td><td>${esc({up: 'Standing', down: 'Down', stable: 'Stable', dead: 'Dead', fled: 'Fled'}[x.state] ?? x.state)}${x.hp !== null && x.state === 'up' ? ` (${x.hp} HP)` : ''}</td></tr>`).join('')}</tbody></table></div></div>`).join('');
  const writes = rep.writes?.length ? `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Writes to real actors</h3><span class="ag-badge ag-badge--warn">${rep.writes.length}</span></div><ul class="bsim-writes">${rep.writes.map(w => `<li><span class="ag-badge ${w.verdict === 'allowed' ? 'ag-badge--accent' : 'ag-badge--warn'}">${w.verdict === 'allowed' ? 'Allowed' : 'Blocked'}</span> ${esc(w.text)}</li>`).join('')}</ul></div>` : '';
  const skippedTable = rep.skippedTable?.length ? `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Skipped actions and non-combat features</h3><span class="ag-badge">${rep.skipped}</span></div><div class="ag-table-wrap"><table class="ag-table"><thead><tr><th scope="col">Kind</th><th scope="col">Reason</th><th scope="col">Count</th><th scope="col">Creatures</th></tr></thead><tbody>${rep.skippedTable.map(r => `<tr><th scope="row">${esc(r.label ?? 'Skipped')}</th><td>${esc(r.reason)}</td><td>${r.count}</td><td>${r.creatures.map(esc).join(', ')}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const timeline = `<details class="ag-fold"><summary class="ag-fold__summary"><span class="ag-fold__title">Round timeline</span><span class="ag-fold__count">${rep.timeline.length}</span></summary><div class="ag-fold__body">${rep.timeline.map(t => `<div class="bsim-round"><h4>Round ${t.round}</h4>${t.notes.length ? `<ul>${t.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="ag-field__hint">Nobody fell or fled.</p>'}${t.hp ? `<p class="ag-field__hint">HP at the end: ${t.hp.map(h => `${esc(h.name)} ${h.hp}`).join(', ')}.</p>` : ''}</div>`).join('')}</div></details>`;
  const effectsTable = rep.effects?.length ? `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Conditions and effects</h3></div><div class="ag-table-wrap"><table class="ag-table"><thead><tr><th scope="col">Effect</th><th scope="col">Applied</th><th scope="col">Did not apply</th><th scope="col">Ended</th></tr></thead><tbody>${rep.effects.map(e => `<tr><th scope="row">${esc(e.name)}</th><td>${e.applied}</td><td>${e.blocked}</td><td>${e.ended}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const progress = rep.objectiveRounds?.length ? `<details class="ag-fold"><summary class="ag-fold__summary"><span class="ag-fold__title">Objective progress</span><span class="ag-fold__count">${rep.objectiveRounds.length}</span></summary><div class="ag-fold__body">${rep.objectiveRounds.map(r => `<div class="bsim-round"><h4>${r.final ? `When the fight ended (round ${r.round})` : `End of round ${r.round}`}</h4><ul>${r.items.map(i => `<li><strong>${esc(i.name)}:</strong> ${esc(i.text)}</li>`).join('')}</ul></div>`).join('')}</div></details>` : '';
  return `<div class="bsim-kit-only">${head}</div>${verdictHtml(rep)}${needs}<div class="bsim-banners-kit bsim-kit-only">${banners}</div>${ledgersHtml(rep)}${writes}<div class="bsim-kit-only">${tables}</div>${effectsTable}${skippedTable}${progress}${timeline}`;
}

export function footerHtml(c) {
  if (c.tab === 'setup') return `<footer class="ag-footer">${btn('cancel-setup', 'Cancel')}<span class="ag-footer__status" role="status">${c.dirty ? 'Unsaved changes' : ''}</span><span class="ag-cluster">${btn('save-setup', 'Save setup')}${btn('run', 'Run simulation', {kind: 'primary', ic: 'fa-solid fa-play', disabled: c.running})}</span></footer>`;
  if (c.tab === 'run') return `<footer class="ag-footer"><span></span><span class="ag-footer__status" role="status">${c.runBlocked ? esc(c.runBlocked.split('\n')[0]) : ''}</span>${btn('run', 'Run simulation', {kind: 'primary', ic: 'fa-solid fa-play', disabled: c.running})}</footer>`;
  return `<footer class="ag-footer"><span class="ag-cluster">${btn('copy-summary', 'Copy summary', {disabled: !c.report})}${btn('copy-full', 'Copy full report', {disabled: !c.report, tip: 'Setup, roster, results and the whole running log'})}${btn('download-report', 'Download report', {disabled: !c.report, ic: 'fa-solid fa-download'})}</span><span class="ag-footer__status" role="status"></span>${btn('post-summary', 'Post summary to chat (GM only)…', {kind: 'primary', ic: 'fa-solid fa-comment', disabled: !c.report})}</footer>`;
}

/** The whole window body. */
export function windowHtml(c) {
  const tabs = [['setup', 'Setup', 'fa-sliders'], ['run', 'Run', 'fa-play'], ['results', 'Results', 'fa-chart-simple']];
  const body = c.tab === 'run' ? runHtml(c) : c.tab === 'results' ? resultsHtml(c) : setupHtml(c);
  return `<div class="ag-window bsim-root">
    <header class="ag-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Battle Sim</h1></div>
      <div class="ag-header__meta"><span class="ag-version">v${esc(c.version)}</span>${btn('help', 'Help', {kind: 'ghost sm', ic: 'fa-solid fa-circle-question'})}</div></header>
    <nav class="ag-tabs bsim-tabs" role="tablist" aria-label="Battle Sim sections">${tabs.map(([k, l, i]) => `<button type="button" role="tab" id="bsim-tab-${k}" data-tab="${k}" aria-controls="bsim-pane" aria-selected="${c.tab === k}" class="${c.tab === k ? 'active' : ''}">${icon(`fa-solid ${i}`)}${l}</button>`).join('')}</nav>
    <div class="bsim-pane ag-scroll" id="bsim-pane" role="tabpanel" aria-labelledby="bsim-tab-${c.tab}" data-keep="pane">${body}</div>
    ${footerHtml(c)}</div>`;
}
