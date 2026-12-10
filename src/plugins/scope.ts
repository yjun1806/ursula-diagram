// Keeps the drawings of one page apart. An inline SVG shares two things with the page it stands in: the rules of its
// <style> element apply to the whole document, and its ids are the document's. Two drawings on a page would style
// each other's elements (the later sheet wins) and point at each other's markers and clip paths (the first definition
// wins). So every drawing gets a scope name: each selector of its sheet matches only inside it, and each id and each
// reference to one carries the name.
//
// The sheet is read as the engine writes it and no further: rules of class and attribute selectors, `@media` blocks
// of such rules, quoted strings in values. Anything else is an error, so a new construct in the engine's sheets fails
// the tests instead of leaking out of a drawing.
import type { SvgElement, SvgText } from './svg-tree.ts';

/** FNV-1a over the UTF-16 units of the text, as seven base-36 digits. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36).padStart(7, '0');
}

/**
 * Names the scopes of one page: call it once per page and give each drawing's SVG to the function it returns.
 *
 * The name comes from the drawing's own text, so the same site built twice gives the same HTML, and a drawing keeps
 * its name when another one is added above it. A drawing that occurs again on the page (or shares a hash) gets a
 * count after the name, which keeps the names of one page distinct. Two pages can only share a name for the same
 * drawing, whose rules and definitions are then the same ones.
 */
