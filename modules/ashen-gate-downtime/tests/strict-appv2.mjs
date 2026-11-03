/**
 * A stand-in for Foundry V14's ApplicationV2 that is as strict as the real one about its read-only members:
 * `form`, `element`, `window`, `options`, `id`, `position`, `state`, `title`, `rendered` and `minimized` are getters
 * on the prototype with no setter, so a subclass that assigns `this.form = ...` throws a TypeError (ES modules run in
 * strict mode). A plain-object mock hides that, which is how Downtime 0.1.1 shipped a window that could not open.
 */
export const READ_ONLY_MEMBERS = ['form', 'element', 'window', 'options', 'id', 'position', 'state', 'title', 'rendered', 'minimized'];

export class StrictApplicationV2 {
  #own = {options: {}, rendered: false};
  constructor(options = {}) { this.#own.options = options; this.#own.position = options.position ?? {}; this.#own.id = options.id ?? 'app-1'; }
  get form() { return null; }
  get element() { return null; }
  get window() { return {}; }
  get options() { return this.#own.options; }
  get id() { return this.#own.id; }
  get position() { return this.#own.position; }
  get state() { return 0; }
  get title() { return 'Title'; }
  get rendered() { return this.#own.rendered; }
  get minimized() { return false; }
  async render() { this.#own.rendered = true; return this; }
  async close() { this.#own.rendered = false; return this; }
}

/** Throws if any of the read-only names is assigned in `source` (a module's text) as `this.<name> =`, `+=`, `||=` and so on. */
export function assignedReadOnlyNames(source) {
  const found = [];
  const re = new RegExp(`\\bthis\\.(${READ_ONLY_MEMBERS.join('|')})\\s*(?:[-+*/%&|^?]{0,2}=(?!=))`, 'g');
  for (const m of source.matchAll(re)) found.push(m[1]);
  return found;
}
