import test from "node:test";
import assert from "node:assert/strict";
import {
  controlDecision,
  readSharedLlmStatus,
  registerStyleDnaVisionRoutes,
} from "./styleDnaVision.js";

function fakeIo(map) {
  return {
    get(_host, port, path) {
      const hit = map[`${port}${path}`];
      return Promise.resolve(hit || { httpStatus: 0, body: null });
    },
  };
}

function fakeApp() {
  const routes = new Map();
  return {
    routes,
    get(path, fn) { routes.set(`GET ${path}`, fn); },
    post(path, fn) { routes.set(`POST ${path}`, fn); },
  };
}

function fakeRes() {
  const res = {
    statusCode: 0,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  return res;
}

test("shared status reads the active model and does not wake a server", async () => {
  const status = await readSharedLlmStatus(fakeIo({
    "8000/v1/models": { httpStatus: 200, body: { data: [{ id: "Qwen4 DealignAI Q8 + Korean Fix" }] } },
    "8000/props": { httpStatus: 200, body: { modalities: { vision: true } } },
    "18465/health": { httpStatus: 200, body: { ok: true, busy: false, llm_guard: { idle: true, error: null }, preempt_on_llm: false } },
  }));
  assert.equal(status.woke, false);
  assert.equal(status.active_model, "Qwen4 DealignAI Q8 + Korean Fix");
  assert.equal(status.vision_supported, true);
  assert.equal(status.analysis_allowed, true);
  assert.equal(status.busy, false);
  assert.equal(status.studios.gemma, "not_probed");
  assert.equal(status.studios.imagination, "not_probed");
  assert.equal(status.mid_analysis_preempt, "unsupported");
});

test("vision-unsupported model disables only new analysis", async () => {
  const status = await readSharedLlmStatus(fakeIo({
    "8000/v1/models": { httpStatus: 200, body: { data: [{ id: "Qwen3.8 Flash-Next" }] } },
    "8000/props": { httpStatus: 200, body: { modalities: { vision: false } } },
    "18465/health": { httpStatus: 200, body: { ok: true, busy: false, llm_guard: { idle: true } } },
  }));
  assert.equal(status.vision_supported, false);
  assert.equal(status.analysis_allowed, false);
  assert.equal(status.detail, "vision_unsupported");
  assert.equal(status.active_model, "Qwen3.8 Flash-Next");
});

test("open policy blocks every control route", () => {
  for (const path of [
    "/api/style-dna-vision/cancel",
    "/api/style-dna-vision/restart",
    "/api/style-dna-vision/idle",
    "/api/style-dna-vision/mode",
    "/api/style-dna-vision/delete-model",
  ]) {
    const decision = controlDecision(path, false);
    assert.equal(decision.status, 401);
    assert.equal(decision.body.error, "control_disabled");
    assert.equal(decision.body.woke, false);
  }
});

test("a configured token still refuses retired process controls", () => {
  for (const path of [
    "/api/style-dna-vision/restart",
    "/api/style-dna-vision/idle",
    "/api/style-dna-vision/mode",
    "/api/style-dna-vision/delete-model",
  ]) {
    const decision = controlDecision(path, true);
    assert.equal(decision.status, 410);
    assert.equal(decision.body.error, "retired_control");
  }
  assert.equal(controlDecision("/api/style-dna-vision/cancel", true).action, "cancel");
});

test("registered cancel does not stop the shared server", async () => {
  const app = fakeApp();
  let calls = 0;
  registerStyleDnaVisionRoutes(app, {
    tokenConfigured: () => true,
    cancelRequest: async () => {
      calls += 1;
      return { httpStatus: 200, body: { ok: true, canceled: false, server_stopped: false, woke: false } };
    },
  });
  const res = fakeRes();
  await app.routes.get("POST /api/style-dna-vision/cancel")({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.server_stopped, false);
  assert.equal(calls, 1);
  const blocked = fakeRes();
  await app.routes.get("POST /api/style-dna-vision/restart")({}, blocked);
  assert.equal(blocked.statusCode, 410);
  assert.equal(calls, 1);
});
