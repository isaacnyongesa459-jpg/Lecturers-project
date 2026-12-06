(() => {
  "use strict";

  const STORAGE_KEY = "lecturersProjectAnswers.v1";
  const readState = () => {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return value && typeof value === "object" ? value : {};
    } catch {
      return {};
    }
  };
  const saveState = (patch) => {
    const previous = readState();
    const next = {
      ...previous,
      ...patch,
      answers: { ...(previous.answers || {}), ...(patch.answers || {}) },
      progress: { ...(previous.progress || {}), ...(patch.progress || {}) },
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  };
  const byId = (id) => document.getElementById(id);
  const value = (id) => byId(id).value.trim();
  const show = (text, kind = "") => {
    const message = byId("message");
    if (!message) return;
    message.textContent = text;
    message.className = kind;
    message.setAttribute("role", kind === "error" ? "alert" : "status");
    message.setAttribute("aria-live", "polite");
  };
  const valid = (form) => form.reportValidity();
  const requirePriorAnswers = (required, redirect) => {
    const state = readState();
    if (!required.every((key) => state.answers && state.answers[key])) {
      window.location.replace(redirect);
      return null;
    }
    return state;
  };

  const firstForm = byId("submitForm");
  if (firstForm) {
    firstForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!valid(firstForm)) return;
      saveState({
        nickname: value("name"), // Stored in this browser only; never included in the API request.
        answers: { openingGuess: value("guessedValues") },
      });
      window.location.href = "next.html";
    });
  }

  const secondForm = byId("verifyForm");
  if (secondForm) {
    const state = requirePriorAnswers(["openingGuess"], "index.html");
    if (state) {
      secondForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!valid(secondForm)) return;
        saveState({
          answers: {
            fictionalCharacter: value("bestName"),
            favoriteColor: value("bestColor"),
            firstNumberGuess: Number(value("guessed18Digit")),
          },
          progress: { page2TermsAccepted: byId("acceptTerms").checked },
        });
        window.location.href = "third.html";
      });
    }
  }

  const thirdForm = byId("thirdVerifyForm");
  if (thirdForm) {
    const state = requirePriorAnswers(
      ["openingGuess", "fictionalCharacter", "favoriteColor", "firstNumberGuess"],
      "next.html",
    );
    if (state) {
      thirdForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!valid(thirdForm)) return;
        saveState({
          answers: {
            animalGuess: value("demo20Number"),
            secondNumberGuess: Number(value("guessed4Upto8")),
            favoriteSeason: value("favoriteSeason"),
            wordGuess: value("guessed3Upto4"),
          },
          progress: { page3TermsAccepted: byId("acceptTerms").checked },
        });
        window.location.href = "last.html";
      });
    }
  }

  const finalForm = byId("upto5DigitForm");
  if (finalForm) {
    const state = requirePriorAnswers(
      [
        "openingGuess", "fictionalCharacter", "favoriteColor", "firstNumberGuess",
        "animalGuess", "secondNumberGuess", "favoriteSeason", "wordGuess",
      ],
      "index.html",
    );
    if (state) {
      finalForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!valid(finalForm)) return;

        const button = byId("submitButton");
        button.disabled = true;
        button.textContent = "Sending…";
        show("");

        const submission = {
          schemaVersion: 1,
          consent: byId("finalConsent").checked,
          answers: {
            openingGuess: state.answers.openingGuess,
            fictionalCharacter: state.answers.fictionalCharacter,
            favoriteColor: state.answers.favoriteColor,
            firstNumberGuess: state.answers.firstNumberGuess,
            animalGuess: state.answers.animalGuess,
            secondNumberGuess: state.answers.secondNumberGuess,
            favoriteSeason: state.answers.favoriteSeason,
            wordGuess: state.answers.wordGuess,
            finalGuess: Number(value("upto5kodi")),
          },
        };

        try {
          const response = await fetch("/api/submissions", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify(submission),
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || result.success !== true || !result.receiptId) {
            throw new Error(result.message || "The server did not confirm receipt. Please try again.");
          }
          localStorage.removeItem(STORAGE_KEY);
          finalForm.reset();
          show(`The server received your fictional game answers. Receipt: ${result.receiptId}. Telegram notification: ${result.telegramStatus}.`, "success");
          button.textContent = "Submitted";
        } catch (error) {
          show(error.message || "Could not connect to the server. Your answers are still saved in this browser so you can retry.", "error");
          button.disabled = false;
          button.textContent = "Submit game answers";
        }
      });
    }
  }
})();
