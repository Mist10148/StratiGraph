import { createLowlight } from "lowlight";
import rust from "highlight.js/lib/languages/rust";
import python from "highlight.js/lib/languages/python";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";

const highlighter = createLowlight({ rust, python, javascript, typescript });
const languages: Record<string, string> = {
  rs: "rust",
  py: "python",
  pyi: "python",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
};

type Token = { from: number; to: number; className: string };

export function highlightLines(text: string, path: string) {
  const language = languages[path.split(".").pop()?.toLowerCase() ?? ""];
  const lines = new Map<number, Token[]>();
  if (!language || text.length > 512 * 1024) return lines;
  let offset = 0;
  let line = 0;
  type Node = ReturnType<typeof highlighter.highlight>["children"][number];
  function visit(node: Node, className = "") {
    if (node.type === "element") {
      const classes = node.properties.className;
      for (const child of node.children) {
        if (child.type === "text" || child.type === "element")
          visit(child, Array.isArray(classes) ? classes.join(" ") : className);
      }
    } else if (node.type === "text") {
      const pieces = node.value.split("\n");
      for (const [index, piece] of pieces.entries()) {
        if (index) {
          line++;
          offset++;
        }
        if (className && piece.length) {
          const tokens = lines.get(line) ?? [];
          tokens.push({ from: offset, to: offset + piece.length, className });
          lines.set(line, tokens);
        }
        offset += piece.length;
      }
    }
  }
  try {
    for (const node of highlighter.highlight(language, text).children)
      visit(node);
    if (offset !== text.length) lines.clear();
  } catch {
    lines.clear();
  }
  return lines;
}
