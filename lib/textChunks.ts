/** A text in pieces of at most `size` UTF-16 units, never cutting a character in two; an empty text is one empty piece. */
export function* textChunks(text: string, size = 1_000_000): Generator<string> {
  let from = 0;
  do {
    let to = Math.min(text.length, from + size);
    const last = text.charCodeAt(to - 1);
    if (to < text.length && last >= 0xd800 && last <= 0xdbff) to--;
    yield text.slice(from, to);
    from = to;
  } while (from < text.length);
}
