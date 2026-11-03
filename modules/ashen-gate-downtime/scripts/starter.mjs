/**
 * The four generic starter activities every world gets (seeded into the library the first time the GM opens Downtime).
 * Generic by design: no costs, no checks, no times beyond what a rule gives. Null means "the GM is asked when the request is approved".
 * Scribing takes its time and gold per spell level from GM Setup (see rules.mjs scribingCost).
 */
const base = {status: 'draft', slots: null, gold: null, requires_approval: null, visibility: 'players', adapter: null, outcome_text: ''};
export const STARTER_ACTIVITIES = Object.freeze([
  {...base, id: 'DT-ACT-CRAFTING', name: 'Crafting', kind: 'crafting', pay_source: 'gm', category: 'Making',
    summary: 'Make something.', description: 'Make an item using the crafting rules your GM allows. The GM sets the time, any cost and the result.'},
  {...base, id: 'DT-ACT-RESEARCH', name: 'Research', kind: 'research', pay_source: 'gm', category: 'Learning',
    summary: 'Find something out.', description: 'Look into something: a new recipe, a rumor, an investigation. The GM resolves it and tells you what you find.'},
  {...base, id: 'DT-ACT-SCRIBING', name: 'Scribing', kind: 'scribing', pay_source: 'character', category: 'Learning',
    summary: 'Copy a spell into a spellbook.', description: 'Copy a spell into your spellbook. Time and gold depend on the spell level, using the values in GM Setup. The GM approves it.'},
  {...base, id: 'DT-ACT-WORKING', name: 'Working', kind: 'working', pay_source: 'gm', category: 'Work',
    summary: 'Spend the time working.', description: 'Spend the time working for or with someone, such as a faction. The GM decides what it earns.'},
]);
