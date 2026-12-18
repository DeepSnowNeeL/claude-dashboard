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
import { renderQuickRepliesOptions } from './quick-replies-options.js';
import { optRow, optCluster, selectOf, segmented, bindSegmented, toggle, bindToggle } from './options-row.js';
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
    z.querySelector('#options-open').onclick = () => openOptions('display');
  };
  // Server mode: an approved device manages access like the PC (approves the next ones)
  if (location.protocol === 'https:' && !serverMode()) return outsidePc();
  if (!await readAccess()) return outsidePc(); // wifi: no management
  const pending = accessState().devices.filter(a => !a.approved).length;
  z.innerHTML = `<button class="btn options-btn" id="options-open">⚙ ${t('options.title')}${pending ? `<b class="access-pending" title="${t('options.pendingTitle')}">🔒 ${t('options.pending', { n: pending })}</b>` : ''}</button>`;
  z.querySelector('#options-open').onclick = () => openOptions(pending ? 'access' : 'display');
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

// --- Options window: navigation on the left (Interface, then what runs on the PC), one page per topic on the right ---
// Each setting is a row: label and help on the left, the control on the right (`optRow` of options-row.js).
const ARCHIVE_DELAYS = [0, 1, 3, 7, 30];
// Claude Code auto-compact: threshold (window size taken into account), applied at the next start of each session
// (Claude Code compacts at the window minus ≈ 33k of margin for the summary: 300k → 267k)
const autoCompactChoices = () => [['default', t('options.autoCompact.default')],
  ...[200, 300, 400, 500, 700].map(k => [String(k * 1000), t('options.autoCompact.at', { at: k - 33, window: k })]), ['off', t('options.autoCompact.off')]];
const OLD_TABS = { general: 'display' }; // tab name of the former window, still accepted

