export function estimateWoodWeightLbs(
  quantity: number,
  dryWeightPerUnitLbs?: number,
  moisturePercent?: number,
): number | null {
  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 0 ||
    typeof dryWeightPerUnitLbs !== "number" ||
    !Number.isFinite(dryWeightPerUnitLbs) ||
    dryWeightPerUnitLbs <= 0 ||
    typeof moisturePercent !== "number" ||
    !Number.isFinite(moisturePercent) ||
    moisturePercent < 0
  ) {
    return null;
  }

  const estimatedWeight =
    quantity * dryWeightPerUnitLbs * (1 + moisturePercent / 100);
  if (!Number.isFinite(estimatedWeight)) return null;

  return Math.round((estimatedWeight + Number.EPSILON) * 100) / 100;
}
