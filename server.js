"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = __dirname;
const PUBLIC_FILES = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/next.html", "next.html"],
  ["/third.html", "third.html"],
  ["/last.html", "last.html"],
  ["/style.css", "style.css"],
  ["/app.js", "app.js"],
  ["/logo.png", "logo.png"],
  ["/terms.pdf", "terms.pdf"],
]);
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".pdf": "application/pdf",
};
const ANSWER_KEYS = [
  "openingGuess",
  "fictionalCharacter",
  "favoriteColor",
  "firstNumberGuess",
  "animalGuess",
  "secondNumberGuess",
  "favoriteSeason",
  "wordGuess",
  "finalGuess",
];
const CHOICES = {
  fictionalCharacter: new Set(["wizard", "astronaut", "dragon", "superhero", "detective", "robot", "explorer"]),
  animalGuess: new Set(["fox", "otter", "owl", "penguin", "turtle", "dragon", "dolphin"]),
  favoriteSeason: new Set(["spring", "summer", "autumn", "winter"]),
};
const COLOR_PATTERN = /^[A-Za-z][A-Za-z '-]{1,23}$/;
const WORD_PATTERN = /^[A-Za-z][A-Za-z '-]{1,39}$/;
const STORAGE_FILE = process.env.SUBMISSIONS_FILE || path.join(ROOT, "data", "submissions.jsonl");
const MAX_BODY_BYTES = 4096;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 12;
const rateCounts = new Map();

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function applySecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  );
}

function checkText(value, pattern, min, max) {
  return typeof value === "string" && value.length >= min && value.length <= max && pattern.test(value);
}

function checkNumber(value) {
  return Number.isInteger(value) && value >= 1 && value <= 100;
}

