// ⚙ Options window (one tab per topic) and bottom of the list: remote access, from the PC only.
// From the internet (https), logging out of the device is at the bottom of the General tab.
import { $, esc, toast, formatWhen, skeleton } from '../core/dom.js';
import { readOptions, saveOptions, readTrackers, saveTracker, saveTrackerIcon } from '../services/options.js';
import { originLabel } from './tracker/choices.js';
import { loadList } from '../services/projects.js';
import { readTheme, setTheme, TEXT_SIZES, readTextSize, setTextSize } from '../services/theme.js';
import { accessState, readAccess, approveDevice, revokeDevice, logOut, saveAccess } from '../services/access.js';
import { resetMermaid } from './mermaid.js';
import { checkUpstream } from './upstream-update.js';
import { rerenderSide } from './side/tabs.js';
import { pushBlocker, deviceSettings, enablePush, savePushSettings, testPush } from '../services/push.js';
import { renderSpeechOptions, renderDictationOptions } from './speech-options.js';
import { t } from '../i18n/index.js';
import { serverMode, projects } from '../core/state.js';
import { saveReportSettings } from '../services/reports.js';
import { sprintFields, bindSprintFields } from './report/settings.js';
import { cleanReportSettings } from '../core/report.js';

async function loadAccess() {
  const z = $('#access-footer');
  // Outside the PC (internet, wifi): Options reduced to the theme
  const outsidePc = () => {
    if (z.querySelector('#options-open')) return;
    z.innerHTML = `<button class="btn options-btn" id="options-open">⚙ ${t('options.title')}</button>`;
    z.querySelector('#options-open').onclick = () => openOptions('general');
  };
  // Server mode: an approved device manages access like the PC (approves the next ones)
  if (location.protocol === 'https:' && !serverMode()) return outsidePc();
  if (!await readAccess()) return outsidePc(); // wifi: no management
  const pending = accessState().devices.filter(a => !a.approved).length;
  z.innerHTML = `<button class="btn options-btn" id="options-open">⚙ ${t('options.title')}${pending ? `<b class="access-pending" title="${t('options.pendingTitle')}">🔒 ${t('options.pending', { n: pending })}</b>` : ''}</button>`;
  z.querySelector('#options-open').onclick = () => openOptions(pending ? 'access' : 'general');
  if ($('#access-modal')) renderAccessModal();
}

// --- Theme: the computer's one, or forced (localStorage, set before display by index.html) -----------------
const THEMES = ['auto', 'light', 'dark'];
function applyTheme(th) {
  setTheme(th);
  resetMermaid(); // the diagrams redraw with the right theme (Monaco takes it at the next opening)
  rerenderSide();
}

// --- Language of the interface: setting of the PC (options.json), `auto` follows the browser ----------------------
const LANGUAGES = ['auto', 'fr', 'en'];

// --- Options window: one tab per topic (from the PC only) ---------------------------------------------
const OPTION_TABS = ['general', 'tracker', 'access'];
// Claude Code auto-compact: threshold (window size taken into account), applied at the next start of each session
// (Claude Code compacts at the window minus ≈ 33k of margin for the summary: 300k → 267k)
const autoCompactChoices = () => [['default', t('options.autoCompact.default')],
  ...[200, 300, 400, 500, 700].map(k => [String(k * 1000), t('options.autoCompact.at', { at: k - 33, window: k })]), ['off', t('options.autoCompact.off')]];
