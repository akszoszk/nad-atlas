#!/usr/bin/env node
/**
 * Fast, zero-dependency local HTTP/1.1 static server for NAD Atlas (with gzip).
 * Usage: node scripts/serve_local.js [port]
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const PORT = parseInt(process.argv[2] || "8088", 10);
const WEB_DIR = path.resolve(__dirname, "..", "web");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const COMPRESSIBLE = new Set([".html", ".css", ".js", ".json", ".svg"]);

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  let rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const filePath = path.resolve(WEB_DIR, rel);

  if (!filePath.startsWith(WEB_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || "application/octet-stream";
    const acceptEnc = req.headers["accept-encoding"] || "";

    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        res.writeHead(500);
        return res.end("Read error");
      }

      if (COMPRESSIBLE.has(ext) && acceptEnc.includes("gzip")) {
        zlib.gzip(data, (zErr, gz) => {
          if (zErr) {
            res.writeHead(200, { "Content-Type": contentType, "Content-Length": data.length });
            return res.end(data);
          }
          res.writeHead(200, {
            "Content-Type": contentType,
            "Content-Encoding": "gzip",
            "Content-Length": gz.length,
            "Cache-Control": "no-cache",
          });
          res.end(gz);
        });
      } else {
        res.writeHead(200, {
          "Content-Type": contentType,
          "Content-Length": data.length,
          "Cache-Control": "no-cache",
        });
        res.end(data);
      }
    });
  });
});

server.listen(PORT, () => {
  console.log(`NAD Atlas server listening on http://localhost:${PORT}/ (serving ${WEB_DIR})`);
});
