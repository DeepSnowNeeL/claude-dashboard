// Installation settings visible from the page: local network, interface language, news from GitHub.
import fs from 'node:fs';
import path from 'node:path';
import { engineHeaders, notifyChange } from '../engine-client.mjs';
import { cleanQuickReplies } from '../../public/core/quick-replies.js';
import { PAGE_PORT, ENGINE_PORT, DASH_DIR, LANGUAGE_SETTINGS, SERVER_MODE, sendJson, readBody, languageSetting, applyLanguage } from '../../common.mjs';
import { LAN, lanAddresses } from '../network.mjs';
import { upstreamStatus } from '../upstream.mjs';
import { t } from '../../public/i18n/index.js';

const OPTIONS_FILE = path.join(DASH_DIR, 'options.json');
const QUICK_REPLIES_FILE = path.join(DASH_DIR, 'quick-replies.json');

export default {
  // Quick replies under the input, from everywhere (the phone edits them too). No file: `null`, the page shows its
  // default ones; PUT `null` deletes the file (back to the defaults).
  '* /api/quick-replies': async (req, res) => {
    if (req.method === 'PUT') {
      let body;
      try { body = JSON.parse(await readBody(req)); } catch { return sendJson(res, 400, { error: t('server.errors.invalidJson') }); }
      if (body === null) fs.rmSync(QUICK_REPLIES_FILE, { force: true });
      else {
        fs.mkdirSync(path.dirname(QUICK_REPLIES_FILE), { recursive: true });
        fs.writeFileSync(QUICK_REPLIES_FILE, JSON.stringify(cleanQuickReplies(body), null, 2));
      }
      notifyChange();
      return sendJson(res, 200, { ok: true });
    }
    let list = null;
    try { list = cleanQuickReplies(JSON.parse(fs.readFileSync(QUICK_REPLIES_FILE, 'utf8'))); } catch { /* no file: defaults */ }
    return sendJson(res, 200, { list });
  },
  '* /api/network': async (req, res) => sendJson(res, 200, { lan: LAN, addresses: LAN ? lanAddresses().map(a => `http://${a}:${PAGE_PORT}`) : [] }),
  // Language setting (auto, fr, en) and server mode: read by the page and the login page, from everywhere (it reveals nothing)
  'GET /api/language': async (req, res) => sendJson(res, 200, { setting: languageSetting(), serverMode: SERVER_MODE }),
  // News on the public GitHub repository not in this checkout yet (from everywhere: it reveals nothing private)
  'GET /api/upstream': async (req, res) => sendJson(res, 200, await upstreamStatus()),
  // Saving the options (PC only, server.mjs refuses the others): the language is written here, the rest of the options
  // belong to the engine, which reads the file again before writing it (the language is kept)
  'POST /api/options': async (req, res) => {
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return sendJson(res, 400, { error: t('server.errors.invalidJson') }); }
    if (!body || typeof body !== 'object') return sendJson(res, 400, { error: t('server.errors.invalidJson') });
    if ('language' in body && !LANGUAGE_SETTINGS.includes(body.language)) return sendJson(res, 400, { error: t('server.errors.invalidLanguage') });
    // Language and GitHub check belong to the page server: written here (the engine keeps them when it writes)
    if ('language' in body || 'upstreamCheck' in body) {
      let options = {};
      try { options = JSON.parse(fs.readFileSync(OPTIONS_FILE, 'utf8')); } catch { /* no file yet */ }
      if ('language' in body) options.language = body.language;
      if ('upstreamCheck' in body) options.upstreamCheck = body.upstreamCheck !== false;
      fs.mkdirSync(path.dirname(OPTIONS_FILE), { recursive: true });
      fs.writeFileSync(OPTIONS_FILE, JSON.stringify(options, null, 2));
      applyLanguage();
    }
    let r;
    try {
      r = await fetch(`http://127.0.0.1:${ENGINE_PORT}/api/options`, { method: 'POST', headers: engineHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
    } catch (e) { return sendJson(res, 502, { error: t('server.errors.engineUnreachable', { message: e.message }) }); }
    const options = await r.json().catch(() => ({}));
    applyLanguage();
    return sendJson(res, r.status, r.ok ? { ...options, language: languageSetting() } : options);
  },
};
