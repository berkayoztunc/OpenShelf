/**
 * Small, dependency-free XML reader for product feeds (Workers have no DOMParser).
 * Safe by design: DOCTYPE/entity declarations are skipped and never expanded (no "billion laughs"), only the five XML
 * entities, numeric references and a few common HTML ones are decoded; node count and depth are capped.
 */

export interface XmlNode { name: string; attrs: Record<string, string>; children: XmlNode[]; text: string; parent: XmlNode | null }

export class XmlError extends Error {}

const MAX_NODES = 1_000_000;
const MAX_DEPTH = 200;
const NAMED: Record<string, string> = {
  lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " ",
  ccedil: "ç", Ccedil: "Ç", ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü", scedil: "ş", Scedil: "Ş", gbreve: "ğ", Gbreve: "Ğ", iacute: "í", euro: "€", copy: "©", reg: "®", trade: "™", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
};

export function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return NAMED[e] ?? m;
  });
}

/** Bytes -> text, honouring the encoding in the XML declaration (Turkish feeds are often windows-1254 / iso-8859-9). */
export function decodeXmlBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return new TextDecoder(bytes[0] === 0xff ? "utf-16le" : "utf-16be").decode(bytes);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const enc = /<\?xml[^>]*encoding\s*=\s*["']([\w.:-]+)["']/i.exec(head)?.[1]?.toLowerCase();
  if (enc && enc !== "utf-8" && enc !== "utf8") {
    try { return new TextDecoder(enc).decode(bytes); } catch { /* unsupported label: fall back to utf-8 */ }
  }
  return new TextDecoder("utf-8").decode(bytes);
}

const lineOf = (s: string, i: number) => s.slice(0, i).split("\n").length;
const NAME_END = /[\s/>]/;

/** Parses an XML document into a tree. Returns the root element. Throws XmlError (with a line number) on broken XML. */
export function parseXml(input: string): XmlNode {
  const s = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const doc: XmlNode = { name: "#document", attrs: {}, children: [], text: "", parent: null };
  let cur = doc; let depth = 0; let nodes = 0; let i = 0;
  const n = s.length;
  const fail = (msg: string, at = i): never => { throw new XmlError(`${msg} (line ${lineOf(s, at)})`); };
  const addText = (t: string) => { if (cur !== doc) cur.text += t; };
  while (i < n) {
    const lt = s.indexOf("<", i);
    if (lt < 0) { addText(decodeEntities(s.slice(i))); break; }
    if (lt > i) addText(decodeEntities(s.slice(i, lt)));
    i = lt;
    if (s.startsWith("<!--", i)) { const e = s.indexOf("-->", i + 4); if (e < 0) fail("Unclosed comment"); i = e + 3; continue; }
    if (s.startsWith("<![CDATA[", i)) { const e = s.indexOf("]]>", i + 9); if (e < 0) fail("Unclosed CDATA"); addText(s.slice(i + 9, e)); i = e + 3; continue; }
    if (s.startsWith("<?", i)) { const e = s.indexOf("?>", i + 2); if (e < 0) fail("Unclosed processing instruction"); i = e + 2; continue; }
    if (s.startsWith("<!", i)) {
      // DOCTYPE (possibly with an internal [subset]) or another declaration: skipped, never interpreted
      let j = i + 2; let bracket = 0;
      for (; j < n; j++) { const ch = s[j]; if (ch === "[") bracket++; else if (ch === "]") bracket--; else if (ch === ">" && bracket <= 0) break; }
      if (j >= n) fail("Unclosed declaration");
      i = j + 1; continue;
    }
    if (s[i + 1] === "/") {
      const e = s.indexOf(">", i + 2); if (e < 0) fail("Unclosed end tag");
      const name = s.slice(i + 2, e).trim();
      if (cur === doc || name !== cur.name) fail(`Unexpected </${name}>${cur !== doc ? `, expected </${cur.name}>` : ""}`);
      cur = cur.parent!; depth--; i = e + 1; continue;
    }
    // start tag
    let j = i + 1;
    while (j < n && !NAME_END.test(s[j]!)) j++;
    const name = s.slice(i + 1, j);
    if (!name) fail("Empty tag name");
    const attrs: Record<string, string> = {};
    for (;;) {
      while (j < n && /\s/.test(s[j]!)) j++;
      if (j >= n) fail(`Unclosed tag <${name}>`, i);
      if (s[j] === ">" || (s[j] === "/" && s[j + 1] === ">")) break;
      let k = j; while (k < n && !/[\s=/>]/.test(s[k]!)) k++;
      const an = s.slice(j, k); j = k;
      while (j < n && /\s/.test(s[j]!)) j++;
      if (s[j] !== "=") { if (!an) fail(`Bad attribute in <${name}>`, j); attrs[an] = ""; continue; }
      j++; while (j < n && /\s/.test(s[j]!)) j++;
      const q = s[j];
      if (q === '"' || q === "'") { const e = s.indexOf(q, j + 1); if (e < 0) fail(`Unclosed attribute value in <${name}>`, j); attrs[an] = decodeEntities(s.slice(j + 1, e)); j = e + 1; }
      else { let e = j; while (e < n && !/[\s>]/.test(s[e]!) && !(s[e] === "/" && s[e + 1] === ">")) e++; attrs[an] = decodeEntities(s.slice(j, e)); j = e; }
    }
    const selfClose = s[j] === "/";
    const node: XmlNode = { name, attrs, children: [], text: "", parent: cur };
    if (++nodes > MAX_NODES) fail("Too many elements");
    cur.children.push(node);
    if (!selfClose) { cur = node; if (++depth > MAX_DEPTH) fail("Nesting too deep"); }
    i = j + (selfClose ? 2 : 1);
  }
  if (cur !== doc) fail(`Unclosed <${cur.name}>`, n);
  const root = doc.children[0];
  if (!root) throw new XmlError("No XML element found");
  root.parent = null;
  return root;
}

