# Project Terms and Privacy Notice

**Project:** Lecturers Project — fictional guessing game

**Purpose:** Demonstrate HTML form validation, JavaScript, browser storage, HTTP/JSON communication, Node.js, and a third-party API.

## What participants enter

The pages ask for made-up word or phrase guesses, a favorite color, selections from fictional character and imaginary-animal lists, a season, and small game-number guesses from 1 to 100. Use fictional answers only. The nickname on the first page is held in that browser only and is not sent to the server.

## Do not submit private or real-world secrets

This is not an account, identity, banking, phone, or security verification form. Do not enter a real full name, phone number, birth date, email address, password, account number, PIN, one-time password, verification code, or any other sensitive personal information. The project does not request or accept those fields.

## Consent and sharing

The final consent box is optional and starts unchecked. If it remains unchecked, the server will reject the submission. If a participant affirmatively consents, the bounded fictional answers are sent to the project server and forwarded to the configured Telegram bot chat for the academic demonstration. The nickname and IP address are not included in the submission or Telegram message. The server rejects fields that are not part of the approved game-answer schema.

## Storage and retention

The browser temporarily stores the nickname and answers in `localStorage` so the multi-page exercise can work. After the server confirms a successful submission, that browser-side draft is cleared. The server appends the anonymous game answers and a receipt timestamp/ID to a private JSONL data file. Telegram retains a copy of the notification according to Telegram's own service and chat settings. The project owner should limit access, establish a retention period, and delete the local file and Telegram messages when no longer needed. A standard Render filesystem may be ephemeral; do not rely on it as durable storage.

## Voluntary participation

Participation is optional. A participant can stop before the final page or decline the final consent checkbox. This is a classroom demonstration and must not be used to collect authentication factors or real participant secrets.

## Questions and project contact

Before using this notice with real participants, the course project owner should add a suitable contact address, set an approved retention period, and obtain any required school or local privacy approvals.
