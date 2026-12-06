# Lecturers Project — fictional guessing game

This four-page project is a small learning exercise for HTML form validation, JavaScript, `localStorage`, Node.js HTTP handling, JSON, and the Telegram Bot API. It is deliberately a **fictional guessing game**, not a verification form. It does not ask for phone numbers, dates of birth, passwords, PINs, one-time verification codes, account numbers, or other real credentials. Do not add those fields.

The nickname is kept only in the participant's browser and is never included in the submission. The server accepts only the explicitly listed game answers, requires final consent, stores the validated anonymous game answers in `data/submissions.jsonl`, and sends those answers (without the nickname or IP address) to the configured Telegram chat. The local JSONL file is private and ignored by Git. On Render's ordinary ephemeral filesystem, it is not durable across restarts; use a managed database and a retention policy before treating the project as a production survey.

## Run locally

1. Install Node.js 20.6 or newer.
2. Copy `.env.example` to `.env` and fill in `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. Keep `.env` private and never put secrets in HTML, `app.js`, a screenshot, or GitHub.
3. In Telegram, create a bot using the official BotFather, start a private conversation with it (or add it to a private group), and set the chat ID for that destination. Grant the bot only the access it needs. Do not publish the token.
4. Run `npm start`, then open `http://localhost:3000`.
5. Run automated checks with `npm test`. The test suite uses a local mock Telegram endpoint; it does not send messages to a real Telegram account.

For local UI testing before configuring a bot, the pages and `/healthz` still work, but the final submission endpoint returns a configuration error rather than pretending Telegram accepted the message.

## Render deployment

The repository includes a `render.yaml` Blueprint. Create a Render Blueprint from the repository, review the service settings, and supply `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` as secret environment variables when prompted. Alternatively, create a Node Web Service manually and use `npm install` as the build command and `npm start` as the start command. Render supplies `PORT`; the server listens on it. Check `/healthz` after deployment. Do not commit `.env`. The default `data/submissions.jsonl` location is ephemeral on standard instances. Configure a durable database before relying on historical results; do not expose the JSONL file as a public route.

## How the integration works

1. **HTML form and browser validation:** Each page uses required fields, constrained choices or ranges, and `form.reportValidity()`. Every page must be completed in sequence. Terms checkboxes start unchecked.
2. **`localStorage`:** `app.js` merges each step into one versioned object so later steps do not overwrite earlier answers. This is browser-side convenience, not secure storage. The nickname is stored locally only and is omitted from the POST body. The saved game data is cleared only after the server confirms receipt.
3. **Fetch request:** The final page sends `POST /api/submissions` to the same origin with `Content-Type: application/json`. `fetch()` returns a Promise for the HTTP response; `response.ok` and the JSON `success`/`receiptId` fields determine whether the page may show success. A network error, invalid response, missing consent, or server error is shown as a failure so the participant can retry.
4. **HTTP and JSON:** HTTP carries a method, route, headers, status code, and body. JSON encodes the version, explicit consent, and allow-listed fictional answers. The Node server checks the content type, size, origin, consent, exact schema, allowed choices, and number ranges. It does not trust browser validation alone.
5. **Node.js and Telegram:** `server.js` validates and records only the approved answers, then makes a server-to-server HTTPS request to Telegram's `sendMessage` Bot API. The bot token and destination chat ID are read from server environment variables, never sent to the browser. Telegram's JSON response is checked before the app reports both server receipt and successful notification.
6. **Troubleshooting:** A `400` means a consent or field validation issue; `413` means the request is too large; `429` means the rate limit was reached; `503` means Telegram variables or token format are invalid; `502` means Telegram rejected or did not complete the request. Verify the bot token and chat ID in the hosting environment, confirm the bot can message that chat, and inspect Render logs. Never paste a real token into a public issue or frontend code.

## Privacy and consent

Read [terms.pdf](terms.pdf) before submitting. Participants can decline by leaving the final consent box unticked. The server rejects submissions without consent and records no nickname, phone number, date of birth, IP address, password, PIN, or verification code. Telegram messages contain only the bounded fictional game answers. Set a retention period and delete test data when it is no longer needed. Before using this with real participants, adapt the terms to the applicable school and local privacy requirements and obtain the required approvals.
