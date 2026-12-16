// /mcp window: MCP servers of the session.
import { esc, toast, skeleton } from '../core/dom.js';
import { readMcp, mcpAction, mcpAuth, mcpCallback, reload } from '../services/sessions.js';
import { openMcpAuth } from '../services/commands.js';
import { t } from '../i18n/index.js';
import { serverMode, sessions } from '../core/state.js';

/** /mcp: MCP servers of the session, like in Claude Code (state, tools, reconnect, enable, authenticate). */
const MCP_STATES = { connected: ['✓', 'connected', 'ok'], failed: ['✗', 'failed', 'ko'], 'needs-auth': ['🔑', 'needsAuth', 'auth'], pending: ['⏳', 'pending', 'pending'], disabled: ['○', 'disabled', 'off'] };
const stateLabel = status => (MCP_STATES[status] ? t(`mcp.states.${MCP_STATES[status][1]}`) : status);
export async function openMcp(d) {
  document.querySelector('.modal-backdrop')?.remove();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal mcp-view" role="dialog"><button class="close-x" title="${t('common.closeEsc')}">×</button>
    <h3>${t('mcp.title')} <span class="m">· ${esc(d.title || d.slug)}</span></h3>
    <div class="mcp-reload"><span class="m">${t('mcp.reloadHint')}</span><button class="btn" data-reload>${t('mcp.reload')}</button></div>
    <input type="search" class="mcp-search" placeholder="${t('mcp.searchPlaceholder')}" autocomplete="off" spellcheck="false">
    <div class="mcp-list">${skeleton('lines', 5)}</div></div>`;
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
  backdrop.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    // Escape first clears the search, then closes
    if (e.target === field && field.value) { field.value = ''; paint(); } else close();
  });
  backdrop.querySelector('.close-x').onclick = close;
  document.body.append(backdrop);
  const z = backdrop.querySelector('.mcp-list');
  const field = backdrop.querySelector('.mcp-search');
  field.addEventListener('input', () => paint());
  setTimeout(() => field.focus());
  let last = null; // last list read, filtered again at every keystroke
  const notes = new Map(); // server → message shown in its block (instead of an alert)
  const auth = new Map(); // server → OAuth in progress { url, expected }: sign-in link, return address field
  // Search: a server whose name matches keeps all its tools; otherwise only its matching tools
  // remain, expanded, the match highlighted. Case and accent insensitive.
  const flat = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const highlight = (s, q) => {
    const i = q ? flat(s).indexOf(q) : -1;
    return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + q.length))}</mark>${esc(s.slice(i + q.length))}`;
  };
  const paint = servers => {
    if (servers) last = servers;
    if (!last) return;
    // The return address being typed survives the redraw
    const typed = new Map([...z.querySelectorAll('[data-mcp-callback]')].map(f => [f.dataset.mcpCallback, f.elements.url.value]));
    if (!last.length) { z.innerHTML = `<p class="m">${t('mcp.noServer')}</p>`; return; }
    const q = flat(field.value.trim());
    const shown = [...last].sort((a, b) => a.name.localeCompare(b.name)).map(sv => {
      if (!q || flat(sv.name).includes(q)) return { sv, tools: sv.tools, open: false };
      const tools = sv.tools.filter(o => flat(o).includes(q));
      return tools.length ? { sv, tools, open: true } : null;
    }).filter(Boolean);
    if (!shown.length) { z.innerHTML = `<p class="m">${t('mcp.noMatch', { q: esc(field.value.trim()) })}</p>`; return; }
    z.innerHTML = shown.map(({ sv, tools, open }) => {
      const [ic, , cls] = MCP_STATES[sv.status] || ['?', '', ''];
      const internal = sv.name === 'dashboard'; // the tool of the right panel: not to be touched
      return `<div class="mcp-srv e-${cls}">
        <div class="mcp-head"><b>${highlight(sv.name, q)}</b> <span class="pill-mcp">${ic} ${esc(stateLabel(sv.status))}</span>
          <span class="m">${[sv.scope, sv.version && `v${sv.version}`].filter(Boolean).map(esc).join(' · ')}</span></div>
        ${sv.error ? `<div class="mcp-err">${esc(sv.error)}</div>` : ''}
        ${sv.status === 'needs-auth' ? `<div class="m">${t(serverMode() ? 'mcp.authHelpServer' : 'mcp.authHelp', { name: esc(sv.name) })}</div>` : ''}
        ${notes.has(sv.name) ? `<div class="mcp-note">${esc(notes.get(sv.name))}</div>` : ''}
        ${auth.has(sv.name) ? authBlock(sv.name, auth.get(sv.name), typed.get(sv.name)) : ''}
        ${tools.length ? `<details${open ? ' open' : ''}><summary class="m">${tools.length < sv.tools.length ? t('mcp.toolsOf', { k: tools.length, n: sv.tools.length }) : t('mcp.tools', { n: sv.tools.length })}</summary><div class="mcp-tools">${tools.map(o => `<code>${highlight(o, q)}</code>`).join(' ')}</div></details>` : ''}
        ${internal ? '' : `<div class="mcp-actions">
          ${sv.status === 'needs-auth' || sv.status === 'failed' ? `<button class="btn" data-mcp-auth="${esc(sv.name)}" title="${t('mcp.authenticateTitle')}">${t('mcp.authenticate')}</button>` : ''}
          ${sv.status !== 'disabled' ? `<button class="btn" data-mcp="reconnect" data-name="${esc(sv.name)}">${t('mcp.reconnect')}</button>` : ''}
          <button class="btn" data-mcp="toggle" data-name="${esc(sv.name)}" data-active="${sv.status === 'disabled' ? 1 : 0}">${sv.status === 'disabled' ? t('mcp.enable') : t('mcp.disable')}</button>
        </div>`}
      </div>`;
    }).join('');
  };
  // OAuth in progress: link to the sign-in page (also when the browser blocked the window opened by itself), then,
  // for a server that expects the redirect, the field for its address (another device cannot reach the PC's
  // localhost), and the terminal as a backup
  const authBlock = (name, a, typed = '') => `<div class="mcp-auth">
    <a href="${esc(a.url)}" target="_blank" rel="noopener">${t('mcp.oauth.open')}</a>
    <div class="m">${t(a.expected ? 'mcp.oauth.waiting' : 'mcp.oauth.claudeai')}</div>
    ${a.expected ? `<form data-mcp-callback="${esc(name)}"><input name="url" type="url" placeholder="${t('mcp.oauth.pastePlaceholder')}" value="${esc(typed)}" autocomplete="off" spellcheck="false"><button class="btn">${t('mcp.oauth.submit')}</button></form>
      <div class="m">${t('mcp.oauth.pasteHint')}</div>` : ''}
    ${serverMode() ? '' : `<button class="btn" data-mcp-terminal="${esc(name)}" title="${t('mcp.authenticateTerminalTitle')}">${t('mcp.oauth.terminal')}</button>`}
  </div>`;
  const terminal = async name => {
    try { await openMcpAuth(d.cwd); toast(t('mcp.terminalOpened', { name })); } catch (err) { alert(err.message); }
  };
  // Claude Code reconnects the server by itself once signed in: the list is read again until it is connected
  const watch = async name => {
    const until = Date.now() + 5 * 60000;
    while (Date.now() < until && backdrop.isConnected && auth.has(name)) {
      await new Promise(r => setTimeout(r, 2000));
      let servers;
      try { servers = await readMcp(d.slug); } catch { continue; }
      const sv = servers.find(x => x.name === name);
      const changed = JSON.stringify(servers) !== JSON.stringify(last);
      if (sv?.status === 'connected') { auth.delete(name); notes.set(name, t('mcp.oauth.done')); paint(servers); return; }
      if (changed) paint(servers);
    }
  };
  const authenticate = async (name, b) => {
    b.disabled = true;
    b.textContent = t('mcp.oauth.starting');
    try {
      const r = await mcpAuth(d.slug, name);
      notes.delete(name);
      if (!r.authUrl) { auth.delete(name); notes.set(name, t('mcp.oauth.already')); load(); return; }
      auth.set(name, { url: r.authUrl, expected: r.callbackExpected !== false });
      window.open(r.authUrl, '_blank', 'noopener');
      paint();
      if (r.callbackExpected !== false) watch(name);
    } catch (err) {
      auth.delete(name);
      // The SDK does not (or no longer) offer it: backup, Claude Code on /mcp in a terminal
      if (serverMode()) notes.set(name, err.message);
      else { notes.set(name, t('mcp.oauth.fallback', { error: err.message })); await terminal(name); }
      paint();
    }
  };
  z.addEventListener('submit', async e => {
    const f = e.target.closest('[data-mcp-callback]');
    if (!f) return;
    e.preventDefault();
    const name = f.dataset.mcpCallback, url = f.elements.url.value.trim();
    if (!url) return;
    f.querySelector('button').disabled = true;
    try {
      const servers = await mcpCallback(d.slug, name, url);
      notes.set(name, t('mcp.oauth.sent'));
      f.elements.url.value = '';
      paint(servers);
    } catch (err) { notes.set(name, err.message); paint(); }
  });
  const load = async () => {
    try { paint(await readMcp(d.slug)); } catch (e) { z.innerHTML = `<p class="m">${esc(e.message)}</p>`; }
  };
  // A server added after the session started (claude mcp add, .mcp.json…) only shows once Claude Code reads its
  // configuration again: reload the session (same conversation), then read the list again
  const reloadBtn = backdrop.querySelector('[data-reload]');
  reloadBtn.onclick = async () => {
    const sum = sessions().find(x => x.slug === d.slug); // running subagents and shells are counted in the list
    if ((sum?.busy || sum?.runningAgents || sum?.runningShells) && !confirm(t('conversation.header.confirmReload'))) return;
    reloadBtn.disabled = true;
    reloadBtn.textContent = t('mcp.reloading');
    z.innerHTML = skeleton('lines', 5);
    try { await reload(d.slug); toast(t('conversation.header.reloaded')); } catch (err) { toast(err.message); }
    reloadBtn.disabled = false;
    reloadBtn.textContent = t('mcp.reload');
    notes.clear();
    load();
  };
  z.addEventListener('click', async e => {
    const b = e.target.closest('[data-mcp], [data-mcp-auth], [data-mcp-terminal]');
    if (!b) return;
    if (b.dataset.mcpAuth) return authenticate(b.dataset.mcpAuth, b);
    if (b.dataset.mcpTerminal) return terminal(b.dataset.mcpTerminal);
    const name = b.dataset.name;
    b.disabled = true;
    b.textContent = b.dataset.mcp === 'reconnect' ? t('mcp.reconnecting') : '…';
    try {
      const servers = await mcpAction(d.slug, b.dataset.mcp, name, b.dataset.active === '1');
      const after = servers.find(x => x.name === name);
      if (b.dataset.mcp === 'reconnect') notes.set(name, after?.status === 'connected' ? t('mcp.reconnected') : after?.status === 'needs-auth' ? t('mcp.stillNotAuthenticated') : t('mcp.reconnection', { state: stateLabel(after?.status) }));
      paint(servers);
    } catch (err) {
      // Reconnection failed (unreachable server, not authenticated…): said in the server block, not as an alert
      notes.set(name, /needs-auth/.test(err.message) ? t('mcp.stillNotAuthenticated') : err.message);
      load();
    }
  });
  load();
}
