/** Actors-sidebar launcher (shared helper). One button for everyone allowed in: players when Player Access is on, and the GM always. */
import {mountLauncher, launcherRoot} from './ag-launchers.mjs';
import {MODULE_ID} from './constants.mjs';

export function mountDowntimeLauncher(directory, html, {visible, onOpen}) {
  return mountLauncher(launcherRoot(directory, html), {moduleId: MODULE_ID, label: 'Downtime', icon: 'fa-solid fa-campground', onClick: onOpen, visible});
}
