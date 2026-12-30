import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ROOT_DIR,
  DATA_DIR,
  ITEMS_DIR,
  HISTORY_PATH,
  runFetch,
  runSearchOnly,
} from "./fetch-meta.mjs";

const __filename = fileURLToPath(import.meta.url);
const DOCS_DIR = path.join(ROOT_DIR, "docs");
const PORT = Number(process.env.PORT || 8787);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1e6) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${PORT}`);
  try {
    if (url.pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, mode: "local" });
    }
    if (url.pathname === "/api/search" && req.method === "GET") {
      const q = (url.searchParams.get("q") || "").trim();
      if (!q) return sendJson(res, 400, { error: "검색어(q)가 필요합니다." });
      const data = await runSearchOnly(q);
      return sendJson(res, 200, data);
    }
    if (url.pathname === "/api/fetch" && req.method === "POST") {
      const body = await readJsonBody(req);
      const data = await runFetch({
        query: body.query || "",
        naverUrl: body.naverUrl || "",
        ridiUrl: body.ridiUrl || "",
        munpiaUrl: body.munpiaUrl || "",
        downloadCover: Boolean(body.downloadCover ?? true),
        save: Boolean(body.save ?? true),
      });
      return sendJson(res, 200, data);
    }
    if (url.pathname === "/api/cover" && req.method === "GET") {
      const target = url.searchParams.get("url") || "";
      if (!/^https?:\/\//i.test(target)) {
        return sendJson(res, 400, { error: "유효한 URL이 아닙니다." });
      }
      const cleanUrl = target.replace(/#.*$/, "");
      const imgRes = await fetch(cleanUrl, {
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      if (!imgRes.ok) {
        return sendJson(res, imgRes.status, { error: `HTTP ${imgRes.status}` });
      }
      const buf = Buffer.from(await imgRes.arrayBuffer());
      const ct = imgRes.headers.get("content-type") || "image/jpeg";
      res.writeHead(200, {
        "Content-Type": ct,
        "Content-Disposition": 'attachment; filename="cover.jpg"',
      });
      return res.end(buf);
    }
    if (url.pathname === "/api/history" && req.method === "GET") {
      const raw = fs.existsSync(HISTORY_PATH)
        ? fs.readFileSync(HISTORY_PATH, "utf8")
        : "[]";
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      return res.end(raw);
    }
    if (url.pathname === "/api/item" && req.method === "POST") {
      const body = await readJsonBody(req);
      if (!body.key) return sendJson(res, 400, { error: "key가 필요합니다." });
      fs.mkdirSync(ITEMS_DIR, { recursive: true });
      fs.writeFileSync(
        path.join(ITEMS_DIR, `${body.key}.json`),
        JSON.stringify(body, null, 2),
        "utf8"
      );
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const history = fs.existsSync(HISTORY_PATH)
        ? JSON.parse(fs.readFileSync(HISTORY_PATH, "utf8"))
        : [];
      const idx = history.findIndex((h) => h.key === body.key);
      if (idx >= 0) {
        history[idx] = {
          ...history[idx],
          title: body.title,
          author: body.author,
          publisher: body.publisher,
          genre: body.genre,
          episodeDisplay: body.episodeDisplay,
          ratingText: body.ratingText,
          calibreRating: body.calibreRating,
          publishDate: body.publishDate,
          ageRating: body.ageRating,
          characters: body.characters || "",
          critique: body.critique || "",
        };
        fs.writeFileSync(HISTORY_PATH, JSON.stringify(history, null, 2), "utf8");
      }
      return sendJson(res, 200, { ok: true });
    }

    // Static files from ./docs
    let filePath = path.join(DOCS_DIR, url.pathname === "/" ? "index.html" : url.pathname);
    filePath = path.normalize(filePath);
    if (!filePath.startsWith(DOCS_DIR)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      return res.end("Not Found");
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: err?.message || String(err) });
  }
});

if (path.resolve(process.argv[1] || "") === __filename) {
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`webnovel-meta-hub local server: http://localhost:${PORT}`);
  });
}
