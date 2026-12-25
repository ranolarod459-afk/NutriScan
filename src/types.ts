export type NutrientKey =
  | "energyKcal"
  | "protein"
  | "fat"
  | "carbohydrates"
  | "fiber"
  | "sugars"
  | "sodium"
  | "saturatedFat"
  | "transFat"
  | "monounsaturatedFat"
  | "polyunsaturatedFat";

export type AminoAcidKey =
  | "histidine"
  | "isoleucine"
  | "leucine"
  | "lysine"
  | "sulfurAminoAcids"
  | "aromaticAminoAcids"
  | "threonine"
  | "tryptophan"
  | "valine";

export type Nutrients = Record<NutrientKey, number | null>;
export type AminoAcids = Record<AminoAcidKey, number | null>;
export type ServingUnit = "g" | "ml";
export type InputMode = "product" | "pure";

export interface NutritionInput {
  productName: string;
  barcode: string;
  servingSize: number;
  servingUnit: ServingUnit;
  nutrients: Nutrients;
  aminoAcids: AminoAcids;
}

export interface ScopeResult {
  id: string;
  title: string;
  summary: string;
  values: { label: string; value: string }[];
  breakdown: string[];
  status?: string;
  statusTone?: "good" | "caution";
}

export interface OpenFoodFactsProduct {
  code?: string;
  product_name?: string;
  brands?: string;
  nutriments?: Record<string, number | string | undefined>;
  serving_size?: string;
}
