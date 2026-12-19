export function splitSource(
  text: string,
  span?: { start: number; end: number },
) {
  if (!span) return [text, "", ""];
  const bytes = new TextEncoder().encode(text);
  const { start, end } = span;
  if (start < 0 || end < start || end > bytes.length)
    throw Error("Invalid source range");
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  return [
    bytes.subarray(0, start),
    bytes.subarray(start, end),
    bytes.subarray(end),
  ].map((part) => decoder.decode(part));
}
