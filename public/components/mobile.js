// Mobile (< 900 px): one panel at a time, chosen from the bottom bar. The bar and the top of the session list also say
// where the sessions stand, as the title bar of the app does on the PC (the pills above the list also show in a
// browser on the PC, which has no title bar).
import { $, esc } from '../core/dom.js';
import { effect } from '../core/signals.js';
import { sessions, current } from '../core/state.js';
import { barCounts } from './title-bar.js';
import { t } from '../i18n/index.js';

// Mobile: one panel at a time (bottom bar)
export function mobileView(v) {
  document.body.dataset.mobile = v;
  document.querySelectorAll('#nav-mobile [data-mobile]').forEach(b => b.classList.toggle('on', b.dataset.mobile === v));
}

/** Sessions that need you, in the order ⏭ goes through them: blocked, then unread (not the merely waiting ones). Pure. */
export function toSee(counts) {
  const seen = new Set();
  return [...counts.blocked, ...counts.unread].filter(s => !seen.has(s.slug) && seen.add(s.slug));
}

/** Small mark at the bottom of the screen, which fades away by itself (the shared toast() adds a ✓). */
function flash(text) {
  const el = document.createElement('div');
  el.className = 'toast nav-toast';
  el.textContent = text;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('on'));
  setTimeout(() => { el.classList.remove('on'); setTimeout(() => el.remove(), 300); }, 1200);
}

/** Wires the bottom bar, its counters and ⏭, the tap on an already open session and the pills above the list. */
export function mountMobile() {
  document.querySelectorAll('#nav-mobile [data-mobile]').forEach(b => b.addEventListener('click', () => mobileView(b.dataset.mobile)));
  // Tapping the session that is already open: the address does not change (no hashchange), show its conversation anyway
  $('#list').addEventListener('click', e => {
    const a = e.target.closest('a.sess');
    if (a && a.getAttribute('href') === `#${current()}`) mobileView('conversation');
  });

  const pills = document.createElement('div');
  pills.className = 'list-pills';
  $('#list').before(pills);
  let first = {}, queue = [];
  effect(() => {
    const shown = current(), counts = barCounts(sessions(), shown);
    const unread = counts.unread.reduce((n, s) => n + s.unread, 0);
    queue = toSee(counts);
    // ☰ Sessions: red with the blocked count, otherwise blue with the unread count
    const blocked = counts.blocked.filter(s => s.slug !== shown).length;
    const badge = blocked ? `<i class="nav-badge red">${blocked}</i>` : unread ? `<i class="nav-badge blue">${unread}</i>` : '';
    $('#nav-mobile [data-mobile="sessions"]').innerHTML = `☰<span>${esc(t('mobile.sessions'))}</span>${badge}`;
    const others = queue.filter(s => s.slug !== shown).length;
    const next = $('#nav-mobile [data-next]');
    // Nothing to see: a green check says all is clear
    next.innerHTML = others ? `⏭<span>${esc(t('mobile.next'))}</span><i class="nav-badge blue">${others}</i>` : `✓<span>${esc(t('mobile.allClear'))}</span>`;
    next.classList.toggle('clear', !others);
    // Above the list: the pills of the title bar, a tap opens the first session concerned
    first = Object.fromEntries(Object.entries(counts).map(([k, list]) => [k, list.find(s => s.slug !== shown)?.slug || list[0]?.slug]));
    const pill = (kind, n) => (n ? `<button class="tb-pill ${kind}" data-tb="${kind}">${esc(t(`common.titleBar.${kind}`, { n }))}</button>` : '');
    pills.innerHTML = pill('blocked', counts.blocked.length) + pill('waiting', counts.waiting.length) + pill('working', counts.working.length) + pill('unread', unread);
    pills.hidden = !pills.innerHTML;
  });
  // On the "New session" page the right panel is the folder history, not a tracker: the button says so
  effect(() => {
    const history = /^new(\?|$)/.test(current() || '');
    $('#nav-mobile [data-mobile="tracker"]').innerHTML = history ? `🕘<span>${esc(t('mobile.history'))}</span>` : `📋<span>${esc(t('common.mobileNav.tracker'))}</span>`;
  });
  pills.addEventListener('click', e => {
    const slug = first[e.target.closest('[data-tb]')?.dataset.tb];
    if (!slug) return;
    if (slug === current()) mobileView('conversation'); else location.hash = `#${slug}`;
  });
  // ⏭ À voir: the next session waiting for you after the one displayed, round the queue
  $('#nav-mobile [data-next]').addEventListener('click', () => {
    if (!queue.some(s => s.slug !== current())) return;
    const i = queue.findIndex(s => s.slug === current());
    const k = (i + 1) % queue.length;
    location.hash = `#${queue[k].slug}`;
    flash(t('mobile.nextOf', { i: k + 1, n: queue.length }));
  });
}
