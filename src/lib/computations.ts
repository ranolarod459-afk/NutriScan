import type {
  AminoAcids,
  AminoAcidKey,
  NutrientKey,
  NutritionInput,
  Nutrients,
  ScopeResult,
} from "../types";

const aminoReference: Record<AminoAcidKey, { label: string; reference: number }> = {
  histidine: { label: "Histidine", reference: 16 },
  isoleucine: { label: "Isoleucine", reference: 30 },
  leucine: { label: "Leucine", reference: 61 },
  lysine: { label: "Lysine", reference: 48 },
  sulfurAminoAcids: { label: "Methionine + cysteine", reference: 23 },
  aromaticAminoAcids: { label: "Phenylalanine + tyrosine", reference: 41 },
  threonine: { label: "Threonine", reference: 25 },
  tryptophan: { label: "Tryptophan", reference: 6.6 },
  valine: { label: "Valine", reference: 40 },
};

const nrvTargets: { key: NutrientKey; label: string; unit: string; dailyValue: number }[] = [
  { key: "energyKcal", label: "Energy", unit: "kcal", dailyValue: 2000 },
  { key: "protein", label: "Protein", unit: "g", dailyValue: 50 },
  { key: "fat", label: "Total fat", unit: "g", dailyValue: 78 },
  { key: "carbohydrates", label: "Carbohydrate", unit: "g", dailyValue: 275 },
  { key: "fiber", label: "Dietary fiber", unit: "g", dailyValue: 28 },
  { key: "sodium", label: "Sodium", unit: "mg", dailyValue: 2300 },
];

const number = (value: number | null | undefined): number => value ?? 0;
const fmt = (value: number, digits = 1): string =>
  Number.isFinite(value) ? value.toFixed(digits) : "0.0";
const available = (nutrients: Nutrients, keys: NutrientKey[]): NutrientKey[] =>
  keys.filter((key) => nutrients[key] !== null);

export function computeBasicMacros(input: NutritionInput): ScopeResult {
  const fields: { key: NutrientKey; label: string; unit: string }[] = [
    { key: "energyKcal", label: "Energy", unit: "kcal" },
    { key: "protein", label: "Protein", unit: "g" },
    { key: "fat", label: "Total fat", unit: "g" },
    { key: "carbohydrates", label: "Carbohydrate", unit: "g" },
    { key: "fiber", label: "Dietary fiber", unit: "g" },
    { key: "sugars", label: "Total sugars", unit: "g" },
    { key: "sodium", label: "Sodium", unit: "mg" },
  ];
  const values = fields
    .filter(({ key }) => input.nutrients[key] !== null)
    .map(({ key, label, unit }) => ({ label, value: `${fmt(number(input.nutrients[key]))} ${unit}` }));

  return {
    id: "macros",
    title: "Basic Macros Summary",
    summary: `Values per ${input.servingSize} ${input.servingUnit} serving`,
    values,
    breakdown: [
      `Values are transcribed as entered for one ${input.servingSize} ${input.servingUnit} serving.`,
      ...values.map(({ label, value }) => `${label} = ${value}.`),
    ],
  };
}

