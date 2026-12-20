import { expect, test } from "vitest";
import { highlightLines } from "./syntax";

test("keeps token offsets across CRLF, Unicode, and multiline comments", () => {
  const text = "/* 🦀\r\ncomment */\r\nfn greet() {}";
  const lines = highlightLines(text, "lib.rs");
  expect(lines.get(0)?.[0].className).toBe("hljs-comment");
  const [comment] = lines.get(1)!;
  expect(text.slice(comment.from, comment.to)).toBe("comment */");
  const [keyword] = lines.get(2)!;
  expect(text.slice(keyword.from, keyword.to)).toBe("fn");
  expect(highlightLines(text, "notes.txt").size).toBe(0);
});
