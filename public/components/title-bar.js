// Title bar of the app window (Windows): drawn by the page in the colours of the dashboard, in place of the default
// Windows one. The three window buttons stay those of Windows, laid over its right end (electron/main.cjs,
// titleBarOverlay) and recoloured with the theme. It also says where the sessions stand: blocked, waiting, working,
// unread; a click opens the first session concerned. Nothing in a browser or on the phone.
import { effect } from '../core/signals.js';
import { sessions, current } from '../core/state.js';
import { esc, isWorking } from '../core/dom.js';
import { t } from '../i18n/index.js';

/** The sessions of each state shown in the bar, in the order of the list. Pure. */
export function barCounts(list, shown) {
  const open = list.filter(s => s.status !== 'done');
  return {
    blocked: open.filter(s => s.blocked),
    waiting: open.filter(s => s.status === 'waiting' && !s.blocked && !isWorking(s)),
    working: open.filter(isWorking),
    unread: list.filter(s => s.slug !== shown && s.unread),
  };
}

/** Colours of the window buttons: those of the page (theme), sent to the app when they change. */
function followTheme() {
  let last = '';
  const send = () => {
    const css = getComputedStyle(document.documentElement);
    const color = css.getPropertyValue('--bg').trim(), symbolColor = css.getPropertyValue('--text').trim();
    if (`${color} ${symbolColor}` === last) return;
    last = `${color} ${symbolColor}`;
    window.desktop.setTitleBarColors({ color, symbolColor });
  };
  send();
  // Theme forced in ⚙ Options (data-theme on <html>), or the computer's one changing
  new MutationObserver(send).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', send);
}

/** Mounts the bar above the page, in the app only (`window.desktop.titleBar`). */
export function mountTitleBar() {
  if (!window.desktop?.titleBar) return;
  const bar = document.createElement('header');
  bar.className = 'title-bar';
  document.body.prepend(bar);
  document.body.classList.add('has-title-bar');
  followTheme();
  let first = {};
  effect(() => {
    const counts = barCounts(sessions(), current());
    const unread = counts.unread.reduce((n, s) => n + s.unread, 0);
    first = Object.fromEntries(Object.entries(counts).map(([k, list]) => [k, list.find(s => s.slug !== current())?.slug || list[0]?.slug]));
    const pill = (kind, n) => (n ? `<button class="tb-pill ${kind}" data-tb="${kind}" title="${esc(t('common.titleBar.open'))}">${esc(t(`common.titleBar.${kind}`, { n }))}</button>` : '');
    bar.innerHTML = `<img class="tb-icon" src="/favicon.png" alt=""><span class="tb-name">${esc(t('common.appTitle'))}</span>
      ${pill('blocked', counts.blocked.length)}${pill('waiting', counts.waiting.length)}${pill('working', counts.working.length)}${pill('unread', unread)}`;
  });
  bar.addEventListener('click', e => {
    const slug = first[e.target.closest('[data-tb]')?.dataset.tb];
    if (slug) location.hash = `#${slug}`;
  });
}