export function computeEnergyVerification(input: NutritionInput): ScopeResult {
  const complete = input.nutrients.protein !== null
    && input.nutrients.carbohydrates !== null
    && input.nutrients.fat !== null;
  const protein = number(input.nutrients.protein);
  const carbs = number(input.nutrients.carbohydrates);
  const fat = number(input.nutrients.fat);
  const calculated = protein * 4 + carbs * 4 + fat * 9;
  const declared = input.nutrients.energyKcal;
  const difference = declared === null || !complete ? null : calculated - declared;
  const percent = declared && difference !== null ? (difference / declared) * 100 : null;
  const consistent = percent !== null && Math.abs(percent) <= 10;
  return {
    id: "energy",
    title: "Energy Verification (4/4/9)",
    summary: declared === null ? "Atwater general factor estimate" : "Atwater factor estimate vs label",
    values: [
      ...(complete ? [{ label: "Calculated energy", value: `${fmt(calculated)} kcal` }] : []),
      ...(declared === null ? [] : [{ label: "Label energy", value: `${fmt(declared)} kcal` }]),
      ...(difference === null ? [] : [{ label: "Difference", value: `${difference > 0 ? "+" : ""}${fmt(difference)} kcal` }]),
    ],
    status: !complete
      ? "Add protein, carbohydrate and fat"
      : declared === null
        ? "Label energy not provided"
        : `${consistent ? "Within 10%" : "Review difference"} (${percent === null ? "not comparable" : `${fmt(percent)}%`})`,
    statusTone: complete && consistent ? "good" : "caution",
    breakdown: [
      "Atwater estimate = (protein × 4) + (available carbohydrate × 4) + (fat × 9).",
      ...(complete ? [
        `= (${fmt(protein)} g × 4 kcal/g) + (${fmt(carbs)} g × 4 kcal/g) + (${fmt(fat)} g × 9 kcal/g).`,
        `= ${fmt(protein * 4)} + ${fmt(carbs * 4)} + ${fmt(fat * 9)} = ${fmt(calculated)} kcal.`,
      ] : ["Enter protein, carbohydrate, and fat to calculate the Atwater estimate."]),
      ...(declared === null ? [] : [
        `Difference = ${fmt(calculated)} − ${fmt(declared)} = ${fmt(difference ?? 0)} kcal (${fmt(percent ?? 0)}% of label energy).`,
        "A difference can result from rounding, fiber, polyols, organic acids, or specific Atwater factors.",
      ]),
    ],
  };
}

export function computePerServingConversion(input: NutritionInput): ScopeResult {
  const factor = input.servingSize > 0 ? 100 / input.servingSize : 0;
  const keys = available(input.nutrients, [
    "energyKcal", "protein", "fat", "carbohydrates", "fiber", "sugars",
    "sodium", "saturatedFat", "transFat", "monounsaturatedFat", "polyunsaturatedFat",
  ]);
  const labels: Record<NutrientKey, string> = {
    energyKcal: "Energy (kcal)",
    protein: "Protein (g)",
    fat: "Total fat (g)",
    carbohydrates: "Carbohydrate (g)",
    fiber: "Fiber (g)",
    sugars: "Sugars (g)",
    sodium: "Sodium (mg)",
    saturatedFat: "Saturated fat (g)",
    transFat: "Trans fat (g)",
    monounsaturatedFat: "Monounsaturated fat (g)",
    polyunsaturatedFat: "Polyunsaturated fat (g)",
  };
  return {
    id: "conversion",
    title: "Per-Serving vs Per-100g/ml",
    summary: `Normalized to 100 ${input.servingUnit}`,
    values: keys.map((key) => ({
      label: labels[key],
      value: fmt(number(input.nutrients[key]) * factor, key === "sodium" ? 0 : 2),
    })),
    breakdown: [
      input.servingSize > 0
        ? `Conversion factor = 100 / ${input.servingSize} ${input.servingUnit} = ${fmt(factor, 4)}.`
        : "A positive serving size is required for normalization.",
      ...keys.map((key) =>
        `${labels[key]}: ${fmt(number(input.nutrients[key]))} × ${fmt(factor, 4)} = ${fmt(number(input.nutrients[key]) * factor, key === "sodium" ? 0 : 2)}.`,
      ),
      "For liquid volume, this is per 100 ml; for mass, this is per 100 g.",
    ],
  };
}

