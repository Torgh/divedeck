/** Letters that keep their stroke when the accents are taken off. */
const STROKED: Record<string, string> = { ł: "l", ø: "o", đ: "d", ß: "ss", æ: "ae" };

/** Lower case without accents, for searching: "Zakrzówek" is found by "zakrzowek", "Łódź" by "lodz". */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[łøđßæ]/g, (c) => STROKED[c]);
}
