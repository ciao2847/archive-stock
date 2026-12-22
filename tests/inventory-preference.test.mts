import assert from "node:assert/strict";
import test from "node:test";
import { shouldClearInventoryPreference } from "../src/lib/inventory-preference.ts";

test("refresh preserves the inventory when session recovery precedes INITIAL_SESSION", () => {
  assert.equal(shouldClearInventoryPreference(undefined, "admin"), false);
  assert.equal(shouldClearInventoryPreference("admin", "admin"), false);
});

test("sign-out, new login and account switches clear the inventory", () => {
  assert.equal(shouldClearInventoryPreference("admin", null), true);
  assert.equal(shouldClearInventoryPreference(null, "admin"), true);
  assert.equal(shouldClearInventoryPreference("admin", "other"), true);
});
