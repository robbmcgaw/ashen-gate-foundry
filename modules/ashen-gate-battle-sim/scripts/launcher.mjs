/** GM-only launcher in the Scenes sidebar (Foundry shows that tab to GMs only; the mount is gated on isGM as well). */
const SELECTOR = '[data-ag-module="ashen-gate-battle-sim"]';
export function mountBattleSimLauncher(root, {isGM, onOpen} = {}) {
  const element = root?.jquery ? root[0] : Array.isArray(root) ? root[0] : root;
  if (!element?.querySelector) return false;
  if (!isGM || typeof onOpen !== 'function') { for (const b of element.querySelectorAll(SELECTOR)) b.remove(); return false; }
  const header = element.querySelector('.directory-header, [data-part="header"]');
  const list = element.querySelector('.directory-list, [data-part="directory"]');
  const container = header?.parentElement ?? list?.parentElement ?? element;
  let group = element.querySelector('[data-ag-launch-group="scenes"]');
  if (!group) {
    group = document.createElement('div');
    group.className = 'ag-sidebar-launch-group ag-sidebar-launchers';
    group.dataset.agLaunchGroup = 'scenes';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Ashen Gate GM tools');
    container.prepend(group);
    if (header?.parentElement === container) header.before(group);
    else if (list?.parentElement === container) list.before(group);
  }
  const existing = [...group.querySelectorAll(SELECTOR)];
  let button = existing[0];
  for (const d of existing.slice(1)) d.remove();
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.dataset.agModule = 'ashen-gate-battle-sim';
    button.className = 'ag-sidebar-launch-button';
    button.dataset.agOrder = '20';
    button.innerHTML = '<i class="fa-solid fa-shield-halved" aria-hidden="true"></i><span>Battle Sim</span>';
    button.title = 'Open Ashen Gate Battle Sim (GM only)';
    button.setAttribute('aria-label', 'Open Ashen Gate Battle Sim (GM)');
    button.addEventListener('click', event => {
      event.preventDefault();
      if (globalThis.game?.user?.isGM === false) return;
      Promise.resolve().then(onOpen).catch(error => { console.error('ashen-gate-battle-sim launcher:', error); globalThis.ui?.notifications?.error(error?.message ?? String(error)); });
    });
    group.append(button);
  }
  return true;
}
