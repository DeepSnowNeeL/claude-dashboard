// Text to speech with Piper (open source neural voices, run on this machine: free, offline), the option of the ▶
// button of Claude's answers when the device voice is not enough (spec docs/specs/2026-12-01-text-to-speech.md).
// Files in DASH_DIR/piper: the standalone binary (last release that has one) and one voice per interface language.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DASH_DIR, WIN, logError } from '../common.mjs';
import { language } from '../public/i18n/index.js';

const DIR = path.join(DASH_DIR, 'piper');
const RELEASE = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/';
const ARCHIVES = {
  'win32-x64': 'piper_windows_amd64.zip', 'linux-x64': 'piper_linux_x86_64.tar.gz', 'linux-arm64': 'piper_linux_aarch64.tar.gz',
  'darwin-x64': 'piper_macos_x64.tar.gz', 'darwin-arm64': 'piper_macos_aarch64.tar.gz',
};
const VOICES = { fr: 'fr/fr_FR/siwis/medium/fr_FR-siwis-medium', en: 'en/en_US/lessac/medium/en_US-lessac-medium' };
const VOICE_URL = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
export const MAX_TEXT = 2000;
const MAX_RUNNING = 2;

const exe = () => path.join(DIR, 'piper', WIN ? 'piper.exe' : 'piper');
const voiceName = () => path.basename(VOICES[language()] || VOICES.en);
const voiceFile = () => path.join(DIR, `${voiceName()}.onnx`);

let installing = null, installError = null, running = 0;

/** `{ installed, voice, installing, error, supported }`: what ⚙ Options shows. */
export function ttsStatus() {
  return {
    supported: Boolean(ARCHIVES[`${process.platform}-${process.arch}`]),
    installed: fs.existsSync(exe()) && fs.existsSync(voiceFile()) && fs.existsSync(`${voiceFile()}.json`),
    voice: voiceName(), installing: Boolean(installing), error: installError,
  };
}

async function download(url, file) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`${url}: HTTP ${r.status}`);
  const part = `${file}.part`;
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(part));
  fs.renameSync(part, file);
}

const run = (cmd, args, opts) => new Promise((resolve, reject) => {
  const p = spawn(cmd, args, { windowsHide: true, ...opts });
  let err = '';
  p.stderr?.on('data', d => { err += d; });
  p.on('error', reject);
  p.on('close', code => (code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)}: ${err.trim() || `code ${code}`}`))));
});

/** Downloads the binary if missing, then the voice of the interface language; one install at a time. */
export function installTts() {
  installing ||= (async () => {
    installError = null;
    fs.mkdirSync(DIR, { recursive: true });
    if (!fs.existsSync(exe())) {
      const name = ARCHIVES[`${process.platform}-${process.arch}`];
      if (!name) throw new Error(`Piper: no binary for ${process.platform}-${process.arch}`);
      const archive = path.join(DIR, name);
      await download(RELEASE + name, archive);
      // Windows 10+ ships bsdtar, which reads zip too (the Git Bash one may come first in the PATH)
      await run(WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', archive, '-C', DIR]);
      fs.rmSync(archive, { force: true });
      if (!WIN) fs.chmodSync(exe(), 0o755);
    }
    const voice = VOICES[language()] || VOICES.en;
    for (const ext of ['', '.json']) if (!fs.existsSync(voiceFile() + ext)) await download(`${VOICE_URL}${voice}.onnx${ext}`, voiceFile() + ext);
    // The voice files now also map diphthongs ("aɪ"), which this binary refuses ("is not a single codepoint") and
    // never produces: dropped from the map
    const config = JSON.parse(fs.readFileSync(`${voiceFile()}.json`, 'utf8'));
    const map = config.phoneme_id_map || {};
    for (const k of Object.keys(map)) if ([...k].length !== 1) delete map[k];
    fs.writeFileSync(`${voiceFile()}.json`, JSON.stringify(config));
  })().catch(e => { installError = e.message; logError('tts install', e.message); }).finally(() => { installing = null; });
  return installing;
}

/** 16-bit mono PCM to a WAV file. */
function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** WAV of `text` read at `rate` (1 = normal); throws `busy` when enough Piper processes already run. */
export async function synthesize(text, rate = 1) {
  if (!ttsStatus().installed) throw new Error('not-installed');
  if (running >= MAX_RUNNING) throw new Error('busy');
  running++;
  try {
    const sampleRate = JSON.parse(fs.readFileSync(`${voiceFile()}.json`, 'utf8')).audio?.sample_rate || 22050;
    const scale = (1 / Math.min(Math.max(Number(rate) || 1, 0.5), 3)).toFixed(2);
    const p = spawn(exe(), ['--model', voiceFile(), '--output_raw', '--length_scale', scale], { cwd: path.dirname(exe()), windowsHide: true });
    const chunks = [];
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.resume();
    const done = new Promise((resolve, reject) => {
      p.on('error', reject);
      p.on('close', code => (code === 0 ? resolve() : reject(new Error(`piper: code ${code}`))));
    });
    // One line = one utterance for Piper: the chunk is read as a whole
    p.stdin.end(String(text).replace(/\s+/g, ' ').trim() + '\n');
    await done;
    return wav(Buffer.concat(chunks), sampleRate);
  } finally { running--; }
}
