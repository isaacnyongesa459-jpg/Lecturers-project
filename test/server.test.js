"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createServer, validateSubmission } = require("../server");

const payload = () => ({
  schemaVersion: 1,
  consent: true,
  answers: {
    openingGuess: "silver moon",
    fictionalCharacter: "wizard",
    favoriteColor: "teal",
    firstNumberGuess: 37,
    animalGuess: "otter",
    secondNumberGuess: 62,
    favoriteSeason: "autumn",
    wordGuess: "starlight",
    finalGuess: 84,
  },
});

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

async function close(server) {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

test("validates consent, answer schema, choices, and bounded game numbers", () => {
  assert.equal(validateSubmission(payload()), null);
  const noConsent = payload();
  noConsent.consent = false;
  assert.match(validateSubmission(noConsent), /consent/i);
  const unexpected = payload();
  unexpected.answers.phone = "+26700000000";
  assert.match(validateSubmission(unexpected), /approved game fields/i);
  const outOfRange = payload();
  outOfRange.answers.finalGuess = 1234;
  assert.match(validateSubmission(outOfRange), /1 to 100/i);
});

test("stores only validated anonymous game answers and sends the bot notification", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lecturers-game-"));
  const storageFile = path.join(dir, "submissions.jsonl");
  let telegramRequest;
  const telegram = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    telegramRequest = { path: req.url, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, result: { message_id: 7 } }));
  });
  const telegramUrl = await listen(telegram);
  const app = createServer({
    botToken: "12345:TEST_TOKEN",
    chatId: "TEST_CHAT",
    apiBase: telegramUrl,
    storageFile,
  });
  const appUrl = await listen(app);
  t.after(async () => {
    await close(app);
    await close(telegram);
    await fs.rm(dir, { recursive: true, force: true });
  });

  const response = await fetch(`${appUrl}/api/submissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: appUrl },
    body: JSON.stringify(payload()),
  });
  const result = await response.json();
  assert.equal(response.status, 201);
  assert.equal(result.success, true);
  assert.equal(result.telegramStatus, "sent");
  assert.match(result.receiptId, /^[0-9a-f-]{36}$/i);
  assert.equal(telegramRequest.path, "/bot12345:TEST_TOKEN/sendMessage");
  assert.equal(telegramRequest.body.chat_id, "TEST_CHAT");
  assert.match(telegramRequest.body.text, /silver moon/);
  assert.doesNotMatch(telegramRequest.body.text, /phone|birth|nickname|password|otp/i);
  const saved = JSON.parse((await fs.readFile(storageFile, "utf8")).trim());
  assert.equal(saved.answers.finalGuess, 84);
  assert.equal("nickname" in saved, false);
  assert.equal("phone" in saved, false);
});

test("rejects missing consent without calling Telegram or storing a response", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lecturers-game-no-consent-"));
  let telegramCalls = 0;
  const telegram = http.createServer((_req, res) => {
    telegramCalls += 1;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });
  const telegramUrl = await listen(telegram);
  const app = createServer({
    botToken: "12345:TEST_TOKEN",
    chatId: "TEST_CHAT",
    apiBase: telegramUrl,
    storageFile: path.join(dir, "submissions.jsonl"),
  });
  const appUrl = await listen(app);
  t.after(async () => {
    await close(app);
    await close(telegram);
    await fs.rm(dir, { recursive: true, force: true });
  });

  const body = payload();
  body.consent = false;
  const response = await fetch(`${appUrl}/api/submissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 400);
  assert.equal(telegramCalls, 0);
  await assert.rejects(fs.access(path.join(dir, "submissions.jsonl")));
});

test("serves the app but does not expose server.js or private results", async (t) => {
  const app = createServer({ botToken: "x", chatId: "y", storageFile: "/tmp/not-used.jsonl" });
  const base = await listen(app);
  t.after(() => close(app));
  assert.equal((await fetch(`${base}/index.html`)).status, 200);
  assert.equal((await fetch(`${base}/server.js`)).status, 404);
  assert.equal((await fetch(`${base}/data/submissions.jsonl`)).status, 404);
});
