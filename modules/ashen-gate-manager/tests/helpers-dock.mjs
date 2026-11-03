// The GM Setup template as it renders when the Dock module is NOT active (dockOwns false): the old structure tests read it this way.
// The {{#if dockOwns}} pointer sections are dropped, {{#unless dockOwns}} wrappers are opened up, and {{#if dockOwns}}A{{else}}B{{/if}} becomes B.
export function withoutDock(src) {
  const tokens = src.split(/(\{\{[#/]?(?:if|unless|each|with)\b[^}]*\}\}|\{\{else\}\})/);
  const out = [], stack = [];
  let skip = 0;
  for (const t of tokens) {
    const open = t.match(/^\{\{#(if|unless|each|with)\b([^}]*)\}\}$/);
    if (open) {
      const dock = /\bdockOwns\b/.test(open[2]);
      stack.push({kind: open[1], dock, elseSeen: false});
      if (dock && open[1] === 'if') { skip++; continue; }          // the Dock-active branch is dropped
      if (dock && open[1] === 'unless') continue;                   // the wrapper is opened up
      if (skip === 0) out.push(t);
      continue;
    }
    if (/^\{\{else\}\}$/.test(t)) {
      const top = stack[stack.length - 1];
      if (top?.dock && top.kind === 'if') { top.elseSeen = true; skip--; continue; }
      if (skip === 0) out.push(t);
      continue;
    }
    if (/^\{\{\/(if|unless|each|with)\}\}$/.test(t)) {
      const top = stack.pop();
      if (top?.dock && top.kind === 'if') { if (!top.elseSeen) skip--; continue; }
      if (top?.dock && top.kind === 'unless') continue;
      if (skip === 0) out.push(t);
      continue;
    }
    if (skip === 0) out.push(t);
  }
  return out.join('');
}

/** The same template as it renders when the Dock module IS active (dockOwns true): pointer sections shown, the dock controls dropped. */
export function withDock(src) {
  const tokens = src.split(/(\{\{[#/]?(?:if|unless|each|with)\b[^}]*\}\}|\{\{else\}\})/);
  const out = [], stack = [];
  let skip = 0;
  for (const t of tokens) {
    const open = t.match(/^\{\{#(if|unless|each|with)\b([^}]*)\}\}$/);
    if (open) {
      const dock = /\bdockOwns\b/.test(open[2]);
      stack.push({kind: open[1], dock, elseSeen: false});
      if (dock && open[1] === 'if') continue;                      // the Dock-active branch is kept
      if (dock && open[1] === 'unless') { skip++; continue; }      // the wrapper is dropped
      if (skip === 0) out.push(t);
      continue;
    }
    if (/^\{\{else\}\}$/.test(t)) {
      const top = stack[stack.length - 1];
      if (top?.dock && top.kind === 'if') { top.elseSeen = true; skip++; continue; }
      if (skip === 0) out.push(t);
      continue;
    }
    if (/^\{\{\/(if|unless|each|with)\}\}$/.test(t)) {
      const top = stack.pop();
      if (top?.dock && top.kind === 'if') { if (top.elseSeen) skip--; continue; }
      if (top?.dock && top.kind === 'unless') { skip--; continue; }
      if (skip === 0) out.push(t);
      continue;
    }
    if (skip === 0) out.push(t);
  }
  return out.join('');
}
