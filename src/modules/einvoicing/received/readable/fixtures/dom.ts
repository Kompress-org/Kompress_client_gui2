type Node = {
  localName: string; namespaceURI: string | null; children: Node[]; textContent: string; getAttribute: (name: string) => string | null;
};
type Open = { tag: string; node: Node; namespaces: Record<string, string> };

const token = /<\?[^]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|([^<]+)/gy;
const entities: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&" };
const plain = (text: string) => text.replace(/&\w+;/g, entity => entities[entity] ?? entity);

/** As much of a browser's XML reader as these tests need. As in a webview, broken XML leaves what was read so far and a `parsererror`. */
export class TestDomParser {
  parseFromString(xml: string) {
    const document = { documentElement: null as Node | null, querySelector: (name: string) => broken && name === "parsererror" ? {} : null };
    const open: Open[] = [];
    let broken = false;
    token.lastIndex = 0;
    while (token.lastIndex < xml.length && !broken) {
      const found = token.exec(xml);
      if (!found) { broken = true; break; }
      const [, closing, tag, attributes, empty, text] = found;
      const parent = open.at(-1);
      if (text !== undefined) {
        if (parent) for (const { node } of open) node.textContent += plain(text);
        else broken = !!text.trim();
      } else if (closing) broken = open.pop()?.tag !== tag;
      else if (tag) {
        const values = Object.fromEntries([...attributes.matchAll(/([\w:.-]+)="([^"]*)"/g)].map(([, name, value]) => [name, plain(value)]));
        const namespaces = { ...parent?.namespaces };
        for (const [name, value] of Object.entries(values)) if (/^xmlns(:|$)/.test(name)) namespaces[name.slice(6)] = value;
        const [localName, prefix = ""] = tag.split(":").reverse();
        const node: Node = { localName, namespaceURI: namespaces[prefix] ?? null, children: [], textContent: "", getAttribute: name => values[name] ?? null };
        if (parent) parent.node.children.push(node);
        else if (document.documentElement) broken = true;
        document.documentElement ??= node;
        if (!empty) open.push({ tag, node, namespaces });
      }
    }
    broken ||= open.length > 0 || !document.documentElement;
    return document;
  }
}
