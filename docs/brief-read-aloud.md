# Brief read aloud

Tapping the **Brief** tab reads the brief aloud, in German or English (the business language, the
same language as the summary on screen). It uses the browser's built-in speech
([Web Speech API, `speechSynthesis`](https://developer.mozilla.org/docs/Web/API/SpeechSynthesis)),
so there is no server work, no API key and no cost, and it also works offline.

## What is spoken

1. The summary sentence (`renderBriefSummary`).
2. The names of the products at or below minimum, names only, no quantities. At most 10 names, then
   "And N more." / "Und N weitere."

If nothing needs ordering it says only that. The text is built on the server in
`renderBriefSpeech` (`src/server/messages/brief.ts`) from the `briefText.speech.*` messages, and
the Brief page passes it, with the language tag (`de-DE` or `en-GB`), to `ListenButton`.

## How it behaves

- Browsers only allow speech that follows a tap. The Brief tab starts it from its click handler.
  When the Brief screen is not open yet, the tap is remembered (and an empty utterance unlocks
  speech on iOS), and the screen starts the real reading as soon as it appears.
- After unlocking the device the Brief opens and is read too. Browsers only allow speech on a page
  that has had a tap, and a full page load would lose it, so the PIN screen moves on with
  `router.replace` + `router.refresh()` (the refresh applies the business language) instead of
  reloading, and leaves a short-lived flag in `sessionStorage` that the Brief screen finds when it
  opens. Safari only lets a page speak after speech was started inside a tap or key press, so the PIN
  screen speaks a silent utterance right in the Enter/Unlock handler (`unlockSpeech`), before any
  waiting; later readings on the same page are then allowed. If a browser still refuses, the first touch or key press on the screen starts the reading.
- Tapping the Brief tab again reads it again. Tapping any other tab stops it.
- The **Read aloud / Stop reading** button on the Brief screen always works.
- **Settings → Read aloud** turns tap-to-read off for this device (stored in `localStorage` under
  `pantry.readBrief`, on by default). The button stays.
- If the browser has no speech support, the button is hidden.

## Voices

The voice is chosen by language (`src/client/speech/voice.ts`): an exact match (`de-DE`), then any
voice of that language, preferring voices that run on the device. The voices come from the
operating system or browser, so quality differs per device, and a German voice must be installed
for German to sound German (iOS, Android, macOS and Windows ship one; on Linux it may need
installing). With no matching voice the browser's default voice reads the text.

The Ask tab uses ElevenLabs voices (see [ask-agent.md](ask-agent.md)), so the two sound different.

## Tests

- `tests/unit/brief-speech.test.ts`: spoken text in both languages, the name cap, voice choice.
- `tests/e2e/brief-speech.spec.ts`: with a stubbed `speechSynthesis`, tapping the Brief tab speaks
  the right text and language, a second tap repeats, leaving the tab stops it, and the Settings
  switch turns it off. It also covers reading after unlocking, including a browser that refuses until the first tap.
