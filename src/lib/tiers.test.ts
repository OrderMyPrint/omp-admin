import { describe, expect, it } from "vitest";
import { parseTiers } from "./tiers";

describe("parseTiers", () => {
  it("reads a CSV with a heading, quoted thousands and rupee signs, sorted by quantity", () => {
    const text = '\uFEFFQuantity,Unit price\r\n"1,000",₹2.50\r\n100,4\r\n';
    expect(parseTiers(text)).toEqual({
      tiers: [
        { minQty: 100, unitPrice: "4" },
        { minQty: 1000, unitPrice: "2.50" },
      ],
      problems: [],
    });
  });
  it("reads cells pasted from a spreadsheet", () => {
    expect(parseTiers("50\t10\n100\t9.5").tiers).toHaveLength(2);
  });
  it("refuses unquoted thousands instead of reading them as a price", () => {
    expect(parseTiers("1,000,2.50").problems).toHaveLength(1);
  });
  it("reports bad values, repeated quantities and empty files", () => {
    expect(parseTiers("ten apples 5,x").problems).toHaveLength(1);
    expect(parseTiers("100,free").problems[0]).toContain("isn’t a price");
    expect(parseTiers("100,5\n100,4").problems).toEqual(["Quantity 100 appears twice."]);
    expect(parseTiers("Quantity,Price").problems).toHaveLength(1);
  });
});
