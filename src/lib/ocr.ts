import { emptyNutrients } from "./computations";
import type { NutrientKey, Nutrients } from "../types";

let ocrPromise: ReturnType<typeof createOcr> | undefined;

async function createOcr() {
  const { PaddleOCR } = await import("@paddleocr/paddleocr-js");
  return PaddleOCR.create({
    textDetectionModelName: "PP-OCRv5_mobile_det",
    textRecognitionModelName: "PP-OCRv5_mobile_rec",
    ortOptions: { backend: "auto", wasmPaths: "/assets/" },
    worker: true,
  });
}

export interface OcrExtraction {
  text: string;
  nutrients: Nutrients;
  servingSize: number | null;
  servingUnit: "g" | "ml" | null;
}

export function parseNutritionText(text: string): OcrExtraction {
  const nutrients = emptyNutrients();
  const normalizedText = text.replace(/\s+/g, " ");
  const valueAfter = (index: number, labelLength: number): { value: number; unit?: string } | null => {
    const match = /^\s*[:\-]?\s*([\d.,]+)\s*(mg|g)?\b/i.exec(normalizedText.slice(index + labelLength));
    if (!match) return null;
    const value = Number(match[1].replace(",", "."));
    return Number.isFinite(value) ? { value, unit: match[2]?.toLowerCase() } : null;
  };
  const setNutrient = (key: NutrientKey, match: RegExpMatchArray, unit: "g" | "mg") => {
    if (match.index === undefined) return;
    const amount = valueAfter(match.index, match[0].length);
    if (!amount) return;
    nutrients[key] = unit === "mg" && amount.unit === "g" ? amount.value * 1000 : amount.value;
  };

  const simplePatterns: { key: NutrientKey; label: RegExp; unit: "g" | "mg" }[] = [
    { key: "protein", label: /\bprotein\b/i, unit: "g" },
    { key: "fiber", label: /\b(?:dietary\s+)?fiber\b/i, unit: "g" },
    { key: "sodium", label: /\bsodium\b/i, unit: "mg" },
  ];
  for (const { key, label, unit } of simplePatterns) {
    const match = label.exec(normalizedText);
    if (match) setNutrient(key, match, unit);
  }

  for (const match of normalizedText.matchAll(/\b(?:(total|saturated|trans|mono(?:unsaturated)?|poly(?:unsaturated)?)\s+)?fat\b/gi)) {
    if (match.index === undefined) continue;
    const qualifier = match[1]?.toLowerCase();
    const key: NutrientKey = qualifier === "saturated" ? "saturatedFat"
      : qualifier === "trans" ? "transFat"
        : qualifier?.startsWith("mono") ? "monounsaturatedFat"
          : qualifier?.startsWith("poly") ? "polyunsaturatedFat" : "fat";
    setNutrient(key, match, "g");
  }

  for (const match of normalizedText.matchAll(/\b(?:(total|net)\s+)?(?:carbohydrates?|carbs?)\b/gi)) {
    if (match[1]?.toLowerCase() !== "net") setNutrient("carbohydrates", match, "g");
  }
  for (const match of normalizedText.matchAll(/\b(?:(total|added)\s+)?sugars?\b/gi)) {
    if (match[1]?.toLowerCase() !== "added") setNutrient("sugars", match, "g");
  }
  const explicitKcal = /([\d.,]+)\s*kcal\b/i.exec(text);
  const calories = /\bcalories?\s*[:\-]?\s*([\d.,]+)/i.exec(text);
  const kilojoules = /([\d.,]+)\s*kJ\b/i.exec(text);
  const energy = /\benergy\s*[:\-]?\s*([\d.,]+)/i.exec(text);
  const energyValue = explicitKcal?.[1] ?? calories?.[1]
    ?? (kilojoules ? String(Number(kilojoules[1].replace(",", ".")) / 4.184) : energy?.[1]);
  if (energyValue) nutrients.energyKcal = Number(energyValue.replace(",", "."));

  const servingMatch = /\bserving\s+size\s*[:\-]?\s*([\d.,]+)\s*(g|ml)\b/i.exec(normalizedText);
  const servingSize = servingMatch ? Number(servingMatch[1].replace(",", ".")) : null;
  return {
    text,
    nutrients,
    servingSize: servingSize && servingSize > 0 ? servingSize : null,
    servingUnit: servingMatch ? servingMatch[2].toLowerCase() as "g" | "ml" : null,
  };
}

export async function extractNutrition(image: Blob): Promise<OcrExtraction> {
  const initializing = ocrPromise ?? (ocrPromise = createOcr());
  let ocr;
  try {
    ocr = await initializing;
  } catch (error) {
    if (ocrPromise === initializing) ocrPromise = undefined;
    throw error;
  }
  const results = await ocr.predict(image);
  const lines = results[0]?.items.map((item) => item.text) ?? [];
  const text = lines.join("\n");
  return parseNutritionText(text);
}

export async function disposeOcr(): Promise<void> {
  if (!ocrPromise) return;
  const ocr = await ocrPromise;
  ocr.dispose();
  ocrPromise = undefined;
}
