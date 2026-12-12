/** Just enough of Foundry's JournalEntry / page / permission model for the storage tests. */
const LEVELS = {INHERIT: -1, NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3};
let nextId = 1;
const id = () => `id${nextId++}`;
const getFlag = flags => (scope, key) => flags?.[scope]?.[key];
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** Foundry's update merge: plain objects merge key by key, anything else is replaced, and a `-=key` marker deletes `key`. */
const merge = (target, source) => {
  for (const [k, v] of Object.entries(source)) {
    if (k.startsWith('-=')) { delete target[k.slice(2)]; continue; }
    if (plain(v)) target[k] = merge(plain(target[k]) ? target[k] : {}, v);
    else target[k] = structuredClone(v);
  }
  return target;
};
/** What a flag holds after Foundry's setFlag(scope, key, value) over `old`: objects merge, `-=key` deletes. For Actor mocks. */
export const mergeFlag = (old, value) => merge({v: structuredClone(old)}, {v: value}).v;
const expand = data => {
  const out = {};
  for (const [path, v] of Object.entries(data)) {
    const keys = path.split('.'); let o = out;
    keys.slice(0, -1).forEach(k => { o = o[k] ??= {}; });
    o[keys.at(-1)] = v;
  }
  return out;
};
const level = (ownership, user) => ownership?.[user.id] ?? ownership?.default ?? 0;

class Page {
  constructor(parent, data) { Object.defineProperty(this, 'parent', {value: parent}); this.id = id(); merge(this, structuredClone(data)); }
  getFlag(scope, key) { return getFlag(this.flags)(scope, key); }
  async update(data) { await this.parent.updateEmbeddedDocuments('JournalEntryPage', [{_id: this.id, ...data}]); return this; }
  testUserPermission(user, need) {
    if (user.isGM) return true;
    let l = level(this.ownership, user);
    if (l === LEVELS.INHERIT) l = level(this.parent.ownership, user);
    return l >= LEVELS[need];
  }
}
export class Journal {
  constructor(data) { this.id = id(); this.pages = []; merge(this, structuredClone(data)); }
  getFlag(scope, key) { return getFlag(this.flags)(scope, key); }
  async update(data) { merge(this, expand(data)); return this; }
  async createEmbeddedDocuments(_, list) { const made = list.map(d => new Page(this, d)); this.pages.push(...made); return made; }
  async updateEmbeddedDocuments(_, list) { for (const d of list) merge(this.pages.find(p => p.id === d._id), expand(d)); }
  async deleteEmbeddedDocuments(_, ids) { this.pages = this.pages.filter(p => !ids.includes(p.id)); }
}
export class Scene {
  constructor() { this.id = id(); this.notes = []; this.drawings = []; this.name = 'Test Scene'; this.uuid = `Scene.${this.id}`; }
  list(type) { return type === 'Drawing' ? 'drawings' : 'notes'; }
  async createEmbeddedDocuments(type, list) {
    const scene = this;
    const made = list.map(d => { const did = id(); return {id: did, uuid: `${scene.uuid}.${type}.${did}`, ...structuredClone(d), getFlag(s, k) { return this.flags?.[s]?.[k]; }}; });
    this[this.list(type)].push(...made); return made;
  }
  // Foundry merges object fields (flags, texture) on update; so does this.
  async updateEmbeddedDocuments(type, list) { this.updates = (this.updates ?? 0) + 1; for (const d of list) merge(this[this.list(type)].find(n => n.id === d._id), expand(d)); }
  async deleteEmbeddedDocuments(type, ids) { const k = this.list(type); this[k] = this[k].filter(n => !ids.includes(n.id)); }
}

export const gm = {id: 'gm', isGM: true};
export const player = {id: 'p1', isGM: false};

export function installFoundry() {
  const journal = [];
  globalThis.CONST = {DOCUMENT_OWNERSHIP_LEVELS: LEVELS, JOURNAL_ENTRY_PAGE_FORMATS: {HTML: 1}};
  globalThis.game = {user: gm, journal, folders: [], scenes: []};
  globalThis.Folder = {create: async d => ({id: id(), ...d})};
  globalThis.JournalEntry = {create: async d => { const j = new Journal(d); journal.push(j); return j; }};
  return globalThis.game;
}
