#!/usr/bin/env node
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COMPANION_PROTOCOL_VERSION, decodeCompanionMessage, encodeCompanionMessage } from "../src/companion/protocol.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, "public");
export const DEFAULT_CHANNEL = "ypm-netease-together";

export function defaultIpcEndpoint(name = DEFAULT_CHANNEL) {
  if (process.platform === "win32") return `\\\\.\\pipe\\${name}`;
  const dirs = [process.env.XDG_RUNTIME_DIR, process.env.TMPDIR, process.env.TMP, process.env.TEMP, os.tmpdir(), "/tmp"].filter(Boolean);
  return path.join(dirs[0], name);
}

function headers(res, type) {
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data: https:; style-src 'self'; script-src 'self'; frame-ancestors 'none'");
}

function sendJson(res, status, payload) {
  headers(res, "application/json; charset=utf-8");
  res.statusCode = status;
  res.end(JSON.stringify(payload));
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (chunk) => { size += chunk.length; if (size > limit) { reject(new Error("body too large")); req.destroy(); } else chunks.push(chunk); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export async function createCompanionServer({ name = DEFAULT_CHANNEL, endpoint, token = randomBytes(24).toString("hex"), host = "127.0.0.1", port = 0 } = {}) {
  const ipcPath = endpoint ?? defaultIpcEndpoint(name);
  let connection = null;
  let ipcConnected = false;
  let latestViewModel = null;
  let revision = -1;
  let messageSequence = 0;

  if (process.platform !== "win32" && fs.existsSync(ipcPath)) {
    const info = fs.lstatSync(ipcPath);
    if (info.isSocket()) fs.unlinkSync(ipcPath);
    else throw new Error(`IPC path exists and is not a socket: ${ipcPath}`);
  }

  const ipcServer = net.createServer((socket) => {
    if (connection) { socket.destroy(); return; }
    connection = socket; ipcConnected = true;
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      if (buffer.length > 65536) { socket.destroy(); return; }
      for (;;) {
        const newline = buffer.indexOf("\n");
        if (newline < 0) break;
        const line = buffer.slice(0, newline).trim(); buffer = buffer.slice(newline + 1);
        if (!line) continue;
        try { const message = decodeCompanionMessage(line); if (message.type === "view-model") { latestViewModel = message.viewModel; revision = message.revision; } } catch {}
      }
    });
    socket.on("close", () => { if (connection === socket) { connection = null; ipcConnected = false; } });
    socket.on("error", () => {});
  });
  await new Promise((resolve, reject) => { ipcServer.once("error", reject); ipcServer.listen(ipcPath, resolve); });

  const hasToken = (req, url) => { const supplied = req.headers["x-companion-token"] ?? url.searchParams.get("token"); return typeof supplied === "string" && supplied === token; };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${host}`);
      if (req.method === "GET" && url.pathname === "/") {
        if (!hasToken(req, url)) return sendJson(res, 403, { error: "forbidden" });
        headers(res, "text/html; charset=utf-8"); return res.end(fs.readFileSync(path.join(PUBLIC, "index.html")));
      }
      if (req.method === "GET" && url.pathname === "/app.js") { headers(res, "text/javascript; charset=utf-8"); return res.end(fs.readFileSync(path.join(PUBLIC, "app.js"))); }
      if (req.method === "GET" && url.pathname === "/styles.css") { headers(res, "text/css; charset=utf-8"); return res.end(fs.readFileSync(path.join(PUBLIC, "styles.css"))); }
      if (req.method === "GET" && url.pathname === "/api/state") {
        if (!hasToken(req, url)) return sendJson(res, 403, { error: "forbidden" });
        return sendJson(res, 200, { connected: ipcConnected, revision, viewModel: latestViewModel, protocolVersion: COMPANION_PROTOCOL_VERSION });
      }
      if (req.method === "POST" && url.pathname === "/api/intent") {
        if (!hasToken(req, url)) return sendJson(res, 403, { error: "forbidden" });
        if (!connection || !ipcConnected) return sendJson(res, 409, { error: "disconnected" });
        const body = JSON.parse(await readBody(req));
        if (!body || typeof body.action !== "string") return sendJson(res, 400, { error: "invalid-intent" });
        if (body.revision !== undefined && body.revision !== revision) return sendJson(res, 409, { error: "stale" });
        const message = { protocolVersion: COMPANION_PROTOCOL_VERSION, type: "intent", messageId: `ui-${++messageSequence}`, revision: Math.max(0, revision), action: body.action };
        if (body.action === "seek") message.positionMs = body.positionMs;
        if (body.action === "replaceQueue") message.trackIds = body.trackIds;
        try { const wire = encodeCompanionMessage(message); decodeCompanionMessage(wire); connection.write(wire); return sendJson(res, 202, { accepted: true, messageId: message.messageId }); }
        catch (error) { return sendJson(res, 400, { error: "invalid-intent", message: error.message }); }
      }
      return sendJson(res, 404, { error: "not-found" });
    } catch (error) { return sendJson(res, 400, { error: "bad-request", message: error.message }); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, host, resolve); });
  const address = server.address();
  const url = `http://${host}:${address.port}/?token=${token}`;
  return {
    url, token, endpoint: ipcPath,
    state: () => ({ connected: ipcConnected, revision, viewModel: latestViewModel }),
    async close() {
      if (connection) connection.destroy();
      await new Promise((resolve) => ipcServer.close(resolve));
      if (typeof server.closeAllConnections === "function") server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      if (process.platform !== "win32" && fs.existsSync(ipcPath) && fs.lstatSync(ipcPath).isSocket()) fs.unlinkSync(ipcPath);
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const server = await createCompanionServer();
  console.log(`Companion UI: ${server.url}`);
  console.log(`IPC endpoint: ${server.endpoint}`);
  console.log("This local page stores no account credentials and never contacts NetEase directly.");
  const shutdown = async () => { await server.close(); process.exit(0); };
  process.on("SIGINT", shutdown); process.on("SIGTERM", shutdown);
}
