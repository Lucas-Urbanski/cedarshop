/** Moisture percentages use the dry-weight basis. All weights use one unit. */
export interface WeightCalculationInput {
  measuredWeight: number;
  moistureContent: number;
  targetMoistureContent: number;
}

export interface WeightCalculationResult {
  dryWeight: number;
  waterWeight: number;
  adjustedWeight: number;
}

export type WeightUnit = "kg" | "lb";
