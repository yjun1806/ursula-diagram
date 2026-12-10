// Reads the SVG the engine writes into a tree of elements and texts, in the shape the unified ecosystem calls hast.
// It reads only what the engine emits: well-formed XML with elements, double-quoted attributes, text, the five named
// entities and numeric ones, and a <style> element whose style sheet is written as it is. It is not an HTML parser;
// anything else in the text is an error.

/** A text of the drawing, entities already read. */
export interface SvgText {
  type: 'text';
  value: string;
}

/** An element of the drawing. `properties` holds the attributes under the names the SVG writes (`class`, `text-anchor`). */
export interface SvgElement {
  type: 'element';
  tagName: string;
  properties: Record<string, string>;
  children: Array<SvgElement | SvgText>;
}

const NAMED: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, name: string) => {
    if (name.startsWith('#x')) return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    if (name.startsWith('#')) return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
    const char = NAMED[name];
    if (char === undefined) throw new Error(`svgTree: unknown entity ${whole}`);
    return char;
  });
}

const TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[A-Za-z_:][\w:.-]*="[^"]*")*)\s*(\/?)>/y;
const ATTRIBUTE = /([A-Za-z_:][\w:.-]*)="([^"]*)"/g;

/** The element tree of one SVG string drawn by the engine; throws when the string is not one whole element. */
export function svgTree(svg: string): SvgElement {
  const root: SvgElement = { type: 'element', tagName: '', properties: {}, children: [] };
  const open: SvgElement[] = [root];
  let at = 0;
  while (at < svg.length) {
    const parent = open[open.length - 1] as SvgElement;
    const next = svg.indexOf('<', at);
    const text = svg.slice(at, next === -1 ? svg.length : next);
    if (text !== '') {
      // The engine writes its style sheet unescaped; every other text has its entities.
      if (open.length > 1) parent.children.push({ type: 'text', value: parent.tagName === 'style' ? text : decode(text) });
      else if (text.trim() !== '') throw new Error(`svgTree: text outside the drawing at ${at}`);
    }
    if (next === -1) break;
    TAG.lastIndex = next;
    const tag = TAG.exec(svg);
    if (!tag) throw new Error(`svgTree: cannot read the tag at ${next}: ${svg.slice(next, next + 40)}`);
    const [whole, closing, name = '', attributes = '', selfClosing] = tag;
    at = next + whole.length;
    if (closing) {
      if (open.length < 2 || parent.tagName !== name) throw new Error(`svgTree: </${name}> at ${next} closes nothing`);
      open.pop();
      continue;
    }
    const element: SvgElement = {
      type: 'element',
      tagName: name,
      properties: Object.fromEntries([...attributes.matchAll(ATTRIBUTE)].map((m) => [m[1] ?? '', decode(m[2] ?? '')])),
      children: [],
    };
    parent.children.push(element);
    if (!selfClosing) open.push(element);
  }
  if (open.length !== 1) throw new Error(`svgTree: <${(open[open.length - 1] as SvgElement).tagName}> is never closed`);
  const [only, ...rest] = root.children;
  if (only === undefined || only.type !== 'element' || rest.length > 0) throw new Error('svgTree: expected one element');
  return only;
}

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The tree written as the engine writes SVG: attributes in their order, text and values escaped, the style sheet as it is. */
export function svgText(node: SvgElement | SvgText, raw = false): string {
  if (node.type === 'text') return raw ? node.value : escape(node.value);
  const attributes = Object.entries(node.properties).map(([name, value]) => ` ${name}="${escape(value)}"`).join('');
  if (node.children.length === 0) return `<${node.tagName}${attributes}/>`;
  return `<${node.tagName}${attributes}>${node.children.map((child) => svgText(child, node.tagName === 'style')).join('')}</${node.tagName}>`;
}
