import http from "http";

const MANAGER_HOST = "127.0.0.1";
const MANAGER_PORT = 18464;

function managerDown() {
  return { ok: false, state: "DISABLED", woke: false, detail: "manager_down" };
}

export function proxyVision(method, path, payload) {
  return new Promise((resolve) => {
    const data = payload == null ? null : Buffer.from(JSON.stringify(payload));
    const req = http.request({
      hostname: MANAGER_HOST,
      port: MANAGER_PORT,
      path,
      method,
      timeout: 400,
      headers: data
        ? { "Content-Type": "application/json", "Content-Length": String(data.length) }
        : {},
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          body = { state: "ERROR", woke: false, detail: "bad_status" };
        }
        if (method === "GET") body = { ...body, woke: false };
        resolve({ httpStatus: res.statusCode || 200, body });
      });
    });
    req.on("timeout", () => {
      req.destroy();
      resolve({ httpStatus: 503, body: managerDown() });
    });
    req.on("error", () => resolve({ httpStatus: 503, body: managerDown() }));
    if (data) req.write(data);
    req.end();
  });
}

export function probeVisionStatus() {
  return proxyVision("GET", "/status").then((result) => result.body);
}

function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body);
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 8192) {
        reject(Object.assign(new Error("too_large"), { code: "too_large" }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!size) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(Object.assign(new Error("bad_json"), { code: "bad_json" }));
      }
    });
    req.on("error", reject);
  });
}

async function forward(req, res, method, path, mapBody) {
  let payload = null;
  if (method !== "GET") {
    try {
      payload = mapBody(await readBody(req));
    } catch (err) {
      res.status(400).json({ ok: false, state: "ERROR", woke: false, detail: err.code || "bad_json" });
      return;
    }
  }
  const result = await proxyVision(method, path, payload);
  res.status(result.httpStatus).json(result.body);
}

export function registerStyleDnaVisionRoutes(app) {
  app.get("/api/style-dna-vision", (_req, res) => forward(_req, res, "GET", "/status", () => null));
  app.post("/api/style-dna-vision/mode", (req, res) => forward(req, res, "POST", "/mode", (body) => ({ mode: body.mode })));
  app.post("/api/style-dna-vision/idle", (req, res) => forward(req, res, "POST", "/idle", (body) => ({ idle_seconds: body.idle_seconds })));
  app.post("/api/style-dna-vision/restart", (_req, res) => forward(_req, res, "POST", "/restart", () => ({})));
  app.post("/api/style-dna-vision/cancel", (_req, res) => forward(_req, res, "POST", "/cancel", () => ({})));
  app.post("/api/style-dna-vision/delete-model", (req, res) => forward(req, res, "POST", "/delete-model", (body) => ({
    path: body.path,
    confirm: body.confirm === true,
  })));
}
