import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateWeight } from "../utils/weightCalculation.ts";

const example = { measuredWeight: 500, moistureContent: 25, targetMoistureContent: 12 };

test("calculates the dry-basis example", () => {
  const result = calculateWeight(example);
  assert.equal(result.dryWeight, 400);
  assert.equal(result.waterWeight, 100);
  assert.ok(Math.abs(result.adjustedWeight - 448) < 1e-10);
});

test("calculates the 150 kg example at 15% current and 8% target moisture", () => {
  const result = calculateWeight({ measuredWeight: 150, moistureContent: 15, targetMoistureContent: 8 });
  assert.ok(Math.abs(result.dryWeight - 150 / 1.15) < 1e-10);
  assert.ok(Math.abs(result.waterWeight - (150 - 150 / 1.15)) < 1e-10);
  assert.ok(Math.abs(result.adjustedWeight - (150 / 1.15) * 1.08) < 1e-10);
});

test("accepts zero moisture and moisture above 100 percent", () => {
  assert.deepEqual(calculateWeight({ measuredWeight: 300, moistureContent: 200, targetMoistureContent: 0 }), {
    dryWeight: 100,
    waterWeight: 200,
    adjustedWeight: 100,
  });
  assert.deepEqual(calculateWeight({ measuredWeight: 50, moistureContent: 0, targetMoistureContent: 0 }), {
    dryWeight: 50,
    waterWeight: 0,
    adjustedWeight: 50,
  });
});

test("rejects missing, invalid, and out-of-range inputs", () => {
  for (const value of [undefined, null, NaN, Infinity, -Infinity, "25"]) {
    for (const field of Object.keys(example)) {
      assert.throws(() => calculateWeight({ ...example, [field]: value }));
    }
  }
  assert.throws(() => calculateWeight(undefined));
  assert.throws(() => calculateWeight({ ...example, measuredWeight: 0 }));
  assert.throws(() => calculateWeight({ ...example, measuredWeight: -1 }));
  assert.throws(() => calculateWeight({ ...example, moistureContent: -1 }));
  assert.throws(() => calculateWeight({ ...example, targetMoistureContent: -1 }));
});

test("rejects results that overflow", () => {
  assert.throws(() => calculateWeight({ measuredWeight: Number.MAX_VALUE, moistureContent: 0, targetMoistureContent: 100 }));
});