export function computeNrv(input: NutritionInput): ScopeResult {
  const factor = input.servingSize > 0 ? 100 / input.servingSize : 0;
  const values = nrvTargets
    .filter(({ key }) => input.nutrients[key] !== null)
    .map(({ key, label, unit, dailyValue }) => {
      const per100 = number(input.nutrients[key]) * factor;
      return {
        label,
        value: `${fmt((per100 / dailyValue) * 100)}%`,
        breakdown: `${label}: (${fmt(per100)} ${unit} per 100 ${input.servingUnit} ÷ ${dailyValue} ${unit} daily reference) × 100 = ${fmt((per100 / dailyValue) * 100)}%.`,
      };
    });
  return {
    id: "nrv",
    title: "NRV% / % Daily Value",
    summary: `Approximate adult daily values per 100 ${input.servingUnit}`,
    values: values.map(({ label, value }) => ({ label, value })),
    breakdown: [
      "Percent daily value = nutrient amount per 100 g/ml ÷ reference daily value × 100.",
      ...values.map(({ breakdown }) => breakdown),
      "Reference values: FDA adult daily values; these are general references, not individual recommendations.",
    ],
  };
}

export function computeMacroEnergyRatio(input: NutritionInput): ScopeResult {
  const complete = input.nutrients.protein !== null
    && input.nutrients.carbohydrates !== null
    && input.nutrients.fat !== null;
  const proteinKcal = number(input.nutrients.protein) * 4;
  const carbKcal = number(input.nutrients.carbohydrates) * 4;
  const fatKcal = number(input.nutrients.fat) * 9;
  const total = proteinKcal + carbKcal + fatKcal;
  const ratios = [
    { label: "Protein", kcal: proteinKcal },
    { label: "Fat", kcal: fatKcal },
    { label: "Carbohydrate", kcal: carbKcal },
  ];
  return {
    id: "macro-ratio",
    title: "Macro Energy Contribution Ratio",
    summary: complete ? `Share of ${fmt(total)} kcal from 4/4/9 factors` : "Enter protein, fat and carbohydrate to calculate",
    values: complete ? ratios.map(({ label, kcal }) => ({
      label,
      value: `${fmt(total ? (kcal / total) * 100 : 0)}%`,
    })) : [],
    breakdown: !complete
      ? ["All three macronutrient values are required; missing values are not treated as zero."]
      : [
      `Protein energy = ${fmt(number(input.nutrients.protein))} g × 4 = ${fmt(proteinKcal)} kcal.`,
      `Fat energy = ${fmt(number(input.nutrients.fat))} g × 9 = ${fmt(fatKcal)} kcal.`,
      `Carbohydrate energy = ${fmt(number(input.nutrients.carbohydrates))} g × 4 = ${fmt(carbKcal)} kcal.`,
      `Total macro energy = ${fmt(proteinKcal)} + ${fmt(fatKcal)} + ${fmt(carbKcal)} = ${fmt(total)} kcal.`,
      ...ratios.map(({ label, kcal }) =>
        `${label} contribution = ${fmt(kcal)} ÷ ${fmt(total)} × 100 = ${fmt(total ? (kcal / total) * 100 : 0)}%.`,
      ),
      ],
  };
}

