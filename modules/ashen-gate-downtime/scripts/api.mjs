/**
 * Public API: game.modules.get('ashen-gate-downtime').api, contract `ag-downtime/1`. Partners compare `api.contract`,
 * never the module version. Reads are for the viewer (a player sees only their own characters); every GM method refuses a
 * non-GM before it touches anything (service.mjs assertGM).
 */
import {VERSION, CONTRACT, SOURCE_SCHEMA, EXTENSIONS} from './constants.mjs';
import {PLAYER_ACCESS_CONTRACT, accessState, setPlayerAccess} from './player-access.mjs';
import {refuse} from './guards.mjs';
import {MODULE_ID} from './constants.mjs';

export function createApi({service, open, openCamp = async () => {}, game}) {
  const flat = input => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) refuse('Choose an activity first.');
    const {inputs, ...rest} = input;
    return {...(inputs && typeof inputs === 'object' ? inputs : {}), ...rest};
  };
  return {
    version: VERSION,
    contract: CONTRACT,
    sourceSchema: SOURCE_SCHEMA,
    open,
    /** Opens the Camp view (full-screen campsite) on this screen. */
    openCamp,
    /** The open period as this viewer may see it, or null. */
    getPeriod: () => service.getPeriod(),
    /** {total, spent, remaining, unit} for a character the viewer owns (or any, for the GM); null when there is no open period. */
    getBudget: actor => service.getBudget(actor),
    /** Offer an activity for this session only (never saved). Returns a function that withdraws it. */
    registerActivity: def => service.registerActivity(def),
    /** Ask for an activity. Players ask for their own characters; the primary GM's client approves. Resolves {requestId, status}. */
    request: async input => { const r = await service.request(flat(input)); return {requestId: r.id, status: r.status}; },
    /** Spend `amount` slots of a character for another module's work. Players: their own characters only. */
    charge: (actor, amount, opts) => service.charge(actor, amount, opts),
    /** Called on the GM's client when a request is resolved (public fields only). Returns a function that stops it. */
    onResolved: fn => service.onResolved(fn),
    /** GM only: write a request's result (it stays hidden until released). */
    resolve: (requestId, input) => service.resolve(requestId, input),
    /** Reserved names for later features; nothing registers here yet. */
    extensions: Object.freeze(Object.fromEntries(EXTENSIONS.map(name => [name, null]))),
    playerAccess: {contract: PLAYER_ACCESS_CONTRACT, getState: () => accessState(game, MODULE_ID), setEnabled: enabled => setPlayerAccess(game, MODULE_ID, enabled)},
    /** GM only. */
    gm: {
      config: () => service.gmConfig(),
      saveConfig: patch => service.saveConfig(patch),
      createPeriod: input => service.createPeriod(input),
      updatePeriod: patch => service.updatePeriod(patch),
      presentPeriod: opts => service.presentPeriod(opts),
      setCampOpen: open => service.setCampOpen(open),
      closePeriod: () => service.closePeriod(),
      requests: () => service.listRequests(),
      approve: (id, adj) => service.approve(id, adj),
      adjust: (id, adj) => service.adjust(id, adj),
      reject: (id, adj) => service.reject(id, adj),
      release: ids => service.release(ids),
      deliver: ids => service.deliver(ids),
      previewImport: data => service.previewImport(data),
      importActivities: data => service.applyImport(data),
      saveActivity: rec => service.saveActivity(rec),
      deleteActivity: id => service.deleteActivity(id),
    },
  };
}
