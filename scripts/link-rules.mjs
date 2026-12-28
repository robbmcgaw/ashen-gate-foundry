// Import link check (used by check.mjs): a relative import must resolve to a file, and each named import must be an export of it.
// Foundry loads modules in the browser without extension guessing, so a missing file or export stops the whole module loading.
// Regex based (no parser, no dependencies): good for the plain ES module syntax the modules use.
import fs from 'node:fs';
import path from 'node:path';

const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

// Names a module exports, or null when it re-exports everything (`export * from`), so any name may exist.
export function exportsOf(src) {
  src = strip(src);
  if (/\bexport\s*\*\s*from\b/.test(src)) return null;
  const names = new Set();
  for (const m of src.matchAll(/\bexport\s+(?:async\s+)?(?:function\s*\*?|class)\s*([\w$]+)/g)) names.add(m[1]);
  // `export const A = 1, B = 2;`: take the name that starts each top-level declarator
  for (const m of src.matchAll(/\bexport\s+(?:const|let|var)\s+/g)) {
    let depth = 0, start = true, last = '';
    for (let i = m.index + m[0].length; i < src.length; i++) {
      const c = src[i];
      if (start && /[\w$]/.test(c)) { names.add(/[\w$]+/.exec(src.slice(i))[0]); start = false; }
      if (/['"`]/.test(c)) { const e = src.indexOf(c, i + 1); i = e < 0 ? src.length : e; } // skip a string (templates too, crudely)
      else if (/[([{]/.test(c)) depth++;
      else if (/[)\]}]/.test(c)) depth--;
      else if (!depth && c === ',') start = true;
      else if (!depth && (c === ';' || (c === '\n' && !/[,=+\-*/?:&|(]$/.test(last)))) break;
      if (/\S/.test(c)) last = c;
    }
  }
  for (const m of src.matchAll(/\bexport\s+default\b/g)) names.add('default');
  for (const m of src.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
  }
  return names;
}

// Problems for one file's relative imports. `read(file)` returns the source of a file, or null when it is not a file.
export function linkProblems(file, src, read = f => (fs.existsSync(f) && fs.statSync(f).isFile() ? fs.readFileSync(f, 'utf8') : null)) {
  const problems = [];
  const code = strip(src);
  const check = (spec, named) => {
    if (!/^\.\.?\//.test(spec)) return;
    const target = path.resolve(path.dirname(file), spec.split(/[?#]/)[0]);
    const text = read(target);
    if (text === null) return problems.push(`${spec} does not resolve to a file`);
    const have = named.length ? exportsOf(text) : null;
    for (const n of named) if (have && !have.has(n)) problems.push(`${spec} has no export "${n}"`);
  };
  const names = list => list.split(',').map(p => p.trim().split(/\s+as\s+/)[0]).filter(Boolean);
  for (const m of code.matchAll(/\b(?:import|export)\s+(?:([\w$]+)\s*,?\s*)?(?:\*\s*as\s+[\w$]+\s*|\{([^}]*)\}\s*)?from\s*['"]([^'"]+)['"]/g)) {
    check(m[3], [...(m[1] && /^import/.test(m[0]) ? ['default'] : []), ...(m[2] ? names(m[2]) : [])]);
  }
  for (const m of code.matchAll(/\bimport\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) check(m[1] ?? m[2], []);
  return problems;
}