export function computeFattyAcids(input: NutritionInput): ScopeResult {
  const fattyAcids: { key: NutrientKey; label: string }[] = [
    { key: "saturatedFat", label: "Saturated" },
    { key: "transFat", label: "Trans" },
    { key: "monounsaturatedFat", label: "Monounsaturated" },
    { key: "polyunsaturatedFat", label: "Polyunsaturated" },
  ];
  const known = fattyAcids.filter(({ key }) => input.nutrients[key] !== null);
  const unsaturated = number(input.nutrients.monounsaturatedFat) + number(input.nutrients.polyunsaturatedFat);
  const saturated = input.nutrients.saturatedFat;
  const poly = input.nutrients.polyunsaturatedFat;
  const mono = input.nutrients.monounsaturatedFat;
  const ps = saturated && poly !== null ? poly / saturated : null;
  return {
    id: "fatty-acids",
    title: "Fatty Acid Composition",
    summary: known.length ? "Entered fatty-acid profile per serving" : "Add fatty-acid values to calculate ratios",
    values: [
      ...known.map(({ key, label }) => ({ label, value: `${fmt(number(input.nutrients[key]))} g` })),
      ...(saturated === null ? [] : [{
        label: "Unsaturated : saturated",
        value: saturated ? `${fmt(unsaturated / saturated)} : 1` : "Not defined (0 g saturated)",
      }]),
      ...(ps === null ? [] : [{ label: "Polyunsaturated : saturated (P:S)", value: fmt(ps, 2) }]),
    ],
    breakdown: [
      ...known.map(({ key, label }) => `${label} fatty acids = ${fmt(number(input.nutrients[key]))} g per ${input.servingSize} ${input.servingUnit}.`),
      ...(saturated === null || mono === null || poly === null
        ? ["Unsaturated:saturated and P:S ratios require saturated, monounsaturated, and polyunsaturated values."]
        : [
          `Unsaturated = monounsaturated + polyunsaturated = ${fmt(number(mono))} + ${fmt(number(poly))} = ${fmt(unsaturated)} g.`,
          `Unsaturated:saturated = ${fmt(unsaturated)} ÷ ${fmt(number(saturated))} = ${fmt(saturated ? unsaturated / saturated : 0)}:1.`,
          `P:S = polyunsaturated ÷ saturated = ${fmt(number(poly))} ÷ ${fmt(number(saturated))} = ${fmt(ps ?? 0, 2)}.`,
        ]),
      "Ratios are not calculated from missing values as if they were zero.",
    ],
  };
}

export function computeAminoAcidScore(aminoAcids: AminoAcids): ScopeResult {
  const provided = (Object.keys(aminoReference) as AminoAcidKey[])
    .filter((key) => aminoAcids[key] !== null)
    .map((key) => ({
      ...aminoReference[key],
      amount: number(aminoAcids[key]),
      score: (number(aminoAcids[key]) / aminoReference[key].reference) * 100,
    }));
  const limiting = provided.reduce<(typeof provided)[number] | null>(
    (current, item) => current === null || item.score < current.score ? item : current,
    null,
  );
  return {
    id: "amino-score",
    title: "Amino Acid Score",
    summary: limiting
      ? `Limiting entered amino acid: ${limiting.label} (${fmt(limiting.score)}%)`
      : "Enter amino-acid data to estimate protein quality",
    values: provided.map(({ label, amount, score }) => ({
      label,
      value: `${fmt(score)}% (${fmt(amount)} mg/g protein)`,
    })),
    breakdown: [
      "Amino acid score = measured amino acid (mg/g protein) ÷ FAO reference pattern (mg/g) × 100.",
      ...provided.map(({ label, amount, reference, score }) =>
        `${label}: ${fmt(amount)} ÷ ${fmt(reference)} × 100 = ${fmt(score)}%.`,
      ),
      ...(limiting ? [`Limiting score among entered amino acids = ${fmt(limiting.score)}% (${limiting.label}).`] : [
        "No amino-acid profile was entered; this scope cannot estimate a score yet.",
      ]),
      "Reference pattern uses the FAO/WHO pattern for older children, adolescents, and adults.",
    ],
  };
}

