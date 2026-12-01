// Text to speech with Piper (server/tts.mjs): state and audio from everywhere (the phone reads with it), install from
// the PC only (server.mjs and server/remote.mjs refuse /api/tts/install from elsewhere).
import { sendJson, readBody } from '../../common.mjs';
import { ttsStatus, installTts, synthesize, MAX_TEXT } from '../tts.mjs';
import { t } from '../../public/i18n/index.js';

export default {
  'GET /api/tts': async (req, res) => sendJson(res, 200, ttsStatus()),
  'POST /api/tts/install': async (req, res) => {
    if (!ttsStatus().supported) return sendJson(res, 400, { error: t('server.errors.ttsUnsupported') });
    installTts(); // long (≈ 80 MB): the page polls GET /api/tts
    sendJson(res, 202, ttsStatus());
  },
  'POST /api/tts': async (req, res) => {
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return sendJson(res, 400, { error: t('server.errors.invalidJson') }); }
    const text = String(body?.text || '').slice(0, MAX_TEXT);
    if (!text.trim()) return sendJson(res, 400, { error: t('server.errors.ttsEmpty') });
    try {
      const audio = await synthesize(text, body.rate);
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': audio.length, 'Cache-Control': 'no-store' });
      res.end(audio);
    } catch (e) {
      if (e.message === 'not-installed') return sendJson(res, 409, { error: t('server.errors.ttsNotInstalled') });
      if (e.message === 'busy') return sendJson(res, 429, { error: t('server.errors.ttsBusy') });
      sendJson(res, 500, { error: e.message });
    }
  },
};
