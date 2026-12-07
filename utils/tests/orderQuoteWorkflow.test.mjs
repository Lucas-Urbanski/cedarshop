import assert from "node:assert/strict";
import { test } from "node:test";
import { nextQuoteStatus } from "../orderQuoteWorkflow.ts";

test("accepting a quote requires demo payment before processing", () => {
  const accepted = nextQuoteStatus("Awaiting Approval", "accept");
  assert.equal(accepted, "Awaiting Demo Payment");
  assert.equal(nextQuoteStatus(accepted, "simulate-payment"), "In Progress");
  assert.throws(() => nextQuoteStatus("Awaiting Approval", "simulate-payment"));
});

test("rejection requires a reason and closes the request", () => {
  assert.throws(() => nextQuoteStatus("Awaiting Approval", "reject", "  "));
  const rejected = nextQuoteStatus("Awaiting Approval", "reject", "Too expensive");
  assert.equal(rejected, "Quote Rejected");
  assert.throws(() => nextQuoteStatus(rejected, "accept"));
  assert.throws(() => nextQuoteStatus(rejected, "simulate-payment"));
});
