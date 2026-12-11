import assert from "node:assert/strict";
import test from "node:test";
import {
  hasClaimFormDeadlinePassed,
  isClaimFormAcceptingOrders,
} from "../src/lib/claim-form-availability.ts";

test("claim availability closes at the exact deadline and respects manual pauses", () => {
  const deadline = "2026-12-11T08:00:00Z";
  const timestamp = Date.parse(deadline);
  assert.equal(isClaimFormAcceptingOrders(true, undefined, timestamp), true);
  assert.equal(isClaimFormAcceptingOrders(false, undefined, timestamp), false);
  assert.equal(isClaimFormAcceptingOrders(true, deadline, timestamp - 1), true);
  assert.equal(
    isClaimFormAcceptingOrders(false, deadline, timestamp - 1),
    false,
  );
  assert.equal(isClaimFormAcceptingOrders(true, deadline, timestamp), false);
  assert.equal(
    isClaimFormAcceptingOrders(true, deadline, timestamp + 1),
    false,
  );
  assert.equal(
    hasClaimFormDeadlinePassed("2026-12-11T16:00:00+08:00", timestamp),
    true,
  );
  assert.equal(
    isClaimFormAcceptingOrders(true, "invalid deadline", timestamp),
    false,
  );
  assert.equal(hasClaimFormDeadlinePassed(null, timestamp), false);
});