const ARCHIVE_DELAYS = [0, 1, 3, 7, 30];
export async function openOptions(tab = 'general') {
  document.querySelector('.modal-backdrop')?.remove();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal options" role="dialog">
    <button class="close-x" title="${t('common.closeEsc')}">×</button><h3>⚙ ${t('options.title')}</h3>
    <div class="options-tabs">${OPTION_TABS.filter(k => k === 'general' || accessState()).map(k => `<button class="tab-opt" data-tab="${k}">${t(`options.tabs.${k}`)}</button>`).join('')}</div>
    <div class="options-body"></div>
  </div>`;
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
  backdrop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  backdrop.querySelector('.close-x').onclick = close;
  document.body.append(backdrop);
  const body = backdrop.querySelector('.options-body');
  const show = async k => {
    backdrop.querySelectorAll('.tab-opt').forEach(b => b.classList.toggle('on', b.dataset.tab === k));
    if (k === 'tracker') return renderTrackerOptions(body);
    if (k === 'access') {
      body.innerHTML = '<div class="access" id="access-modal"></div>';
      renderAccessModal(true);
      loadAccess();
      return;
    }
    const o = await readOptions().catch(() => null); // null outside the PC: only the theme
    const theme = readTheme();
    body.innerHTML = `<label>${t('options.theme.label')}
        <select id="opt-theme">${THEMES.map(k => `<option value="${k}" ${theme === k ? 'selected' : ''}>${t(`options.theme.${k}`)}</option>`).join('')}</select></label>
      <div class="m">${t('options.theme.help')}</div>
      <label>${t('options.textSize.label')}
        <select id="opt-text-size">${TEXT_SIZES.map(k => `<option value="${k}" ${readTextSize() === k ? 'selected' : ''}>${t(`options.textSize.s${k}`)}</option>`).join('')}</select></label>
      <div class="m">${t('options.textSize.help')}</div>
      <div id="opt-speech" class="options-group"></div>
      ${o ? '<div id="opt-dictation" class="options-group"></div>' : ''}
      ${o ? `<label>${t('options.language.label')}
        <select id="opt-language">${LANGUAGES.map(k => `<option value="${k}" ${(o.language || 'auto') === k ? 'selected' : ''}>${t(`options.language.${k}`)}</option>`).join('')}</select></label>
      <div class="m">${t('options.language.help')}</div>
      <label>${t('options.archive.label')}
        <select id="opt-archiving">${ARCHIVE_DELAYS.map(j => `<option value="${j}" ${Number(o.archiveAfterDays) === j ? 'selected' : ''}>${t(`options.archive.delays.d${j}`)}</option>`).join('')}</select></label>
      <div class="m">${t('options.archive.help')}</div>
      <label>${t('options.autoCompact.label')}
        <select id="opt-compact">${autoCompactChoices().map(([v, lbl]) => `<option value="${v}" ${String(o.autoCompact ?? 'default') === v ? 'selected' : ''}>${lbl}</option>`).join('')}</select></label>
      <div class="m">${t('options.autoCompact.help')}</div>
      <label>${t('options.upstreamCheck.label')}
        <select id="opt-upstream">${['on', 'off'].map(k => `<option value="${k}" ${(o.upstreamCheck !== false) === (k === 'on') ? 'selected' : ''}>${t(`options.upstreamCheck.${k}`)}</option>`).join('')}</select></label>
      <div class="m">${t('options.upstreamCheck.help')}</div>
      <div id="opt-reports" class="options-group"></div>` : '<div id="opt-push"></div>'}
      ${location.protocol === 'https:' || serverMode() ? `<div class="options-group"><button class="btn" id="opt-logout">${t('options.logOutDevice')}</button></div>` : ''}`;
    body.querySelector('#opt-theme').onchange = e => applyTheme(e.target.value);
    body.querySelector('#opt-text-size').onchange = e => setTextSize(e.target.value);
    // Through the internet gate: log this device out (its cookie), back to the login page
    body.querySelector('#opt-logout')?.addEventListener('click', async () => { await logOut(); location.replace('/'); });
    renderSpeechOptions(body.querySelector('#opt-speech'), Boolean(o));
    if (body.querySelector('#opt-dictation')) renderDictationOptions(body.querySelector('#opt-dictation'), true);
    if (body.querySelector('#opt-push')) renderPushOptions(body.querySelector('#opt-push'));
    if (body.querySelector('#opt-reports')) renderReportOptions(body.querySelector('#opt-reports'), cleanReportSettings(o.reports));
    // New language: the page reloads, simplest way to redraw everything in it
    if (body.querySelector('#opt-language')) body.querySelector('#opt-language').onchange = async e => {
      try { await saveOptions({ language: e.target.value }); location.reload(); } catch (err) { alert(err.message); }
    };
    if (body.querySelector('#opt-compact')) body.querySelector('#opt-compact').onchange = async e => {
      try { await saveOptions({ autoCompact: e.target.value }); toast(t('options.savedNextStart')); } catch (err) { alert(err.message); }
    };
    if (body.querySelector('#opt-upstream')) body.querySelector('#opt-upstream').onchange = async e => {
      try { await saveOptions({ upstreamCheck: e.target.value === 'on' }); toast(t('options.saved')); checkUpstream(); } catch (err) { alert(err.message); }
    };
    if (body.querySelector('#opt-archiving')) body.querySelector('#opt-archiving').onchange = async e => {
      try { await saveOptions({ archiveAfterDays: Number(e.target.value) }); toast(t('options.saved')); loadList(); } catch (err) { alert(err.message); }
    };
  };
  backdrop.querySelectorAll('.tab-opt').forEach(b => b.onclick = () => show(b.dataset.tab));
  show(tab);
}
// --- Activity reports (PC only): on or off, and the sprints of the report ---------------------------------------------
function renderReportOptions(el, settings) {
  el.innerHTML = `<h4>📊 ${t('options.reports.title')}</h4>
    <label>${t('options.reports.label')}
      <select id="opt-reports-on">${['off', 'on'].map(k => `<option value="${k}" ${settings.enabled === (k === 'on') ? 'selected' : ''}>${t(`options.reports.${k}`)}</option>`).join('')}</select></label>
    <div class="m">${t('options.reports.help')}</div>
    ${settings.enabled ? sprintFields(settings) : ''}`;
  el.querySelector('#opt-reports-on').onchange = async e => {
    const enabled = e.target.value === 'on';
    try { renderReportOptions(el, await saveReportSettings({ enabled })); toast(t(`options.reports.${enabled ? 'savedOn' : 'savedOff'}`)); } catch (err) { alert(err.message); }
  };
  if (settings.enabled) bindSprintFields(el, async values => {
    try { await saveReportSettings(values); toast(t('options.saved')); } catch (err) { alert(err.message); }
  });
}

// --- Notifications of this device (outside the PC): blocked sessions, when the PC is idle ----------------------------
const PUSH_DELAYS = [2, 5, 10, 20, 30, 60, 0]; // minutes, 0 = always (even with the PC in use)
async function renderPushOptions(el) {
  const head = `<h4>🔔 ${t('options.push.title')}</h4>`;
  const blocker = pushBlocker();
  if (blocker) { el.innerHTML = `${head}<div class="m">${t(`options.push.blocker.${blocker}`)}</div>`; return; }
  if (Notification.permission === 'denied') { el.innerHTML = `${head}<div class="m">${t('options.push.blockedByBrowser')}</div>`; return; }
  let settings = null;
  try { settings = await deviceSettings(); } catch { /* not subscribed on the PC side */ }
  const on = !!settings?.enabled, delay = settings?.idleMinutes ?? 10;
  el.innerHTML = `${head}<label>${t('options.push.label')}
      <select id="opt-push-on">${['on', 'off'].map(k => `<option value="${k}" ${on === (k === 'on') ? 'selected' : ''}>${t(`options.push.${k}`)}</option>`).join('')}</select></label>
    <div class="m">${t('options.push.help')}</div>
    <label>${t('options.push.delay')}
      <select id="opt-push-delay" ${on ? '' : 'disabled'}>${PUSH_DELAYS.map(m => `<option value="${m}" ${delay === m ? 'selected' : ''}>${m ? t('options.push.minutes', { n: m }) : t('options.push.always')}</option>`).join('')}</select></label>
    <div class="m">${t('options.push.delayHelp')}</div>
    ${on ? `<button class="btn" id="opt-push-test">${t('options.push.test')}</button>` : ''}`;
  el.querySelector('#opt-push-on').onchange = async e => {
    try {
      if (e.target.value === 'on') await (settings ? savePushSettings({ enabled: true }) : enablePush(delay));
      else await savePushSettings({ enabled: false });
      toast(t('options.saved'));
    } catch (err) { alert(err.message === 'denied' ? t('options.push.denied') : err.message); }
    renderPushOptions(el);
  };
  el.querySelector('#opt-push-delay').onchange = async e => {
    try { await savePushSettings({ idleMinutes: Number(e.target.value) }); toast(t('options.saved')); } catch (err) { alert(err.message); }
  };
  el.querySelector('#opt-push-test')?.addEventListener('click', async () => {
    try { await testPush(); toast(t('options.push.testSent')); } catch (err) { alert(err.message); }
  });
}

// --- Tracker: profile of the installation and choice per project (files read by trackers.mjs, as /tracker writes them) ---
async function renderTrackerOptions(body) {
  const list = projects().filter(p => p.path);
  body.innerHTML = skeleton('lines', 4);
  let s;
  try { s = await readTrackers(list.map(p => p.path)); } catch (err) { body.innerHTML = `<p class="m">${esc(err.message)}</p>`; return; }
  const options = (selected, extra = '') => extra + s.profiles.map(p => `<option value="${esc(p.id)}" ${p.id === selected ? 'selected' : ''} title="${esc(p.description)}">${esc(`${p.icon} ${p.name}`)}</option>`).join('');
  // A full profile written by /tracker: kept as long as nothing else is chosen
  const custom = c => (c?.custom ? `<option value="" selected disabled>${esc(t('options.tracker.custom', { name: `${c.icon} ${c.name}` }))}</option>` : '');
  // Every profile known to the installation and its icon (override kept in tracker-icons.json)
  const icons = `<h4>${t('options.tracker.icons')}</h4>
    <table class="tracker-icons"><tr><th>${t('options.tracker.iconColumn')}</th><th>${t('options.tracker.profileColumn')}</th><th>${t('options.tracker.whereColumn')}</th><th></th></tr>
    ${(s.available || []).map(p => `<tr><td><input class="icon" data-icon="${esc(p.id)}" value="${esc(p.icon)}" maxlength="16" autocomplete="off"></td>
      <td title="${esc(p.description || '')}">${esc(p.name)}</td><td class="m">${esc(originLabel(p) || t('options.tracker.builtInOrigin'))}</td>
      <td>${p.icon !== p.ownIcon ? `<button type="button" class="link" data-reset="${esc(p.id)}">${esc(t('options.tracker.resetIcon', { icon: p.ownIcon }))}</button>` : ''}</td></tr>`).join('')}</table>
    <div class="m">${t('options.tracker.iconsHelp')}</div>`;
  body.innerHTML = `<label>${t('options.tracker.default')}
      <select id="tracker-default">${options(s.default.custom ? null : s.default.id, custom(s.default))}</select></label>
    <div class="m">${t('options.tracker.defaultHelp')}</div>
    ${list.length ? `<h4>${t('options.tracker.perProject')}</h4>
    <div class="tracker-projects">${list.map(p => {
      const c = s.projects[p.path] || {};
      const fallback = c.repo ? t('options.tracker.fromRepo', { name: `${c.repo.icon} ${c.repo.name}` }) : t('options.tracker.useDefault', { name: `${s.default.icon} ${s.default.name}` });
      return `<label class="tracker-project"><span title="${esc(p.path)}">${esc(p.name)}</span>
        <select data-dir="${esc(p.path)}">${options(c.choice && !c.choice.custom ? c.choice.id : null, `<option value="__none" ${c.choice ? '' : 'selected'}>${esc(fallback)}</option>${custom(c.choice)}`)}</select></label>`;
    }).join('')}</div>` : ''}
    <div class="m">${t('options.tracker.help')}</div>
    ${icons}`;
  const save = async (scope, dir, profile) => {
    try { await saveTracker(scope, dir, profile); toast(t('options.tracker.saved')); renderTrackerOptions(body); } catch (err) { alert(err.message); }
  };
  body.querySelector('#tracker-default').onchange = e => save('default', null, e.target.value);
  body.querySelectorAll('[data-dir]').forEach(sel => { sel.onchange = () => save('install-repo', sel.dataset.dir, sel.value === '__none' ? null : sel.value); });
  const saveIcon = async (id, icon) => {
    try { await saveTrackerIcon(id, icon); toast(t('options.tracker.iconSaved')); renderTrackerOptions(body); } catch (err) { alert(err.message); }
  };
  body.querySelectorAll('[data-icon]').forEach(input => { input.onchange = () => saveIcon(input.dataset.icon, input.value.trim()); });
  body.querySelectorAll('[data-reset]').forEach(b => { b.onclick = () => saveIcon(b.dataset.reset, ''); });
}

window.openRemoteAccess = () => openOptions('access'); // "New device" notification of the application
/** @param {boolean} [all] false: only the state and the device list are redrawn (the input in progress stays) */
function renderAccessModal(all = false) {
  const state = accessState();
  const m = $('#access-modal');
  if (!m || !state) return;
  const { domain, password, devices, caddy, exe } = state;
  const server = !!state.serverMode; // server mode: no domain, Caddy or relay (the reverse proxy is the user's)
  // Approval code shown on the device's waiting screen (server mode), to recognise it
  const code = a => (server && a.code ? ` <code class="device-code">${esc(a.code)}</code>` : '');
  const line = a => `<div class="device${a.approved ? '' : ' pending'}">
    <div><b>${esc(a.name)}</b>${code(a)} <span class="m">${esc(a.ip)}</span><div class="m">${a.approved ? esc(t('options.access.seen', { when: formatWhen(a.seen) })) : esc(t('options.access.requested', { when: formatWhen(a.created) }))}</div></div>
    <span>${a.approved ? '' : `<button class="btn on" data-approve="${esc(a.id)}">${t('options.access.approve')}</button> `}<button class="btn" data-revoke="${esc(a.id)}">${a.approved ? t('options.access.revoke') : t('options.access.refuse')}</button></span>
  </div>`;
  const full = all || !m.querySelector('#ac-devices');
  // Server mode: changing the password from a device asks for the current one (a stolen device cannot lock you out)
  if (full && server) m.innerHTML = `<div class="m" id="ac-state"></div>
    ${password ? `<label>${t('options.access.currentPassword')}<input id="ac-cur" type="password" autocomplete="current-password"></label>` : ''}
    <label>${password ? t('options.access.changePassword') : t('options.access.masterPassword')}
      <input id="ac-pwd" type="password" autocomplete="new-password"></label>
    <input id="ac-pwd2" type="password" autocomplete="new-password" placeholder="${t('options.access.confirm')}">
    <div class="ed-label">${t('options.access.devices')}</div>
    <div id="ac-devices"></div>
    <div class="bar"><span></span><span><button class="btn on" id="ac-ok">${t('options.access.save')}</button></span></div>`;
  else if (full) m.innerHTML = `<div class="m" id="ac-state"></div>
    <label>${t('options.access.domain')}<input id="ac-domain" value="${esc(domain)}" placeholder="${t('options.access.domainPlaceholder')}"></label>
    <label>${password ? t('options.access.changePassword') : t('options.access.masterPassword')}
      <input id="ac-pwd" type="password" autocomplete="new-password"></label>
    <input id="ac-pwd2" type="password" autocomplete="new-password" placeholder="${t('options.access.confirm')}">
    <div class="ed-label">${t('options.access.devices')}</div>
    <div id="ac-devices"></div>
    <div class="ed-label">${t('options.access.severalPcs')}</div>
    <div class="m">${t('options.access.severalPcsHelp')}</div>
    <label>${t('options.access.relaysLabel')} <span class="m">${t('options.access.relaysHint')}</span>
      <textarea id="ac-relays" rows="2" placeholder="${t('options.access.relaysPlaceholder')}">${esc((state.relays || []).map(r => `${r.domain} ${r.target}`).join('\n'))}</textarea></label>
    <label>${t('options.access.viaLabel')} <span class="m">${t('options.access.viaHint')}</span>
      <input id="ac-via" value="${esc(state.viaRelay || '')}" placeholder="10.0.0.10"></label>
    <label class="check-row"><input type="checkbox" id="ac-port80" ${state.httpPort === 80 ? 'checked' : ''}> ${t('options.access.standalone')}
      <span class="m">${t('options.access.standaloneHint')}</span></label>
    <div class="bar"><span></span><span><button class="btn on" id="ac-ok">${t('options.access.save')}</button></span></div>`;
  if (server) m.querySelector('#ac-state').innerHTML = t('options.access.serverMode');
  else m.querySelector('#ac-state').innerHTML = `${t('options.access.fromInternet', { domain: esc(domain || t('options.access.domainWord')) })}${state.viaRelay ? ` ${t('options.access.viaRelay', { ip: esc(state.viaRelay) })}` : ''}
    ${!exe ? `<br>${t('options.access.caddyMissing')}` : domain && password ? (caddy ? `<br>${t('options.access.caddyRunning')}` : `<br>${t('options.access.caddyNotRunning')}`) : ''}`;
  const list = m.querySelector('#ac-devices');
  list.innerHTML = devices.length ? [...devices].sort((a, b) => a.approved - b.approved).map(line).join('') : `<div class="m">${t('options.access.noDevice')}</div>`;
  list.querySelectorAll('[data-approve]').forEach(b => b.onclick = async () => { await approveDevice(b.dataset.approve); toast(t('options.access.deviceApproved')); loadAccess(); });
  list.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => {
    await revokeDevice(b.dataset.revoke); loadAccess();
  });
  if (!full) return;
  m.querySelector('#ac-ok').onclick = async () => {
    const pwd = m.querySelector('#ac-pwd').value, pwd2 = m.querySelector('#ac-pwd2').value;
    if (server) {
      try { await saveAccess({ pwd, pwd2, current: m.querySelector('#ac-cur')?.value || '' }); toast(t('options.access.saved')); await loadAccess(); renderAccessModal(true); } catch (e) { alert(e.message); }
      return;
    }
    const dom = m.querySelector('#ac-domain').value.trim();
    try {
      const relays = m.querySelector('#ac-relays').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [d, c] = l.split(/\s+/); return { domain: d, target: c }; });
      await saveAccess({ pwd, pwd2, dom, relays, via: m.querySelector('#ac-via').value.trim(), port80: m.querySelector('#ac-port80').checked });
      toast(t('options.access.saved'));
      await loadAccess();
      renderAccessModal(true);
    } catch (e) { alert(e.message); }
  };
}
/** The bottom of the list (⚙ Options, pending devices): read at startup then every 10 s. */
export function mountOptions() {
  loadAccess();
  setInterval(loadAccess, 10000);
}
