/**
 * Hides scene control groups and tools for the current user's profile through the `getSceneControlButtons` hook (Dock 0.2.0).
 *
 * Mechanism (checked against the Foundry 14.367 source, not run live): `SceneControls#prepareControls` builds an object keyed by group name, calls the hook, then
 * deletes every control whose `visible` is false, every tool whose `visible` is false, and a group left with no tools, and picks a default tool for a group whose
 * active tool went. So the Dock only sets `visible = false` in the data layer: handlers, flyouts, the active-tool highlight and the keyboard stay Foundry's.
 * The hook is registered at `ready`, after every other module's `init` listener, so it also covers tools they add. A live change rebuilds the controls with
 * `ui.controls.render({reset: true})`, activating the Tokens group first when the open group is going away.
 *
 * Never for a GM: the Tokens group and its Select tool (so a GM can always move a token and open the sidebar Settings). Never throws; any failure leaves the controls alone.
 */
import { planHiding, applyPlan, SCENE_CATALOG, hidesNothing } from './tool-policy.js';
import { LOG } from './config.js';

export const GM_PROTECT = Object.freeze({ groups: ['tokens'], tools: { tokens: ['select'] } });

/** The switches and policy the current state asks for, as the plan input. */
export function hidingInput(state, isGM) {
  return {
    policy: state?.toolPolicy ?? { v: 1, groups: {} },
    options: { switches: { regions: state?.hideRegionControls === true, notes: state?.hideNoteControls === true }, protect: isGM ? GM_PROTECT : {}, keepTokens: state?.dockSceneControls === true, tokensOnly: !isGM && state?.dockSceneControls === true }
  };
}
/** A stand-in controls object with every catalog group and tool, to learn which groups a policy removes. */
function catalogControls() { return Object.fromEntries(SCENE_CATALOG.map(g => [g.id, { name: g.id, tools: Object.fromEntries(g.tools.map(([id]) => [id, { name: id }])) }])); }
export function hiddenGroupsFor(state, isGM) {
  const { policy, options } = hidingInput(state, isGM);
  return planHiding(catalogControls(), policy, options).groups;
}
const signature = (state, isGM) => JSON.stringify([state?.toolPolicy, state?.hideRegionControls === true, state?.hideNoteControls === true, state?.dockSceneControls === true, isGM]);

export const activeControlName = ui => ui?.controls?.control?.name ?? ui?.controls?.activeControl ?? null;

/** Rebuilds the controls so the hook runs again; activates Tokens first when the open group is being hidden. Feature-detected; never throws. */
export function rebuildSceneControls(ui, { leaveGroups = [] } = {}) {
  try {
    const controls = ui?.controls;
    if (!controls) return false;
    const options = { reset: true };
    if (leaveGroups.includes(activeControlName(ui))) options.control = 'tokens';
    if (typeof controls.render === 'function') { controls.render(options); return true; }
    if (typeof controls.initialize === 'function') { controls.initialize(options.control ? { control: 'tokens' } : undefined); return true; }
  } catch (error) { console.warn(LOG, 'Scene controls not rebuilt', error); }
  return false;
}

export function installSceneToolPolicy({ game, hooks, getUi = () => globalThis.ui }) {
  let state = null, stop = null, hookId, last = null;
  const isGM = () => Boolean(game?.user?.isGM);
  const onControls = controls => {
    try {
      if (!state) return;
      const { policy, options } = hidingInput(state.getState(), isGM());
      applyPlan(controls, planHiding(controls, policy, options));
    } catch (error) { console.warn(LOG, 'Scene tools not filtered', error); }
  };
  const apply = () => {
    try {
      const now = state.getState(), sig = signature(now, isGM());
      if (sig === last) return;
      const first = last === null;
      last = sig;
      // Nothing to hide and nothing was hidden before: leave the controls exactly as Foundry built them.
      const none = hidesNothing(now.toolPolicy) && !now.hideRegionControls && !now.hideNoteControls;
      if (first && none) return;
      rebuildSceneControls(getUi(), { leaveGroups: hiddenGroupsFor(now, isGM()) });
    } catch (error) { console.warn(LOG, 'Scene tools not updated', error); }
  };
  return {
    apply,
    attach(next) {
      state = next;
      if (hookId === undefined) hookId = hooks?.on?.('getSceneControlButtons', onControls);
      if (typeof stop === 'function') stop();
      stop = state?.subscribe?.(apply) ?? null;
      // The controls may already be built without the policy: rebuild once, but only when there is something to hide.
      last = null;
      apply();
    },
    stop() { if (hookId !== undefined) hooks?.off?.('getSceneControlButtons', hookId); hookId = undefined; if (typeof stop === 'function') stop(); stop = null; state = null; }
  };
}
