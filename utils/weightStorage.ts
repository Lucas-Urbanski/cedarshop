import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp } from "firebase/firestore";

import type { NewWeightCalculation, WeightCalculationRecord } from "@/utils/types/weightRecord";
import { auth, db } from "@/utils/firebase";
import { calculateWeight } from "@/utils/weightCalculation";

/** Save an informational estimate; do not use it as an authoritative business value. */
export async function saveWeightCalculation(input: NewWeightCalculation): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in before saving a weight calculation.");
  if (!input.productId.trim()) throw new Error("Select a product.");
  if (input.bundleId !== undefined && !input.bundleId.trim()) throw new Error("Bundle ID cannot be empty.");
  if (input.weightUnit !== "kg" && input.weightUnit !== "lb") throw new Error("Choose a valid weight unit.");

  const result = calculateWeight(input);
  const reference = await addDoc(collection(db, "weightCalculations"), {
    productId: input.productId,
    ...(input.bundleId !== undefined ? { bundleId: input.bundleId } : {}),
    measuredWeight: input.measuredWeight,
    moistureContent: input.moistureContent,
    targetMoistureContent: input.targetMoistureContent,
    ...result,
    weightUnit: input.weightUnit,
    inputSource: "manual",
    formulaVersion: "dry-basis-v1",
    createdBy: user.uid,
    createdAt: serverTimestamp(),
  });
  return reference.id;
}

/** Load the latest saved records for the yard workspace. */
export async function getRecentWeightCalculations(): Promise<WeightCalculationRecord[]> {
  const snapshot = await getDocs(query(collection(db, "weightCalculations"), orderBy("createdAt", "desc"), limit(50)));
  return snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }) as WeightCalculationRecord);
}
