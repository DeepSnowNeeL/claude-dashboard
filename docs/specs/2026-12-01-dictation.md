# Dictation (speech to text) on the PC

## Why

Long messages to a session are faster said than typed. On the phone the keyboard's own dictation is enough; on the PC
nothing exists, and the browser's `SpeechRecognition` is missing from Electron (and from the wifi page over http).
Free, accurate: a few seconds of waiting are fine.

## What

- 🎤 right left of Send (`#dictation`, its own slot, `#actions` is redrawn often), and Ctrl+Shift+Space: starts the
  recording; a pill `● 0:42` with the microphone level, ■ (or the shortcut again) ends it, ✕ (or Escape) cancels.
- Then `Transcription of 0:42…`; typing goes on meanwhile. The text is inserted at the cursor of the input (a space
  added when glued to a word), selected so it can be spotted, never sent by itself. If another session is displayed
  by then, it goes at the end of the draft of the session it was started in (toast).
- Hidden under 900 px (the phone keyboard dictates) and where `getUserMedia` does not exist (http outside
  localhost).
- ⚙ Options → General, section 🎤 Dictation (PC only): microphone (`dash-stt` in `localStorage`), Whisper's state, an
  "Install Whisper" button. Clicking 🎤 before the install opens these options.

## Engine

whisper.cpp release `b5907` run by the page server (`server/stt.mjs`), files in `DASH_DIR/whisper`: model
`ggml-large-v3-turbo-q5_0.bin` (574 MB). Windows x64: the CUDA 12.4 build when `nvidia-smi` answers (measured on an
RTX 5080: 63 s of speech in 1.4 s, about 30 s the very first time while the driver compiles the kernels, done right
after the install on a second of silence), the CPU build otherwise (15 s for the same 63 s on a Ryzen 9800X3D). Linux
x64: the CPU build. Elsewhere: unsupported.

The page records 16 kHz mono PCM (AudioContext at 16 kHz, AudioWorklet), builds a WAV and posts it raw. `whisper-cli
-l <interface language> -nt -np --prompt <vocabulary>`; vocabulary: commit, push, merge request, worktree, Claude, the
project name and the session title. One transcription at a time (queue). Bracketed lines (`[Musique]`) dropped.

## Routes (page server)

- `GET /api/stt`: `{ supported, installed, gpu, installing, error }`.
- `POST /api/stt?prompt=…`: raw WAV body (`x-dash: 1`), at most 30 MB (≈ 15 min) → `{ text }`.
- `POST /api/stt/install`: PC only.
