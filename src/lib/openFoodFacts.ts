import type { NutrientKey, Nutrients, OpenFoodFactsProduct } from "../types";
import { reserveVerificationAttempt, VerificationLimitReachedError } from "./verificationLimit";

const fields = [
  "code", "product_name", "brands", "serving_size",
  "nutriments",
].join(",");

export async function searchOpenFoodFacts(name: string, barcode = ""): Promise<OpenFoodFactsProduct[]> {
  if (!navigator.onLine) throw new Error("Verification needs an internet connection.");
  const normalizedBarcode = barcode.trim();
  const normalizedName = name.trim();
  if (!normalizedBarcode && !normalizedName) throw new Error("Enter a product name or barcode to search Open Food Facts.");
  const reservation = reserveVerificationAttempt();
  if (!reservation.allowed) throw new VerificationLimitReachedError(reservation.status.retryAfterMs);
  const url = normalizedBarcode
    ? `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(normalizedBarcode)}.json?fields=${fields}`
    : `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(normalizedName)}&search_simple=1&action=process&json=1&page_size=5&fields=${fields}`;
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Open Food Facts request failed (${response.status}).`);
  const data = await response.json() as {
    status?: number;
    product?: OpenFoodFactsProduct;
    products?: OpenFoodFactsProduct[];
  };
  const products = barcode.trim()
    ? (data.status === 1 && data.product ? [data.product] : [])
    : data.products ?? [];
  return products.filter((product) => product.nutriments && product.product_name);
}

const numberFrom = (source: Record<string, number | string | undefined>, key: string): number | null => {
  const value = source[key];
  if (value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export function nutrientsFromOpenFoodFacts(product: OpenFoodFactsProduct): Partial<Record<NutrientKey, number | null>> {
  const source = product.nutriments ?? {};
  const energy = numberFrom(source, "energy-kcal_100g")
    ?? numberFrom(source, "energy-kcal")
    ?? ((numberFrom(source, "energy-kj_100g") ?? numberFrom(source, "energy-kj")) !== null
      ? (numberFrom(source, "energy-kj_100g") ?? numberFrom(source, "energy-kj") ?? 0) / 4.184
      : null);
  const sodiumMg = numberFrom(source, "sodium_100g");
  return {
    energyKcal: energy,
    protein: numberFrom(source, "proteins_100g"),
    fat: numberFrom(source, "fat_100g"),
    carbohydrates: numberFrom(source, "carbohydrates_100g"),
    fiber: numberFrom(source, "fiber_100g"),
    sugars: numberFrom(source, "sugars_100g"),
    sodium: sodiumMg === null ? null : sodiumMg * 1000,
  };
}

export function compareNutrients(
  entered: Nutrients,
  database: Partial<Record<NutrientKey, number | null>>,
  servingSize: number,
): { label: string; entered: number; database: number; difference: number; unit: string }[] {
  const rows: { key: NutrientKey; label: string; unit: string }[] = [
    { key: "energyKcal", label: "Energy", unit: "kcal" },
    { key: "protein", label: "Protein", unit: "g" },
    { key: "fat", label: "Total fat", unit: "g" },
    { key: "carbohydrates", label: "Carbohydrate", unit: "g" },
    { key: "fiber", label: "Fiber", unit: "g" },
    { key: "sugars", label: "Sugars", unit: "g" },
    { key: "sodium", label: "Sodium", unit: "mg" },
  ];
  const factor = 100 / servingSize;
  return rows.flatMap(({ key, label, unit }) => {
    const current = entered[key];
    const reference = database[key];
    if (current === null || reference === null || reference === undefined) return [];
    const enteredPer100 = current * factor;
    return [{
      label,
      entered: enteredPer100,
      database: reference,
      difference: enteredPer100 - reference,
      unit,
    }];
  });
}
