/**
 * Ashen Gate | Dock entries (contract ag-dock/1). This module registers its own dock entry, so it appears in the Dock without
 * the Dock naming it. The values match the Dock's built-in Ashen table; when the Dock is missing nothing happens (see ag-dock-register.mjs).
 */
import {launcherEntry} from './ag-dock-register.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'skill-trees', moduleId: 'ashen-gate-skill-trees', label: 'Skill Trees', icon: 'fa-solid fa-diagram-project', tooltip: 'Open Skill Trees', group: 'prep', order: 40, gmOrder: 90}),
];
