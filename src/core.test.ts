import { describe, expect, test } from "vitest";
import { explain, languageClass, measured, percent } from "./core";

describe("error messages", () => {
  test.each([
    ["The system cannot find the file specified. (os error 2)", /not be found/],
    ["Source unavailable or changed. Rescan this project.", /changed after/],
    ["Stale source. Rescan to update the index.", /changed after/],
    ["Target file is absent from the selected snapshot", /not in the chosen/],
    ["Snapshot expired. Refresh results.", /no longer available/],
    ["database or disk is full", /disk is full/],
    ["File expired", /no longer available/],
    ["Choose a new export filename. Existing files are kept.", /not saved/],
    [
      "Set STRATIGRAPH_GEMINI_API_KEY before launching StratiGraph to enable Gemini",
      /not set up/,
    ],
    ["Gemini rejected the API key or model access", /API key/],
    ["GitHub returned HTTP 404", /did not allow/],
  ])("%s", (error, title) => expect(explain(error).title).toMatch(title));
  test("an unknown error does not guess a cause", () =>
    expect(explain("Unexpected thing").title).toBe("That did not work"));
});
test("a missing value is never shown as zero", () => {
  expect(measured(null)).toBe("Unavailable");
  expect(measured(undefined)).toBe("Unavailable");
  expect(measured(0)).toBe("0");
});
test("a language keeps its color whatever the order", () => {
  expect(languageClass("Rust")).toBe("lang-rust");
  expect(languageClass("COBOL")).toBe("lang-other");
});

test("a small share never rounds down to nothing", () => {
  expect(percent(1, 1000)).toBe("under 1%");
  expect(percent(0, 1000)).toBe("0%");
  expect(percent(48, 68)).toBe("71%");
});
