import type {
  WeightCalculationInput,
  WeightCalculationResult,
} from "./types/types";

/** Calculate estimates in the same unit as measuredWeight, without rounding. */
export function calculateWeight(
  input: WeightCalculationInput,
): WeightCalculationResult {
  if (!input || !Number.isFinite(input.measuredWeight) || input.measuredWeight <= 0) {
    throw new Error("Measured weight must be a finite number greater than zero.");
  }

  if (!Number.isFinite(input.moistureContent) || input.moistureContent < 0) {
    throw new Error("Moisture content must be a finite nonnegative number.");
  }

  if (!Number.isFinite(input.targetMoistureContent) || input.targetMoistureContent < 0) {
    throw new Error("Target moisture content must be a finite nonnegative number.");
  }

  const dryWeight = input.measuredWeight / (1 + input.moistureContent / 100);
  const waterWeight = input.measuredWeight - dryWeight;
  const adjustedWeight = dryWeight * (1 + input.targetMoistureContent / 100);

  if (![dryWeight, waterWeight, adjustedWeight].every(Number.isFinite)) {
    throw new Error("The calculated weights must be finite numbers.");
  }

  return { dryWeight, waterWeight, adjustedWeight };
}
