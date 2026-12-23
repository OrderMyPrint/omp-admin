import type { PricingDocument } from "./catalogue";

type Tiers = PricingDocument["tiers"];

/** Splits one line on its separator, keeping quoted cells such as "1,000" together. */
function cellsOf(line: string) {
  const separator = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
  const cells = [""];
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === separator && !quoted) cells.push("");
    else cells[cells.length - 1] += char;
  }
  return cells.map((c) => c.trim());
}

/** Reads "quantity, unit price" rows from a spreadsheet. Says what is wrong instead of guessing. */
export function parseTiers(text: string): { tiers: Tiers; problems: string[] } {
  const problems: string[] = [];
  const tiers: Tiers = [];
  let first = true;
  text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .forEach((line, index) => {
      if (!line.trim()) return;
      const cells = cellsOf(line);
      const heading = first && !/\d/.test(cells[0]);
      first = false;
      if (heading) return;
      const at = `Line ${index + 1}`;
      if (cells.filter(Boolean).length !== 2) {
        problems.push(`${at}: needs exactly two columns, quantity and unit price.`);
        return;
      }
      const quantity = cells[0].replace(/,/g, "");
      const price = cells[1].replace(/[₹,\s]/g, "");
      if (!/^\d+$/.test(quantity) || Number(quantity) < 1)
        problems.push(`${at}: “${cells[0]}” isn’t a whole quantity.`);
      else if (!/^\d+(\.\d{1,4})?$/.test(price)) problems.push(`${at}: “${cells[1]}” isn’t a price.`);
      else tiers.push({ minQty: Number(quantity), unitPrice: price });
    });
  tiers.sort((a, b) => a.minQty - b.minQty);
  tiers.forEach((t, i) => {
    if (i && t.minQty === tiers[i - 1].minQty) problems.push(`Quantity ${t.minQty} appears twice.`);
  });
  if (!tiers.length && !problems.length) problems.push("No rows found. Use two columns: quantity, unit price.");
  return { tiers, problems };
}
