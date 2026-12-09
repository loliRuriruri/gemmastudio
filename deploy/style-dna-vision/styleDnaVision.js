import http from "http";

const LLM_HOST = "127.0.0.1";
const LLM_PORT = 8000;
const EXTRACT_PORT = 18465;

/** Same condition as sparkDash server/auth.js configuredToken(). */
export function dashboardTokenConfigured(env = process.env) {
  return Boolean(String(env.SPARKDASH_TOKEN || env.DASHBOARD_TOKEN || "").trim());
}

function httpJson(method, host, port, path, payload, headers, timeoutMs = 800) {
  return new Promise((resolve) => {
    const data = payload == null ? null : Buffer.from(JSON.stringify(payload));
    const req = http.request({
      hostname: host,
      port,
      path,
      method,
      timeout: timeoutMs,
      headers: {
        ...(data ? { "Content-Type": "application/json", "Content-Length": String(data.length) } : {}),
        ...(headers || {}),
      },
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let body = null;
        try {
          body = text ? JSON.parse(text) : null;
        } catch {
          body = null;
        }
        resolve({ httpStatus: res.statusCode || 0, body });
      });
    });
    req.on("timeout", () => {
      req.destroy();
      resolve({ httpStatus: 0, body: null, error: "timeout" });
    });
    req.on("error", () => resolve({ httpStatus: 0, body: null, error: "unreachable" }));
    if (data) req.write(data);
    req.end();
  });
}

export async function readSharedLlmStatus(io = null) {
  const get = io?.get || ((host, port, path) => httpJson("GET", host, port, path, null, null));
  const models = await get(LLM_HOST, LLM_PORT, "/v1/models");
  const props = await get(LLM_HOST, LLM_PORT, "/props");
  const health = await get(LLM_HOST, EXTRACT_PORT, "/health");
  const rows = Array.isArray(models.body?.data) ? models.body.data : [];
  const activeModel = typeof rows[0]?.id === "string" ? rows[0].id : null;
  const vision = props.body?.modalities?.vision;
  const visionSupported = vision === true ? true : vision === false ? false : null;
  const analyzerUp = health.httpStatus === 200 && health.body?.ok === true;
  const guard = health.body?.llm_guard;
  const guardBusy = Boolean(guard) && guard.idle === false && !guard.error;
  const busy = Boolean(health.body?.busy) || guardBusy;
  const analysisAllowed = visionSupported === true && analyzerUp && !busy;
  let detail = "shared_llm";
  if (visionSupported === false) detail = "vision_unsupported";
  else if (visionSupported == null) detail = "vision_unknown";
  else if (!analyzerUp) detail = "analyzer_down";
  else if (busy) detail = "busy";
  return {
    ok: true,
    woke: false,
    active_model: activeModel,
    vision_supported: visionSupported,
    analysis_allowed: analysisAllowed,
    busy,
    analyzer: analyzerUp ? "up" : "down",
    preempt_on_llm: health.body?.preempt_on_llm === true,
    mid_analysis_preempt: "unsupported",
    studios: { gemma: "not_probed", imagination: "not_probed" },
    detail,
  };
}

export function controlDecision(pathname, tokenOn) {
  if (!tokenOn) {
    return {
      status: 401,
      body: {
        ok: false,
        woke: false,
        error: "control_disabled",
        detail: "control_requires_token",
      },
    };
  }
  if (pathname === "/api/style-dna-vision/cancel") {
    return { status: null, action: "cancel" };
  }
  return {
    status: 410,
    body: {
      ok: false,
      woke: false,
      error: "retired_control",
      detail: "Shared Qwen4 has no separate Vision process, idle unload, restart, or model delete.",
    },
  };
}

async function defaultCancel() {
  const token = String(process.env.STYLE_DNA_PROXY_TOKEN || "").trim();
  if (!token) {
    return {
      httpStatus: 503,
      body: {
        ok: false,
        woke: false,
        canceled: false,
        server_stopped: false,
        error: "analyzer_cancel_unavailable",
        detail: "Style DNA cancel token is not configured. The shared LLM was not stopped.",
      },
    };
  }
  const result = await httpJson(
    "POST",
    LLM_HOST,
    EXTRACT_PORT,
    "/api/style-dna/cancel",
    {},
    { Authorization: `Bearer ${token}` },
    1500
  );
  if (!result.body) {
    return {
      httpStatus: 503,
      body: {
        ok: false,
        woke: false,
        canceled: false,
        server_stopped: false,
        error: "analyzer_unreachable",
        detail: "Style DNA analyzer did not answer. The shared LLM was not stopped.",
      },
    };
  }
  return {
    httpStatus: result.httpStatus || 502,
    body: { ...result.body, woke: false, server_stopped: false },
  };
}

export function registerStyleDnaVisionRoutes(app, options = {}) {
  const tokenOn = options.tokenConfigured || (() => dashboardTokenConfigured());
  const statusReader = options.readStatus || (() => readSharedLlmStatus(options.io || null));
  const cancelRequest = options.cancelRequest || defaultCancel;
  const failed = {
    ok: false,
    woke: false,
    active_model: null,
    vision_supported: null,
    analysis_allowed: false,
    busy: false,
    analyzer: "down",
    mid_analysis_preempt: "unsupported",
    studios: { gemma: "not_probed", imagination: "not_probed" },
    detail: "status_failed",
  };

  app.get("/api/style-dna-vision", async (_req, res) => {
    try {
      res.status(200).json(await statusReader());
    } catch {
      res.status(200).json(failed);
    }
  });

  const posts = [
    "/api/style-dna-vision/mode",
    "/api/style-dna-vision/idle",
    "/api/style-dna-vision/restart",
    "/api/style-dna-vision/cancel",
    "/api/style-dna-vision/delete-model",
  ];
  for (const path of posts) {
    app.post(path, async (_req, res) => {
      const decision = controlDecision(path, Boolean(tokenOn()));
      if (decision.action !== "cancel") {
        res.status(decision.status).json(decision.body);
        return;
      }
      const result = await cancelRequest();
      res.status(result.httpStatus || 200).json(result.body);
    });
  }
}