/** Text of an element: its own text, or (when it only has child elements) the text of all its descendants. */
export function textOf(node: XmlNode): string {
  const own = node.text.trim();
  if (own || !node.children.length) return own;
  return node.children.map(textOf).filter(Boolean).join(" ");
}

function descendants(node: XmlNode, name: string, out: XmlNode[]) {
  for (const c of node.children) { if (name === "*" || c.name === name) out.push(c); descendants(c, name, out); }
}

/** Elements reached by a path of element names from `ctx` (".", "..", "*", "//name" supported; no attributes). */
export function selectNodes(ctx: XmlNode, path: string): XmlNode[] {
  let p = path.trim();
  let set: XmlNode[] = [ctx];
  if (p.startsWith("//")) { const [first, ...rest] = p.slice(2).split("/"); const out: XmlNode[] = []; descendants(ctx, first!, out); set = out; p = rest.join("/"); }
  for (const seg of p.split("/").map((x) => x.trim()).filter(Boolean)) {
    if (seg === ".") continue;
    if (seg === "..") { set = set.map((x) => x.parent).filter((x): x is XmlNode => !!x); continue; }
    set = set.flatMap((x) => x.children.filter((c) => seg === "*" || c.name === seg));
    if (!set.length) break;
  }
  return set;
}

/** All values at a path: element text or, for ".../@attr", the attribute. "A|B" joins the alternatives. */
export function selectValues(ctx: XmlNode, path: string): string[] {
  const out: string[] = [];
  for (const alt of path.split("|").map((x) => x.trim()).filter(Boolean)) {
    const at = alt.lastIndexOf("@");
    if (at >= 0 && (at === 0 || alt[at - 1] === "/")) {
      const attr = alt.slice(at + 1); const base = at === 0 ? "." : alt.slice(0, at - 1);
      for (const nd of selectNodes(ctx, base)) { const v = nd.attrs[attr]; if (v != null && v.trim() !== "") out.push(v.trim()); }
    } else for (const nd of selectNodes(ctx, alt)) { const v = textOf(nd); if (v !== "") out.push(v); }
  }
  return out;
}

/** First non-empty value at a path (or ""). */
export const selectValue = (ctx: XmlNode, path: string): string => selectValues(ctx, path)[0] ?? "";

/**
 * Repeating product elements for an item path, from the root. The root's own name may be written or left out
 * ("Urunler/Urun" and "Urun" both work on <Urunler><Urun/>…</Urunler>).
 */
export function selectItems(root: XmlNode, itemPath: string): XmlNode[] {
  const p = itemPath.trim().replace(/^\/(?!\/)/, "");
  if (p.startsWith("//")) return selectNodes(root, p);
  const segs = p.split("/").filter(Boolean);
  if (segs[0] === root.name) return segs.length === 1 ? [root] : selectNodes(root, segs.slice(1).join("/"));
  return selectNodes(root, segs.join("/"));
}

export interface XmlPathStat { path: string; count: number; sample: string }

/** Element/attribute paths below `nodes` (relative), with how often they occur and a sample value. Used to suggest mappings. */
export function pathStats(nodes: XmlNode[], opts: { prefix?: string; maxPaths?: number } = {}): XmlPathStat[] {
  const stats = new Map<string, XmlPathStat>();
  const max = opts.maxPaths ?? 400;
  const add = (path: string, sample: string) => {
    let st = stats.get(path);
    if (!st) { if (stats.size >= max) return; st = { path, count: 0, sample: "" }; stats.set(path, st); }
    st.count++; if (!st.sample && sample) st.sample = sample.slice(0, 120);
  };
  const walk = (nd: XmlNode, path: string) => {
    for (const [a, v] of Object.entries(nd.attrs)) add(path ? `${path}/@${a}` : `@${a}`, v);
    for (const c of nd.children) { const cp = path ? `${path}/${c.name}` : c.name; add(cp, c.children.length ? "" : textOf(c)); walk(c, cp); }
  };
  for (const nd of nodes) walk(nd, opts.prefix ?? "");
  return [...stats.values()];
}
