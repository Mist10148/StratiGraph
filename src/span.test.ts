import { test, expect } from "vitest";
import { splitSource } from "./span";
test("highlights UTF-8 bytes without dropping CRLF or a BOM", () => {
  for (const prefix of ["// π\n", "// π\r\n", "\ufeff/* 🦀 */ "]) {
    const start = new TextEncoder().encode(prefix).length;
    expect(
      splitSource(prefix + "fn parse() {}\n", { start, end: start + 13 }),
    ).toEqual([prefix, "fn parse() {}", "\n"]);
  }
  expect(() => splitSource("π", { start: 1, end: 2 })).toThrow();
});
