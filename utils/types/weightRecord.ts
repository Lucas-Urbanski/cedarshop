import type { Timestamp } from "firebase/firestore";
import type { WeightCalculationInput, WeightCalculationResult, WeightUnit } from "./weight";

export interface NewWeightCalculation extends WeightCalculationInput {
  productId: string;
  bundleId?: string;
  weightUnit: WeightUnit;
}

export interface WeightCalculationRecord extends WeightCalculationInput, WeightCalculationResult {
  id: string;
  productId: string;
  bundleId?: string;
  weightUnit: WeightUnit;
  inputSource: "manual";
  formulaVersion: "dry-basis-v1";
  createdBy: string;
  createdAt: Timestamp;
}
