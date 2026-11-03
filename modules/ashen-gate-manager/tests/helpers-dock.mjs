// The templates as they render for each state of the Dock hand-off. The conditional blocks that read `dockOwns` / `dockHosted` are resolved the way Handlebars
// would, so the structure tests can read the markup of one state at a time:
//   withoutDock(src)       the Dock is not active: the markup General Manager always had (nothing about the Dock appears)
//   withDock(src)          the Dock is active but cannot be hosted (Dock 0.1.0): the "Managed by the Dock module" panels
//   withDockHosted(src)    the Dock hosts its form in the Modules area (Dock 0.2.0 and later)
export function renderFlags(src, flags) {
  const tokens = src.split(/(\{\{[#/]?(?:if|unless|each|with)\b[^}]*\}\}|\{\{else\}\})/);
  const out = [], stack = [];
  let skip = 0;
  const flagOf = expr => { const m = /^\s*(dockOwns|dockHosted)\s*$/.exec(expr); return m ? m[1] : null; };
  for (const t of tokens) {
    const open = t.match(/^\{\{#(if|unless|each|with)\b([^}]*)\}\}$/);
    if (open) {
      const flag = open[1] === 'if' || open[1] === 'unless' ? flagOf(open[2]) : null;
      if (flag) {
        const truth = Boolean(flags[flag]), keep = open[1] === 'if' ? truth : !truth;
        stack.push({flag: true, keep, elseSeen: false});
        if (!keep) skip++;
        continue;
      }
      stack.push({flag: false});
      if (skip === 0) out.push(t);
      continue;
    }
    if (t === '{{else}}') {
      const top = stack[stack.length - 1];
      if (top?.flag) { if (top.keep) skip++; else skip--; top.keep = !top.keep; continue; }
      if (skip === 0) out.push(t);
      continue;
    }
    if (/^\{\{\/(if|unless|each|with)\}\}$/.test(t)) {
      const top = stack.pop();
      if (top?.flag) { if (!top.keep) skip--; continue; }
      if (skip === 0) out.push(t);
      continue;
    }
    if (skip === 0) out.push(t);
  }
  return out.join('');
}
export const withoutDock = src => renderFlags(src, {dockOwns: false, dockHosted: false});
export const withDock = src => renderFlags(src, {dockOwns: true, dockHosted: false});
export const withDockHosted = src => renderFlags(src, {dockOwns: true, dockHosted: true});