export function scopeNames(): (svg: string) => string {
  const seen = new Map<string, number>();
  return (svg) => {
    const name = `u${hash(svg)}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return count === 0 ? name : `${name}-${count + 1}`;
  };
}

/**
 * The index of the first `target` at or after `from` that stands outside a quoted string, or -1. Throws on what the
 * engine never writes in a sheet: a character of `refused`, a comment, an escape in a string, and `<` or `&`, which
 * an HTML page would read as markup inside an inline SVG.
 */
function find(css: string, from: number, target: string, refused: string): number {
  for (let i = from; i < css.length; i++) {
    const char = css[i] as string;
    if (char === target) return i;
    if (char === '"' || char === "'") {
      const end = css.indexOf(char, i + 1);
      if (end === -1) throw new Error(`scope: a string in the style sheet never ends at ${i}`);
      if (css.slice(i, end).includes('\\')) throw new Error(`scope: an escape in a string of the style sheet at ${i}`);
      i = end;
    } else if (refused.includes(char) || char === '<' || char === '&' || char === '\\' || (char === '/' && css[i + 1] === '*')) {
      throw new Error(`scope: cannot read the style sheet at ${i}: ${css.slice(i, i + 40)}`);
    }
  }
  return -1;
}

const CLASS = /\.(-?[A-Za-z_][\w-]*)/y;
const ATTRIBUTE = /\[\s*([A-Za-z_][\w:-]*)\s*(?:[~|^$*]?=\s*(?:"[^"\\]*"|'[^'\\]*'|[\w-]+)\s*)?\]/y;
const COMBINATOR = /\s*[>+~]\s*|\s+/y;

/** The end of the compound selector that starts at `from` (class and attribute selectors only), with its class and attribute names. */
function compound(selector: string, from: number): { end: number; classes: string[]; attributes: string[] } {
  const classes: string[] = [];
  const attributes: string[] = [];
  let at = from;
  for (;;) {
    CLASS.lastIndex = at;
    ATTRIBUTE.lastIndex = at;
    const cls = CLASS.exec(selector);
    const attribute = cls ? null : ATTRIBUTE.exec(selector);
    const part = cls ?? attribute;
    if (!part) break;
    (cls ? classes : attributes).push(part[1] ?? '');
    at += part[0].length;
  }
  if (at === from) throw new Error(`scope: cannot read the selector ${selector} at ${from}`);
  return { end: at, classes, attributes };
}

/**
 * One selector made to match only inside the drawing of the scope. The root element carries the scope class, so a
 * selector that starts at the root (`.ursula`, `.ursula .x`) gets the class on its first part and any other one gets
 * the root before it. The class is written in `:where()`, which counts for nothing in the specificity: a rule keeps
 * the weight it had, and a site's own rule for a drawing's class wins or loses as it did before.
 */
function scopeSelector(selector: string, scope: string, root: SvgElement): string {
  const rootClasses = (root.properties.class ?? '').split(/\s+/);
  const first = compound(selector, 0);
  // Every part has to be one the reader knows: a pseudo-class, an id or an element name stops here.
  for (let at = first.end; at < selector.length; ) {
    COMBINATOR.lastIndex = at;
    const combinator = COMBINATOR.exec(selector);
    if (!combinator) throw new Error(`scope: cannot read the selector ${selector} at ${at}`);
    at = compound(selector, at + combinator[0].length).end;
  }
  if (first.classes.some((name) => rootClasses.includes(name))) return `${selector.slice(0, first.end)}:where(.${scope})${selector.slice(first.end)}`;
  // Without a class of the root, an attribute the root has (`[data-theme]`) may mean the root or an element inside.
  const unclear = first.attributes.find((name) => name in root.properties);
  if (unclear !== undefined) throw new Error(`scope: the selector ${selector} may mean the root by [${unclear}]`);
  return `:where(.${scope}) ${selector}`;
}

function scopeSelectors(prelude: string, scope: string, root: SvgElement): string {
  const selectors: string[] = [];
  for (let at = 0; ; ) {
    const comma = find(prelude, at, ',', '(){};@');
    selectors.push(prelude.slice(at, comma === -1 ? prelude.length : comma).trim());
    if (comma === -1) break;
    at = comma + 1;
  }
  return selectors.map((selector) => scopeSelector(selector, scope, root)).join(',');
}

const URL = /url\(\s*(["']?)#([^"')\s]+)\1\s*\)/g;

/** The text with every `url(#id)` pointing at the id the drawing now has; throws on an id the drawing does not have. */
function scopeUrls(text: string, rename: (id: string) => string): string {
  return text.replace(URL, (_, quote: string, id: string) => `url(${quote}#${rename(id)}${quote})`);
}

/** The style sheet with every selector scoped and every `url(#id)` renamed, everything else as it was written. */
export function scopeSheet(css: string, scope: string, root: SvgElement, rename: (id: string) => string): string {
  let out = '';
  let at = 0;
  const rules = (inside: boolean): void => {
    for (;;) {
      const start = at;
      while (at < css.length && /\s/.test(css[at] as string)) at++;
      out += css.slice(start, at);
      if (at === css.length) {
        if (inside) throw new Error('scope: a block of the style sheet never ends');
        return;
      }
      if (css[at] === '}') {
        if (!inside) throw new Error(`scope: a stray } in the style sheet at ${at}`);
        return;
      }
      const open = find(css, at, '{', '};');
      if (open === -1) throw new Error(`scope: cannot read the style sheet at ${at}: ${css.slice(at, at + 40)}`);
      const prelude = css.slice(at, open);
      at = open + 1;
      if (prelude.startsWith('@')) {
        // `@media` holds rules like the sheet itself. Any other at-rule (`@keyframes`, `@font-face`, `@import`) names
        // or loads something for the whole page and would need a scope of its own kind.
        if (!/^@media[\s(]/.test(prelude)) throw new Error(`scope: cannot scope the at-rule ${prelude.trim()}`);
        out += `${prelude}{`;
        rules(true);
      } else {
        const close = find(css, at, '}', '{');
        if (close === -1) throw new Error('scope: a rule of the style sheet never ends');
        out += `${scopeSelectors(prelude, scope, root)}{${scopeUrls(css.slice(at, close), rename)}`;
        at = close;
      }
      out += '}';
      at++;
    }
  };
  rules(false);
  return out;
}

/** Attributes whose value is one id or a list of ids. */
const ID_LISTS = new Set(['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-details', 'aria-flowto', 'aria-activedescendant', 'aria-errormessage']);
const LINKS = new Set(['href', 'xlink:href']);

function ids(node: SvgElement, into: Set<string>): Set<string> {
  if (node.properties.id !== undefined) into.add(node.properties.id);
  for (const child of node.children) if (child.type === 'element') ids(child, into);
  return into;
}

/**
 * The drawing with the scope: the class on its root, its style sheet scoped, and every id and every reference to one
 * (`url(#id)` in any attribute and in the sheet, `href="#id"`, the `aria-` id lists) ending in the scope name. The tree
 * given is left as it was. Throws when a reference names an id the drawing does not have.
 */
export function scopeDrawing(root: SvgElement, scope: string): SvgElement {
  const known = ids(root, new Set());
  const rename = (id: string): string => {
    if (!known.has(id)) throw new Error(`scope: #${id} is not an id of the drawing`);
    return `${id}-${scope}`;
  };
  const attribute = (name: string, value: string): string => {
    if (name === 'id') return rename(value);
    if (LINKS.has(name)) return value.startsWith('#') ? `#${rename(value.slice(1))}` : value;
    if (ID_LISTS.has(name)) return value.split(/\s+/).filter((id) => id !== '').map(rename).join(' ');
    if (value.startsWith('#') && known.has(value.slice(1))) throw new Error(`scope: ${name}="${value}" names an id in a way the reader does not know`);
    return scopeUrls(value, rename);
  };
  const walk = (node: SvgElement | SvgText, parent: SvgElement | undefined): SvgElement | SvgText => {
    if (node.type === 'text') return parent?.tagName === 'style' ? { type: 'text', value: scopeSheet(node.value, scope, root, rename) } : node;
    const properties = Object.fromEntries(Object.entries(node.properties).map(([name, value]) => [name, attribute(name, value)]));
    return { type: 'element', tagName: node.tagName, properties, children: node.children.map((child) => walk(child, node)) };
  };
  const scoped = walk(root, undefined) as SvgElement;
  return { ...scoped, properties: { ...scoped.properties, class: [root.properties.class ?? '', scope].filter((name) => name !== '').join(' ') } };
}
