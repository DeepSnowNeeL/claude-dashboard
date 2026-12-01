// Dictation with Whisper (whisper.cpp, run on this machine: free, offline), the 🎤 of the input
// (spec docs/specs/2026-12-01-dictation.md). Files in DASH_DIR/whisper: the binary (CUDA build when an NVIDIA card
// answers, CPU otherwise) and the large-v3-turbo model.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DASH_DIR, WIN, logError } from '../common.mjs';
import { language } from '../public/i18n/index.js';

const DIR = path.join(DASH_DIR, 'whisper');
const BIN_DIR = path.join(DIR, 'bin');
const RELEASE = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/';
const BUILDS = { 'win32-x64': { cpu: 'whisper-bin-x64.zip', gpu: 'whisper-bin-win-cuda-12.4.0-x64.zip' }, 'linux-x64': { cpu: 'whisper-bin-ubuntu-x64.tar.gz' } };
const MODEL_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin';
const MODEL = path.join(DIR, 'ggml-large-v3-turbo-q5_0.bin');
const INFO = path.join(DIR, 'install.json'); // { gpu }
export const MAX_AUDIO = 30 * 1024 * 1024; // 16 kHz 16-bit mono: about 15 min

let installing = null, installError = null, queue = Promise.resolve();

/** whisper-cli inside the extracted archive (its folder depends on the build). */
function findCli(dir = BIN_DIR) {
  const name = WIN ? 'whisper-cli.exe' : 'whisper-cli';
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of entries) if (e.isFile() && e.name === name) return path.join(dir, e.name);
  for (const e of entries) if (e.isDirectory()) { const f = findCli(path.join(dir, e.name)); if (f) return f; }
  return null;
}

const readInfo = () => { try { return JSON.parse(fs.readFileSync(INFO, 'utf8')); } catch { return {}; } };

/** `{ supported, installed, gpu, installing, error }`: what ⚙ Options shows. */
export function sttStatus() {
  return {
    supported: Boolean(BUILDS[`${process.platform}-${process.arch}`]),
    installed: Boolean(findCli()) && fs.existsSync(MODEL), gpu: Boolean(readInfo().gpu),
    installing: Boolean(installing), error: installError,
  };
}

async function download(url, file) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`${url}: HTTP ${r.status}`);
  const part = `${file}.part`;
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(part));
  fs.renameSync(part, file);
}

const run = (cmd, args, opts = {}) => new Promise((resolve, reject) => {
  const p = spawn(cmd, args, { windowsHide: true, ...opts });
  let out = '', err = '';
  p.stdout?.on('data', d => { out += d; });
  p.stderr?.on('data', d => { err += d; });
  p.on('error', reject);
  p.on('close', code => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(cmd)}: ${err.trim().split('\n').pop() || `code ${code}`}`))));
});

const nvidia = () => run('nvidia-smi', ['-L']).then(() => true, () => false);

/** One second of silence: the first CUDA run compiles the kernels for the card (≈ 30 s), done once at install. */
function silence() {
  const n = 16000, h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + n * 2, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22); h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(n * 2, 40);
  return Buffer.concat([h, Buffer.alloc(n * 2)]);
}

/** Downloads the binary (CUDA build if an NVIDIA card answers) and the model; one install at a time. */
export function installStt() {
  installing ||= (async () => {
    installError = null;
    const builds = BUILDS[`${process.platform}-${process.arch}`];
    if (!builds) throw new Error(`Whisper: no binary for ${process.platform}-${process.arch}`);
    fs.mkdirSync(DIR, { recursive: true });
    if (!findCli()) {
      const gpu = Boolean(builds.gpu) && await nvidia();
      const name = gpu ? builds.gpu : builds.cpu;
      const archive = path.join(DIR, name);
      await download(RELEASE + name, archive);
      fs.mkdirSync(BIN_DIR, { recursive: true });
      // Windows 10+ ships bsdtar, which reads zip too (the Git Bash one may come first in the PATH)
      await run(WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', archive, '-C', BIN_DIR]);
      fs.rmSync(archive, { force: true });
      if (!WIN) fs.chmodSync(findCli(), 0o755);
      fs.writeFileSync(INFO, JSON.stringify({ gpu }));
    }
    if (!fs.existsSync(MODEL)) await download(MODEL_URL, MODEL);
    await transcribe(silence()).catch(() => {});
  })().catch(e => { installError = e.message; logError('stt install', e.message); }).finally(() => { installing = null; });
  return installing;
}

/** Text of a 16 kHz mono WAV; `prompt`: words Whisper should spell right. One transcription at a time. */
export function transcribe(wav, prompt = '') {
  const job = queue.then(async () => {
    const cli = findCli();
    if (!cli || !fs.existsSync(MODEL)) throw new Error('not-installed');
    const file = path.join(os.tmpdir(), `dash-stt-${process.pid}-${Date.now()}.wav`);
    fs.writeFileSync(file, wav);
    try {
      const threads = String(Math.max(1, Math.min(8, Math.floor(os.cpus().length / 2))));
      const args = ['-m', MODEL, '-f', file, '-l', language(), '-nt', '-np', '-t', threads];
      if (prompt) args.push('--prompt', prompt.slice(0, 500));
      const out = await run(cli, args, { cwd: path.dirname(cli) });
      // Whisper writes [Musique], (silence)… on what is not speech
      return out.split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^[[(].*[\])]$/.test(l)).join(' ');
    } finally { fs.rmSync(file, { force: true }); }
  });
  queue = job.catch(() => {});
  return job;
}
