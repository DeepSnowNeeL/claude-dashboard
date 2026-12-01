// Dictation with Whisper (server/stt.mjs): state and transcription from everywhere, install from the PC only
// (server.mjs and server/remote.mjs refuse /api/stt/install from elsewhere).
import { sendJson, readBinary } from '../../common.mjs';
import { sttStatus, installStt, transcribe, MAX_AUDIO } from '../stt.mjs';
import { t } from '../../public/i18n/index.js';

export default {
  'GET /api/stt': async (req, res) => sendJson(res, 200, sttStatus()),
  'POST /api/stt/install': async (req, res) => {
    if (!sttStatus().supported) return sendJson(res, 400, { error: t('server.errors.sttUnsupported') });
    installStt(); // long (≈ 600 MB to 1.3 GB): the page polls GET /api/stt
    sendJson(res, 202, sttStatus());
  },
  'POST /api/stt': async (req, res, { url }) => {
    let wav;
    try { wav = await readBinary(req, MAX_AUDIO); } catch (e) { return sendJson(res, 413, { error: e.message }); }
    if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF') return sendJson(res, 400, { error: t('server.errors.sttNotWav') });
    try { sendJson(res, 200, { text: await transcribe(wav, url.searchParams.get('prompt') || '') }); }
    catch (e) { sendJson(res, e.message === 'not-installed' ? 409 : 500, { error: e.message === 'not-installed' ? t('server.errors.sttNotInstalled') : e.message }); }
  },
};