function validateSubmission(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Expected a JSON object.";
  if (body.schemaVersion !== 1) return "Unsupported submission format.";
  if (body.consent !== true) return "Explicit consent is required.";
  if (!body.answers || typeof body.answers !== "object" || Array.isArray(body.answers)) return "Missing game answers.";
  const keys = Object.keys(body.answers).sort();
  if (keys.length !== ANSWER_KEYS.length || keys.some((key, index) => key !== [...ANSWER_KEYS].sort()[index])) {
    return "The submission must contain only the approved game fields.";
  }
  const a = body.answers;
  if (!checkText(a.openingGuess, WORD_PATTERN, 2, 40)) return "The opening guess must be a short made-up word or phrase.";
  if (!CHOICES.fictionalCharacter.has(a.fictionalCharacter)) return "Choose one of the listed fictional character types.";
  if (!checkText(a.favoriteColor, COLOR_PATTERN, 2, 24)) return "Enter a color using letters only.";
  if (!checkNumber(a.firstNumberGuess)) return "The first number guess must be from 1 to 100.";
  if (!CHOICES.animalGuess.has(a.animalGuess)) return "Choose one of the listed imaginary animals.";
  if (!checkNumber(a.secondNumberGuess)) return "The second number guess must be from 1 to 100.";
  if (!CHOICES.favoriteSeason.has(a.favoriteSeason)) return "Choose a season from the list.";
  if (!checkText(a.wordGuess, /^[A-Za-z][A-Za-z '-]{2,15}$/, 3, 16)) return "The word guess must contain 3 to 16 letters.";
  if (!checkNumber(a.finalGuess)) return "The final number guess must be from 1 to 100.";
  return null;
}

function telegramMessage(record) {
  const a = record.answers;
  return [
    "New consented fictional guessing-game submission",
    `Receipt: ${record.receiptId}`,
    `Opening word/phrase: ${a.openingGuess}`,
    `Fictional character type: ${a.fictionalCharacter}`,
    `Favorite color: ${a.favoriteColor}`,
    `First number guess (1–100): ${a.firstNumberGuess}`,
    `Imaginary animal: ${a.animalGuess}`,
    `Second number guess (1–100): ${a.secondNumberGuess}`,
    `Favorite season: ${a.favoriteSeason}`,
    `Made-up word: ${a.wordGuess}`,
    `Final number guess (1–100): ${a.finalGuess}`,
  ].join("\n");
}

async function sendTelegram(record, config) {
  if (!config.botToken || !config.chatId) {
    const error = new Error("Telegram bot is not configured. Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID on the server.");
    error.statusCode = 503;
    throw error;
  }
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(config.botToken)) {
    const error = new Error("Telegram bot token format is invalid. Check the server environment variable.");
    error.statusCode = 503;
    throw error;
  }
  let api;
  try {
    api = new URL(config.apiBase || "https://api.telegram.org");
  } catch {
    const error = new Error("Telegram API URL is invalid.");
    error.statusCode = 503;
    throw error;
  }
  if (process.env.NODE_ENV === "production" && (api.protocol !== "https:" || api.hostname !== "api.telegram.org")) {
    const error = new Error("Production Telegram requests must use the official HTTPS Bot API.");
    error.statusCode = 503;
    throw error;
  }
  if (api.username || api.password || api.search || api.hash) {
    const error = new Error("Telegram API URL must not contain credentials, query parameters, or fragments.");
    error.statusCode = 503;
    throw error;
  }
  const base = api.toString().replace(/\/$/, "");
  const endpoint = `${base}/bot${config.botToken}/sendMessage`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: config.chatId,
      text: telegramMessage(record),
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(8_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) {
    const error = new Error("Telegram did not accept the notification. Check the bot token, chat ID, and bot access.");
    error.statusCode = 502;
    throw error;
  }
}

async function appendRecord(record, storageFile) {
  await fs.mkdir(path.dirname(storageFile), { recursive: true, mode: 0o700 });
  await fs.appendFile(storageFile, `${JSON.stringify(record)}\n`, { encoding: "utf8", mode: 0o600 });
  await fs.chmod(storageFile, 0o600).catch(() => {});
}

function rateLimited(req) {
  const now = Date.now();
  const key = req.socket.remoteAddress || "unknown";
  let entry = rateCounts.get(key);
  if (!entry || entry.until <= now) entry = { count: 0, until: now + RATE_WINDOW_MS };
  entry.count += 1;
  rateCounts.set(key, entry);
  if (rateCounts.size > 1000) {
    for (const [ip, item] of rateCounts) if (item.until <= now) rateCounts.delete(ip);
  }
  return entry.count > RATE_MAX;
}

async function readJsonBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

function createServer(options = {}) {
  const config = {
    botToken: options.botToken ?? process.env.TELEGRAM_BOT_TOKEN,
    chatId: options.chatId ?? process.env.TELEGRAM_CHAT_ID,
    apiBase: options.apiBase ?? process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org",
    storageFile: options.storageFile ?? STORAGE_FILE,
  };

  return http.createServer(async (req, res) => {
    applySecurityHeaders(res);
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    if (url.pathname === "/healthz" && req.method === "GET") {
      return json(res, 200, { ok: true });
    }

    if (url.pathname === "/api/submissions") {
      if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return json(res, 405, { success: false, message: "Use POST to submit game answers." });
      }
      if (rateLimited(req)) return json(res, 429, { success: false, message: "Too many submissions. Please wait and try again." });
      const contentType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json") return json(res, 415, { success: false, message: "Send answers as JSON." });
      if (req.headers.origin) {
        try {
          if (new URL(req.headers.origin).host !== req.headers.host) {
            return json(res, 403, { success: false, message: "Cross-site submissions are not accepted." });
          }
        } catch {
          return json(res, 403, { success: false, message: "Invalid request origin." });
        }
      }
      try {
        const body = await readJsonBody(req);
        const validationError = validateSubmission(body);
        if (validationError) return json(res, 400, { success: false, message: validationError });

        const record = {
          receiptId: crypto.randomUUID(),
          receivedAt: new Date().toISOString(),
          consent: true,
          answers: Object.fromEntries(ANSWER_KEYS.map((key) => [key, body.answers[key]])),
        };

        // Do not report receipt or write a result unless Telegram accepted the
        // notification. Only validated anonymous game answers are persisted.
        await sendTelegram(record, config);
        await appendRecord(record, config.storageFile);
        return json(res, 201, {
          success: true,
          receiptId: record.receiptId,
          telegramStatus: "sent",
        });
      } catch (error) {
        const status = error.statusCode || 500;
        if (status >= 500) console.error("Submission processing failed:", error.message);
        return json(res, status, {
          success: false,
          message: status === 500 ? "The server could not save the submission. Please try again later." : error.message,
        });
      }
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      return json(res, 405, { success: false, message: "Method not allowed." });
    }
    const fileName = PUBLIC_FILES.get(url.pathname);
    if (!fileName) return json(res, 404, { success: false, message: "Not found." });
    try {
      const filePath = path.join(ROOT, fileName);
      const contents = await fs.readFile(filePath);
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[path.extname(fileName)] || "application/octet-stream",
        "Content-Length": contents.length,
        "Cache-Control": fileName.endsWith(".html") ? "no-cache" : "public, max-age=3600",
      });
      return req.method === "HEAD" ? res.end() : res.end(contents);
    } catch {
      return json(res, 404, { success: false, message: "Not found." });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(port, "0.0.0.0", () => console.log(`Lecturers guessing game listening on port ${port}`));
}

module.exports = { createServer, validateSubmission, telegramMessage };
