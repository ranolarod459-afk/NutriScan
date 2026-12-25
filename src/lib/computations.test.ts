import { describe, expect, it } from "vitest";
import {
  computeEnergyVerification, computeNrv, computePerServingConversion,
  computeAminoAcidScore, computeFattyAcids, computeNetCarbsAndSalt,
  calculateScopes, emptyAminoAcids, emptyNutrients,
} from "./computations";
import { parseNutritionText } from "./ocr";
import { compareNutrients, nutrientsFromOpenFoodFacts } from "./openFoodFacts";
import type { NutritionInput } from "../types";

function sample(): NutritionInput {
  return {
    productName: "Test",
    barcode: "",
    servingSize: 50,
    servingUnit: "g",
    nutrients: {
      ...emptyNutrients(),
      energyKcal: 100,
      protein: 5,
      fat: 2,
      carbohydrates: 15,
      fiber: 3,
      sugars: 4,
      sodium: 200,
      saturatedFat: 1,
      polyunsaturatedFat: 0.5,
      monounsaturatedFat: 0.5,
    },
    aminoAcids: emptyAminoAcids(),
  };
}

describe("nutrition computation scopes", () => {
  it("uses the 4/4/9 factors and identifies a label discrepancy", () => {
    const result = computeEnergyVerification(sample());
    expect(result.values[0]?.value).toBe("98.0 kcal");
    expect(result.status).toContain("Within 10%");
    expect(result.breakdown.join(" ")).toContain("5.0 g × 4 kcal/g");
  });

  it("normalizes values from serving size to 100g without mutating inputs", () => {
    const input = sample();
    const result = computePerServingConversion(input);
    expect(result.values.find(({ label }) => label === "Protein (g)")?.value).toBe("10.00");
    expect(input.nutrients.protein).toBe(5);
  });

  it("computes daily values on a per-100 basis", () => {
    const result = computeNrv(sample());
    expect(result.values.find(({ label }) => label === "Protein")?.value).toBe("20.0%");
  });

  it("does not infer a fatty-acid score when the required values are absent", () => {
    const input = sample();
    input.nutrients.saturatedFat = null;
    const result = computeFattyAcids(input);
    expect(result.values.some(({ label }) => label === "Unsaturated : saturated")).toBe(false);
    expect(result.breakdown.join(" ")).toContain("require saturated");
  });

  it("uses the lowest entered amino-acid ratio as the limiting score", () => {
    const aminoAcids = emptyAminoAcids();
    aminoAcids.leucine = 30.5;
    aminoAcids.lysine = 48;
    const result = computeAminoAcidScore(aminoAcids);
    expect(result.summary).toContain("Leucine (50.0%)");
  });

  it("returns only selected scopes", () => {
    expect(calculateScopes(sample(), ["energy"]).map(({ id }) => id)).toEqual(["energy"]);
  });

  it("does not substitute missing macros as zero in energy ratios", () => {
    const input = sample();
    input.nutrients.fat = null;
    const result = computeEnergyVerification(input);
    expect(result.values.some(({ label }) => label === "Calculated energy")).toBe(false);
    expect(result.breakdown.join(" ")).toContain("Enter protein, carbohydrate, and fat");
  });

  it("parses nutrition label lines without mistaking saturated fat or added sugars for totals", () => {
    const result = parseNutritionText([
      "Serving Size 240 ml",
      "Energy 837 kJ / 200 kcal",
      "Total Fat 5 g",
      "Saturated Fat 1 g",
      "Total Sugars 7 g",
      "Includes 3 g Added Sugars",
      "Sodium 0.12 g",
    ].join("\n"));
    expect(result.servingSize).toBe(240);
    expect(result.servingUnit).toBe("ml");
    expect(result.nutrients.energyKcal).toBe(200);
    expect(result.nutrients.fat).toBe(5);
    expect(result.nutrients.saturatedFat).toBe(1);
    expect(result.nutrients.sugars).toBe(7);
    expect(result.nutrients.sodium).toBe(120);
  });

  it("parses OCR text when labels and amounts are split across detected lines", () => {
    const result = parseNutritionText([
      "Facts", "Nutrition", "(240ml)", "cup", "Serving", "Size", "120",
      "Per", "Serving", "Amount", "Calories", "Value", "%", "Daily", "1°",
      "Total", "Fat", "5g", "0", "Sodium", "115mg", "16g", "Total Carbohydrate",
      "Dietary Fiber", "2g", "Total Sugars", "7g", "Protein", "3g",
    ].join("\n"));
    expect(result.nutrients.fat).toBe(5);
    expect(result.nutrients.sodium).toBe(115);
    expect(result.nutrients.fiber).toBe(2);
    expect(result.nutrients.sugars).toBe(7);
    expect(result.nutrients.protein).toBe(3);
    expect(result.nutrients.carbohydrates).toBeNull();
  });

  it("converts sodium to salt using the requested 2.54 factor", () => {
    const result = computeNetCarbsAndSalt(sample());
    expect(result.values.find(({ label }) => label === "Estimated net carbohydrate")?.value).toBe("12.0 g");
    expect(result.values.find(({ label }) => label === "Salt equivalent")?.value).toBe("0.51 g");
  });

  it("normalizes Open Food Facts reference values and omits unavailable comparisons", () => {
    const input = sample();
    const database = nutrientsFromOpenFoodFacts({
      product_name: "Test food",
      nutriments: { "energy-kj_100g": 418.4, proteins_100g: 8 },
    });
    const rows = compareNutrients(input.nutrients, database, input.servingSize);
    expect(rows.find(({ label }) => label === "Energy")?.database).toBeCloseTo(100);
    expect(rows.find(({ label }) => label === "Protein")?.difference).toBe(2);
    expect(rows.map(({ label }) => label)).toEqual(["Energy", "Protein"]);
  });
});
