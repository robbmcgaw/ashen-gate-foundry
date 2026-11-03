/** Permission guards. Every GM method of the service and the API calls assertGM first, so a player who bypasses the window is refused. */
export class DowntimeRefusal extends Error {
  constructor(message) { super(message); this.name = 'DowntimeRefusal'; }
}
export const refuse = message => { throw new DowntimeRefusal(message); };
export function assertGM(user) {
  if (user?.isGM !== true) refuse('Only the GM can do that.');
}
