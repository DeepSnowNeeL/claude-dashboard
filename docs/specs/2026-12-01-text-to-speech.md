# Text to speech of Claude's answers

## Why

From the phone, listen to a Claude answer instead of reading it, at no cost: no paid API. The voice must stay
decent.

## What

- A ▶ button next to ⧉ on each Claude answer (`ev.t === 'text'`); ■ while it is read. One reading at a time: ▶
  elsewhere stops the previous one.
- The block being read is highlighted; a reading bar sits above the input (`🔊 Reading · paragraph n/N`, ⏸ / ▶, ■),
  visible while scrolling.
- What is read: the rendered text of each top-level block (paragraph, heading, list item, quote, table cell row);
  a code block becomes "code block", a path (`a/b/c.mjs`) its file name, a link its text. Long blocks are split into
  sentences under ~200 characters (Chrome cuts long utterances, the highlight stays on the block).
- ⚙ Options → General, section 🔊 Text to speech, everywhere (PC and phone), stored per device in `localStorage`
  (`dash-tts`: `{ engine, voice, rate }`): engine (phone voice / Piper on the PC), voice (the device's voices for the
  interface language), speed 0.7× to 1.8×, ▶ Test. With Piper: its state; on the PC, an "Install Piper" button.

## Engines

- **Device voice** (default): `speechSynthesis`, one `SpeechSynthesisUtterance` per chunk, `lang` = interface
  language, chosen voice if still present, otherwise the best one of the language (local and "enhanced/premium/
  natural/Google" names first). Stops when the screen locks on iOS: accepted.
- **Piper** (option): open source neural TTS run by the page server (`server/tts.mjs`), files in `DASH_DIR/piper`:
  binary release `2023.11.14-2` of rhasspy/piper (last standalone binary), voice `fr_FR-siwis-medium` or
  `en_US-lessac-medium` from the interface language (Hugging Face `rhasspy/piper-voices`). One WAV per chunk
  (`--output_raw`, WAV header added, speed by `--length_scale = 1 / rate`), the next chunk fetched while the current
  one plays, played in the same `<audio>` element; Media Session metadata and actions so it goes on screen locked.

## Routes (page server)

- `GET /api/tts`: `{ installed, voice, installing, error }` (from everywhere, reveals nothing).
- `POST /api/tts` `{ text, rate }` → `audio/wav` (from everywhere: the phone uses it). Text capped at 2,000
  characters, at most 2 Piper processes at once.
- `POST /api/tts/install`: PC only (added to the PC-only lists of `server.mjs` and `server/remote.mjs`). Downloads
  the archive (extracted with `tar`), then the voice of the current language; idempotent.

## Non-goals

No paid API, no voice cloning, no automatic reading of new answers, no reading of user messages or cards.