export function computeNetCarbsAndSalt(input: NutritionInput): ScopeResult {
  const carbs = input.nutrients.carbohydrates;
  const fiber = input.nutrients.fiber;
  const netCarbs = carbs === null || fiber === null ? null : number(carbs) - number(fiber);
  const salt = input.nutrients.sodium === null ? null : number(input.nutrients.sodium) * 2.54 / 1000;
  return {
    id: "net-carbs-salt",
    title: "Net Carbohydrates & Salt Equivalent",
    summary: "Carbohydrate availability and sodium-to-salt conversion",
    values: [
      ...(netCarbs === null ? [] : [{ label: "Estimated net carbohydrate", value: `${fmt(netCarbs)} g` }]),
      ...(salt === null ? [] : [{ label: "Salt equivalent", value: `${fmt(salt, 2)} g` }]),
    ],
    breakdown: [
      ...(netCarbs === null ? ["Net carbohydrate requires a total carbohydrate value."] : [
        `Estimated net carbohydrate = total carbohydrate − dietary fiber = ${fmt(number(carbs))} − ${fmt(number(fiber))} = ${fmt(netCarbs)} g.`,
      ]),
      ...(salt === null ? ["Salt equivalent requires a sodium value."] : [
        `Salt equivalent = sodium × 2.54 = ${fmt(number(input.nutrients.sodium))} mg × 2.54 = ${fmt(salt * 1000)} mg = ${fmt(salt)} g.`,
      ]),
      "Net carbohydrate is an estimate and does not subtract sugar alcohols unless separately measured.",
    ],
  };
}

export const scopeCatalog = [
  { id: "macros", title: "Basic Macros Summary", description: "Energy, protein, fat, carbs, fiber, sugars, sodium", group: "Core Composition" },
  { id: "energy", title: "Energy Verification (4/4/9)", description: "Checks stated kcal against Atwater macro factors", group: "Core Composition" },
  { id: "conversion", title: "Per-Serving vs Per-100g/ml", description: "Normalizes nutrients to a 100 g or 100 ml basis", group: "Core Composition" },
  { id: "macro-ratio", title: "Macro Energy Contribution Ratio", description: "Percentage of energy from protein, fat, and carbs", group: "Core Composition" },
  { id: "nrv", title: "NRV% / % Daily Value", description: "Compares nutrients with general adult daily values", group: "Reference & Specialized Scopes" },
  { id: "fatty-acids", title: "Fatty Acid Composition", description: "Saturated, trans, mono-/polyunsaturated fat and P:S", group: "Reference & Specialized Scopes" },
  { id: "amino-score", title: "Amino Acid Score", description: "Protein quality estimate against a FAO reference pattern", group: "Reference & Specialized Scopes" },
  { id: "net-carbs-salt", title: "Net Carbohydrates & Salt Equivalent", description: "Fiber-adjusted carbs and sodium × 2.5 salt estimate", group: "Reference & Specialized Scopes" },
] as const;

export function calculateScopes(input: NutritionInput, selectedScopes: string[]): ScopeResult[] {
  const calculations: Record<string, () => ScopeResult> = {
    macros: () => computeBasicMacros(input),
    energy: () => computeEnergyVerification(input),
    conversion: () => computePerServingConversion(input),
    nrv: () => computeNrv(input),
    "macro-ratio": () => computeMacroEnergyRatio(input),
    "fatty-acids": () => computeFattyAcids(input),
    "amino-score": () => computeAminoAcidScore(input.aminoAcids),
    "net-carbs-salt": () => computeNetCarbsAndSalt(input),
  };
  return selectedScopes.flatMap((id) => calculations[id] ? [calculations[id]()] : []);
}

export const emptyNutrients = (): Nutrients => ({
  energyKcal: null,
  protein: null,
  fat: null,
  carbohydrates: null,
  fiber: null,
  sugars: null,
  sodium: null,
  saturatedFat: null,
  transFat: null,
  monounsaturatedFat: null,
  polyunsaturatedFat: null,
});

export const emptyAminoAcids = (): AminoAcids => ({
  histidine: null,
  isoleucine: null,
  leucine: null,
  lysine: null,
  sulfurAminoAcids: null,
  aromaticAminoAcids: null,
  threonine: null,
  tryptophan: null,
  valine: null,
});

export const aminoAcidFields: { key: AminoAcidKey; label: string }[] = Object.entries(aminoReference)
  .map(([key, value]) => ({ key: key as AminoAcidKey, label: value.label }));