/** `focus`: what to put the cursor on in the page (Quick replies: index of a button, or 'new' for a new one). */
export async function openOptions(tab = 'display', focus) {
  document.querySelector('.modal-backdrop')?.remove();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal options" role="dialog" aria-label="${t('options.title')}">${skeleton('lines', 6)}</div>`;
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
  backdrop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  document.body.append(backdrop);
  const o = await readOptions().catch(() => null); // null outside the PC: the Interface pages only
  const pending = accessState()?.devices?.filter(a => !a.approved).length || 0;
  const pages = {
    interface: ['display', 'replies', 'voice', ...(o ? [] : ['notifications'])],
    install: o ? ['sessions', 'tracker', 'reports', 'updates', ...(accessState() ? ['access'] : [])] : [],
  };
  const all = [...pages.interface, ...pages.install];
  const navButton = k => `<button type="button" data-page="${k}">${t(`options.pages.${k}.title`)}${k === 'access' && pending ? `<span class="opt-count" title="${t('options.pendingTitle')}">${pending}</span>` : ''}</button>`;
  backdrop.querySelector('.modal').innerHTML = `<nav class="opt-nav">
      <h3>${t('options.title')}</h3>
      ${Object.entries(pages).filter(([, l]) => l.length).map(([g, l]) => `<div class="opt-group">${t(`options.nav.${g}`)}</div>${l.map(navButton).join('')}`).join('')}
      <span class="opt-spacer"></span>
      ${location.protocol === 'https:' || serverMode() ? `<button type="button" class="btn opt-logout" id="opt-logout">${t('options.logOutDevice')}</button>` : ''}
      <div class="opt-foot">${t('options.autoSave')}</div>
    </nav>
    <section class="opt-main">
      <header class="opt-head"><div><h4 id="opt-title"></h4><p id="opt-desc"></p></div><button class="close-x" title="${t('common.closeEsc')}">×</button></header>
      <div class="opt-body options-body"></div>
    </section>`;
  backdrop.querySelector('.close-x').onclick = close;
  backdrop.querySelector('#opt-logout')?.addEventListener('click', async () => { await logOut(); location.replace('/'); });
  const body = backdrop.querySelector('.opt-body');
  const show = k => {
    if (!all.includes(k)) k = all[0];
    backdrop.querySelectorAll('.opt-nav [data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === k));
    backdrop.querySelector('#opt-title').textContent = t(`options.pages.${k}.title`);
    backdrop.querySelector('#opt-desc').textContent = t(`options.pages.${k}.desc`);
    body.scrollTop = 0;
    renderPage(k, body, o, k === wanted ? focus : undefined);
  };
  backdrop.querySelectorAll('.opt-nav [data-page]').forEach(b => b.onclick = () => show(b.dataset.page));
  const wanted = OLD_TABS[tab] || tab;
  show(wanted);
}

function renderPage(k, body, o, focus) {
  if (k === 'replies') return renderQuickRepliesOptions(body, focus);
  if (k === 'tracker') return renderTrackerOptions(body);
  if (k === 'notifications') return renderPushOptions(body);
  if (k === 'reports') return renderReportOptions(body, cleanReportSettings(o.reports));
  if (k === 'access') {
    body.innerHTML = '<div class="access" id="access-modal"></div>';
    renderAccessModal(true);
    loadAccess();
    return;
  }
  if (k === 'voice') {
    body.innerHTML = `<div id="opt-speech" class="opt-cluster"></div>${o ? '<div id="opt-dictation" class="opt-cluster"></div>' : ''}`;
    renderSpeechOptions(body.querySelector('#opt-speech'), Boolean(o));
    if (o) renderDictationOptions(body.querySelector('#opt-dictation'), true);
    return;
  }
  const saved = (save, message = 'options.saved', then) => async e => {
    try { await save(e.target.value); toast(t(message)); then?.(); } catch (err) { alert(err.message); }
  };
  if (k === 'display') {
    body.innerHTML = `<div class="opt-cluster">
      ${optRow({ label: t('options.theme.label'), scope: 'browser', help: t('options.theme.help'), control: segmented('opt-theme', THEMES.map(v => [v, t(`options.theme.short.${v}`)]), readTheme()) })}
      ${optRow({ label: t('options.textSize.label'), scope: 'browser', help: t('options.textSize.help'), control: segmented('opt-text-size', TEXT_SIZES.map(v => [v, `${v} %`]), readTextSize()) })}
      ${o ? optRow({ label: t('options.language.label'), scope: 'pc', help: t('options.language.help'), control: selectOf('opt-language', LANGUAGES.map(v => [v, t(`options.language.${v}`)]), o.language || 'auto') }) : ''}
    </div>`;
    bindSegmented(body.querySelector('#opt-theme'), applyTheme);
    bindSegmented(body.querySelector('#opt-text-size'), setTextSize);
    // New language: the page reloads, simplest way to redraw everything in it
    if (o) body.querySelector('#opt-language').onchange = async e => {
      try { await saveOptions({ language: e.target.value }); location.reload(); } catch (err) { alert(err.message); }
    };
    return;
  }
  if (k === 'sessions') {
    body.innerHTML = `<div class="opt-cluster">
      ${optRow({ label: t('options.archive.label'), help: t('options.archive.help'), control: selectOf('opt-archiving', ARCHIVE_DELAYS.map(j => [j, t(`options.archive.delays.d${j}`)]), Number(o.archiveAfterDays)) })}
      ${optRow({ label: t('options.autoCompact.label'), help: t('options.autoCompact.help'), control: selectOf('opt-compact', autoCompactChoices(), o.autoCompact ?? 'default') })}
    </div>`;
    body.querySelector('#opt-archiving').onchange = saved(v => saveOptions({ archiveAfterDays: Number(v) }), 'options.saved', loadList);
    body.querySelector('#opt-compact').onchange = saved(v => saveOptions({ autoCompact: v }), 'options.savedNextStart');
    return;
  }
  if (k === 'updates') {
    body.innerHTML = `<div class="opt-cluster">${optRow({ label: t('options.upstreamCheck.label'), help: t('options.upstreamCheck.help'), control: toggle('opt-upstream', o.upstreamCheck !== false) })}</div>`;
    bindToggle(body.querySelector('#opt-upstream'), async on => { await saveOptions({ upstreamCheck: on }); toast(t('options.saved')); checkUpstream(); });
  }
}
// --- Activity reports (PC only): on or off, and the sprints of the report ---------------------------------------------
function renderReportOptions(el, settings) {
  el.innerHTML = `<div class="opt-cluster">${optRow({ label: t('options.reports.enable'), help: t('options.reports.help'), control: toggle('opt-reports-on', settings.enabled) })}</div>
    ${settings.enabled ? `${optCluster(t('options.reports.sprints'))}<div class="opt-cluster opt-fields">${sprintFields(settings)}</div>` : ''}`;
  bindToggle(el.querySelector('#opt-reports-on'), async enabled => {
    const next = await saveReportSettings({ enabled });
    toast(t(`options.reports.${enabled ? 'savedOn' : 'savedOff'}`));
    renderReportOptions(el, next);
  });
  if (settings.enabled) bindSprintFields(el, async values => {
    try { await saveReportSettings(values); toast(t('options.saved')); } catch (err) { alert(err.message); }
  });
}

// --- Notifications of this device (outside the PC): blocked sessions, when the PC is idle ----------------------------
const PUSH_DELAYS = [2, 5, 10, 20, 30, 60, 0]; // minutes, 0 = always (even with the PC in use)
async function renderPushOptions(el) {
  const blocker = pushBlocker();
  if (blocker) { el.innerHTML = `<p class="opt-note">${t(`options.push.blocker.${blocker}`)}</p>`; return; }
  if (Notification.permission === 'denied') { el.innerHTML = `<p class="opt-note">${t('options.push.blockedByBrowser')}</p>`; return; }
  let settings = null;
  try { settings = await deviceSettings(); } catch { /* not subscribed on the PC side */ }
  const on = !!settings?.enabled, delay = settings?.idleMinutes ?? 10;
  el.innerHTML = `<div class="opt-cluster">
    ${optRow({ label: t('options.push.label'), help: t('options.push.help'), control: selectOf('opt-push-on', ['on', 'off'].map(k => [k, t(`options.push.${k}`)]), on ? 'on' : 'off') })}
    ${optRow({ label: t('options.push.delay'), help: t('options.push.delayHelp'), control: selectOf('opt-push-delay', PUSH_DELAYS.map(m => [m, m ? t('options.push.minutes', { n: m }) : t('options.push.always')]), delay, on ? '' : 'disabled') })}
    ${on ? optRow({ label: t('options.push.test'), control: `<button class="btn" id="opt-push-test">${t('options.push.testButton')}</button>` }) : ''}
    </div>`;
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
  const icons = `${optCluster(t('options.tracker.icons'))}
    <table class="tracker-icons"><tr><th>${t('options.tracker.iconColumn')}</th><th>${t('options.tracker.profileColumn')}</th><th>${t('options.tracker.whereColumn')}</th><th></th></tr>
    ${(s.available || []).map(p => `<tr><td><input class="icon" data-icon="${esc(p.id)}" value="${esc(p.icon)}" maxlength="16" autocomplete="off"></td>
      <td title="${esc(p.description || '')}">${esc(p.name)}</td><td class="m">${esc(originLabel(p) || t('options.tracker.builtInOrigin'))}</td>
      <td>${p.icon !== p.ownIcon ? `<button type="button" class="link" data-reset="${esc(p.id)}">${esc(t('options.tracker.resetIcon', { icon: p.ownIcon }))}</button>` : ''}</td></tr>`).join('')}</table>
    <div class="m">${t('options.tracker.iconsHelp')}</div>`;
  body.innerHTML = `<div class="opt-cluster">${optRow({ label: t('options.tracker.default'), help: t('options.tracker.defaultHelp'), control: `<select id="tracker-default">${options(s.default.custom ? null : s.default.id, custom(s.default))}</select>` })}</div>
    ${list.length ? `${optCluster(t('options.tracker.perProject'))}<p class="opt-note">${t('options.tracker.help')}</p>
    <div class="opt-cluster">${list.map(p => {
      const c = s.projects[p.path] || {};
      const fallback = c.repo ? t('options.tracker.fromRepo', { name: `${c.repo.icon} ${c.repo.name}` }) : t('options.tracker.useDefault', { name: `${s.default.icon} ${s.default.name}` });
      return optRow({ label: p.name, help: esc(p.path), control: `<select data-dir="${esc(p.path)}">${options(c.choice && !c.choice.custom ? c.choice.id : null, `<option value="__none" ${c.choice ? '' : 'selected'}>${esc(fallback)}</option>${custom(c.choice)}`)}</select>` });
    }).join('')}</div>` : ''}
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
  const server = !!state.serverMode; // server mode: no domain nor Caddy (the reverse proxy is the user's)
  // Approval code shown on the device's waiting screen (server mode), to recognise it
  const code = a => (server && a.code ? ` <code class="device-code">${esc(a.code)}</code>` : '');
  const line = a => `<div class="device${a.approved ? '' : ' pending'}">
    <div><b>${esc(a.name)}</b>${code(a)} <span class="m">${esc(a.ip)}</span><div class="m">${a.approved ? esc(t('options.access.seen', { when: formatWhen(a.seen) })) : esc(t('options.access.requested', { when: formatWhen(a.created) }))}</div></div>
    <span>${a.approved ? '' : `<button class="btn on" data-approve="${esc(a.id)}">${t('options.access.approve')}</button> `}<button class="btn" data-revoke="${esc(a.id)}">${a.approved ? t('options.access.revoke') : t('options.access.refuse')}</button></span>
  </div>`;
  const full = all || !m.querySelector('#ac-devices');
  // Server mode: changing the password from a device asks for the current one (a stolen device cannot lock you out)
  // Devices first (what is waiting for an answer), then the configuration, saved by its button
  const passwords = `<span class="opt-stack">${server && password ? `<input id="ac-cur" type="password" autocomplete="current-password" placeholder="${t('options.access.currentPassword')}">` : ''}
    <input id="ac-pwd" type="password" autocomplete="new-password"><input id="ac-pwd2" type="password" autocomplete="new-password" placeholder="${t('options.access.confirm')}"></span>`;
  if (full) m.innerHTML = `<p class="opt-note" id="ac-state"></p>
    ${optCluster(t('options.access.devices'))}<div id="ac-devices"></div>
    ${optCluster(t('options.access.config'))}<div class="opt-cluster">
      ${server ? '' : optRow({ label: t('options.access.domain'), control: `<input id="ac-domain" value="${esc(domain)}" placeholder="${t('options.access.domainPlaceholder')}">` })}
      ${optRow({ label: password ? t('options.access.changePassword') : t('options.access.masterPassword'), control: passwords })}
      ${server ? '' : optRow({ label: t('options.access.port80'), help: t('options.access.port80Hint'), control: toggle('ac-port80', state.httpPort === 80) })}
    </div>
    <div class="bar"><span></span><span><button class="btn on" id="ac-ok">${t('options.access.save')}</button></span></div>`;
  if (server) m.querySelector('#ac-state').innerHTML = t('options.access.serverMode');
  else m.querySelector('#ac-state').innerHTML = `${t('options.access.fromInternet', { domain: esc(domain || t('options.access.domainWord')) })}
    ${!exe ? `<br>${t('options.access.caddyMissing')}` : domain && password ? (caddy ? `<br>${t('options.access.caddyRunning')}` : `<br>${t('options.access.caddyNotRunning')}`) : ''}`;
  const list = m.querySelector('#ac-devices');
  list.innerHTML = devices.length ? [...devices].sort((a, b) => a.approved - b.approved).map(line).join('') : `<div class="m">${t('options.access.noDevice')}</div>`;
  list.querySelectorAll('[data-approve]').forEach(b => b.onclick = async () => { await approveDevice(b.dataset.approve); toast(t('options.access.deviceApproved')); loadAccess(); });
  list.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => {
    await revokeDevice(b.dataset.revoke); loadAccess();
  });
  if (!full) return;
  const port80 = m.querySelector('#ac-port80');
  if (port80) port80.onclick = () => { const on = !port80.classList.contains('on'); port80.classList.toggle('on', on); port80.setAttribute('aria-checked', String(on)); }; // saved with the rest
  m.querySelector('#ac-ok').onclick = async () => {
    const pwd = m.querySelector('#ac-pwd').value, pwd2 = m.querySelector('#ac-pwd2').value;
    if (server) {
      try { await saveAccess({ pwd, pwd2, current: m.querySelector('#ac-cur')?.value || '' }); toast(t('options.access.saved')); await loadAccess(); renderAccessModal(true); } catch (e) { alert(e.message); }
      return;
    }
    const dom = m.querySelector('#ac-domain').value.trim();
    try {
      await saveAccess({ pwd, pwd2, dom, port80: m.querySelector('#ac-port80').classList.contains('on') });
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
