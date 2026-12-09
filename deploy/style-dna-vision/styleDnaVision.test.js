import test from "node:test";
import assert from "node:assert/strict";
import { probeVisionStatus, proxyVision } from "./styleDnaVision.js";

test("status probe does not wake a stopped manager", async () => {
  const status = await probeVisionStatus();
  assert.equal(status.state, "DISABLED");
  assert.equal(status.woke, false);
  assert.equal(status.detail, "manager_down");
});

test("control proxy stays closed when the manager is down", async () => {
  const result = await proxyVision("POST", "/restart", {});
  assert.equal(result.httpStatus, 503);
  assert.equal(result.body.woke, false);
  assert.equal(result.body.detail, "manager_down");
});
