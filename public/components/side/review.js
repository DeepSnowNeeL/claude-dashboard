// "Review" tab of the right panel: what the session produced, as one diff. Targets: the branch of the session (its
// folder against its base, uncommitted changes included) and its merge requests. On request, Claude writes a reading
// guide of the target (in short, doubts, reading path). Read only: one link opens the forge.
// Spec: docs/specs/2026-11-27-review-tab.md.
import { signal } from '../../core/signals.js';
import { sideTarget, sideTab } from '../../core/state.js';
import { $, esc, skeleton } from '../../core/dom.js';
import { read, write } from '../../core/storage.js';
import { mrLabel, cleanMrUrls } from '../../core/mr-url.js';
import { pathKey } from '../../core/path-key.js';
import { readingPath } from '../../core/review-guide.js';
import { readTargets, readRange, requestGuide } from '../../services/review.js';
import { GIT_STATES } from '../../services/git.js';
import { openViewer } from '../editor/viewer.js';
import { pathMenu } from '../path-menu.js';
import { filesHtml } from '../git-files.js';
import { t } from '../../i18n/index.js';

/**
 * Last reading for a session: `{ slug, target, targets, range }` (null before the first one). `targets`:
 * `{ folders: [{ id, dir, branch, branchMr }], mrs, problems }` or `{ notGit }`.
 */
export const review = signal(null);

const chosen = new Map();   // slug -> target displayed (a folder: 'branch' / 'branch:<dir>', or a merge request URL)
const asking = new Map();   // slug -> { target, at }: guide asked, not received yet
const unfolded = new Map(); // `slug|target|step` -> true / false: a step opened or folded by hand
const readings = new Map(); // slug -> { reading, json, at }: the last reading of each session, shown at once on the way back
let reading = null, lastRead = { key: '', at: 0 };

/** What the tab shows for a session: the reading in progress, otherwise the last one kept for it. */
const readingOf = d => (review()?.slug === d.slug ? review() : readings.get(d.slug)?.reading || null);

/** Merge requests known for the displayed session (count of the tab), 0 before the first reading. */
export function reviewCount(d) {
  const r = readingOf(d);
  return r?.targets && !r.targets.notGit ? r.targets.folders.filter(f => f.branchMr).length + r.targets.mrs.length : 0;
}

/**
 * The git folders to review for a session: those it edited files in (`workDirs`, most recent first: a session started
 * in a repo often works in a worktree it created), otherwise its own folder. Each one is a target: `branch` for the
 * folder of the session, `branch:<dir>` for another one.
 */
function workFolders(d) {
  const dirs = Array.isArray(d.workDirs) && d.workDirs.length ? d.workDirs : [d.cwd];
  return dirs.map(dir => ({ dir, id: pathKey(dir) === pathKey(d.cwd) ? 'branch' : `branch:${dir}` }));
}

/** Reads the merge requests of each folder (the declared ones with the first); folders git cannot read are left out. */
async function readAllTargets(d, mrs) {
  const folders = workFolders(d);
  const answers = await Promise.all(folders.map((f, k) => readTargets(f.dir, k ? [] : mrs).catch(e => ({ notGit: true, error: e.message }))));
  const ok = folders.map((f, k) => ({ ...f, ...answers[k] })).filter(f => !f.notGit);
  if (!ok.length) return { notGit: true, error: answers[0]?.error };
  const own = new Set(ok.map(f => f.branchMr?.url).filter(Boolean));
  return {
    folders: ok.map(({ id, dir, branch, branchMr }) => ({ id, dir, branch, branchMr })),
    mrs: (ok[0].mrs || []).filter(m => !own.has(m.url)),
    problems: ok.flatMap(f => f.problems || []).filter((p, k, all) => all.findIndex(x => x.tool === p.tool) === k),
  };
}

/**
 * Reads the merge requests and the diff of the displayed target again (one reading at a time, at most one every 8 s
 * for the same session and target unless `force`); the tab repaints only when the answer changed.
 */
export function refreshReview(d, force = false) {
  const mrs = cleanMrUrls(d.mrs), folders = workFolders(d);
  // The target displayed: the one chosen if it still exists, otherwise the folder worked in last
  const wanted = chosen.get(d.slug);
  const target = wanted && (folders.some(f => f.id === wanted) || mrs.includes(wanted)) ? wanted : folders[0].id;
  const key = `${d.slug}|${target}|${mrs.join(' ')}|${folders.map(f => f.dir).join('|')}`;
  // Another target was just chosen while a reading runs: read again right after it
  if (reading && force) return reading.then(() => refreshReview(d, true));
  if (reading || (!force && key === lastRead.key && Date.now() - lastRead.at < 8000)) return reading;
  lastRead = { key, at: Date.now() };
  const folder = folders.find(f => f.id === target);
  reading = Promise.all([
    readAllTargets(d, mrs),
    // A folder is compared with its base; a merge request is read from the first folder (its repository)
    (folder ? readRange(folder.dir, 'branch') : readRange(folders[0].dir, target)).catch(e => ({ error: e.message })),
  ]).then(([targets, range]) => {
    if (chosen.get(d.slug) !== wanted) return; // answer for a target left in the meantime
    const next = { slug: d.slug, target, targets, range }, json = JSON.stringify(next), same = readings.get(d.slug)?.json === json;
    readings.set(d.slug, { reading: next, json, at: Date.now() });
    // The signal follows the displayed session only: a reading that ends after a change of session is just kept
    if (sideTarget()?.slug === d.slug && (!same || review()?.slug !== d.slug)) review.set(next);
  }).finally(() => { reading = null; });
  return reading;
}

/**
 * Reads the review of a session that has a guide or merge requests before its tab is asked for (the session was just
 * opened on another tab), so that the tab shows at once. At most once a minute per session.
 */
export function preloadReview(d) {
  if (!d.cwd || !(Object.keys(d.reviews || {}).length || cleanMrUrls(d.mrs).length)) return;
  if (Date.now() - (readings.get(d.slug)?.at || 0) < 60_000) return;
  refreshReview(d);
}

// --- Steps read: kept in the browser, per session and target, for one version of the guide -------------------------

const readKey = slug => `dash-review-read-${slug}`;
/** Steps of this guide ticked "read" (their indexes). A guide written again starts from scratch. */
export function readSteps(slug, target, guide) {
  const saved = read(readKey(slug), {})[target];
  return new Set(saved?.at === guide.createdAt ? saved.steps : []);
}
/** Ticks or unticks a step, then repaints the tab. Returns whether it is now read. */
export function toggleRead(slug, target, guide, step) {
  const steps = readSteps(slug, target, guide);
  if (!steps.delete(step)) steps.add(step);
  write(readKey(slug), { ...read(readKey(slug), {}), [target]: { at: guide.createdAt, steps: [...steps] } });
  review.set({ ...(review() || {}) });
  return steps.has(step);
}

// --- Rendering ------------------------------------------------------------------------------------------------------

/** A text of the guide: escaped, what Claude wrote between backticks shown as code. */
const prose = s => esc(s).replace(/`([^`\n]+)`/g, '<code>$1</code>');

const pill = (cls, text) => `<span class="rv-pill ${cls}">${esc(text)}</span>`;
const statePills = mr => (mr.problem ? '' : pill(mr.state === 'open' && mr.draft ? 'draft' : mr.state, t(`side.review.state.${mr.state === 'open' && mr.draft ? 'draft' : mr.state}`))
  + (mr.ci ? pill(`ci-${mr.ci}`, t(`side.review.ci.${mr.ci}`)) : ''));

function problemsHtml(targets) {
  return (targets.problems || []).map(p => `<p class="m rv-problem">⚠ ${esc(p.missing ? t('side.review.toolMissing', { tool: p.tool }) : t('side.review.toolFailed', { tool: p.tool, message: p.error }))}</p>`).join('');
}

/** The targets, when there are several: the branch (with its merge request) then the other merge requests. */
const folderName = dir => String(dir).replace(/[\\/]+$/, '').split(/[\\/]/).pop();

/** The targets, when there are several: the folders the session worked in (with their merge request) then the other merge requests. */
function targetsHtml(targets, target) {
  if (targets.folders.length + targets.mrs.length < 2) return '';
  const item = (id, label, title, pills) => `<button class="rv-target ${id === target ? 'on' : ''}" data-review-target="${esc(id)}">
    <span class="rv-num">${esc(label)}</span><span class="rv-ttl">${title}</span>${pills}</button>`;
  const several = targets.folders.length > 1;
  return `<div class="rv-targets">
    ${targets.folders.map(f => {
      const b = f.branchMr;
      return item(f.id, b ? mrLabel(b) : '⎇', esc(b ? b.title : f.branch || t('side.review.detachedTitle')) + (several ? ` <span class="m">📁 ${esc(folderName(f.dir))}</span>` : ''),
        b ? statePills(b) : pill('draft', t('side.review.noMr')));
    }).join('')}
    ${targets.mrs.map(m => item(m.url, mrLabel(m), esc(m.title || m.url), statePills(m) + pill('ref', t('side.review.cited')))).join('')}
  </div>`;
}

function headHtml(d, targets, target, range) {
  const folder = targets.folders.find(f => f.id === target);
  const mr = folder ? folder.branchMr : targets.mrs.find(m => m.url === target);
  const title = mr ? `${mrLabel(mr)} ${mr.title || ''}` : folder?.branch ? t('side.review.branchTitle', { branch: folder.branch }) : t('side.review.detachedTitle');
  // Said when it is not the folder of the session: a worktree it created, another repository it edited
  const where = folder && folder.id !== 'branch' ? `<span title="${esc(folder.dir)}">📁 ${esc(folderName(folder.dir))}</span>` : '';
  const files = range?.files || [];
  const plus = files.reduce((n, f) => n + (f.insertions || 0), 0), minus = files.reduce((n, f) => n + (f.deletions || 0), 0);
  const refs = range?.baseName ? `<span><code>${esc(range.headName || 'HEAD')}</code> ${mr ? '→' : t('side.review.comparedWith')} <code>${esc(range.baseName)}</code></span>` : '';
  const counts = range?.files ? `<span>${t('side.review.commits', { n: range.commits })} · ${t('side.review.files', { n: files.length })}
    ${plus ? `<span class="plus">+${plus}</span>` : ''} ${minus ? `<span class="minus">−${minus}</span>` : ''}</span>` : '';
  return `<div class="rv-head"><h2>${esc(title)}</h2>
    <div class="rv-meta">${mr ? statePills(mr) : pill('draft', t('side.review.noMr'))}${where}${refs}${counts}
      ${mr ? `<a href="${esc(mr.url)}" target="_blank" rel="noopener">${t(`side.review.openOn.${mr.forge}`)}</a>` : ''}</div></div>`;
}

/** A file of the reading path: its lines and the note of the guide; `entry` is its rank in the reading order. */
function pathFile(f) {
  if (f.missing) return `<div class="rv-file gone" title="${t('side.review.goneTitle')}"><span class="letter">·</span><span class="name">${esc(f.rel)}</span></div>`;
  // The diff is not read yet (the guide is shown first): the file as the guide names it, opened once the diff is there
  if (f.pending) return `<div class="rv-file pending" title="${esc(f.rel)}"><span class="letter"></span><span class="name"><b>${esc(f.rel.split('/').pop())}</b>${f.lines ? ` <span class="rv-lines">L${esc(f.lines)}</span>` : ''} <span class="m">${esc(f.note || '')}</span></span></div>`;
  const [letter] = GIT_STATES[f.state] || ['M'];
  const name = f.rel.split('/').pop(), folder = f.rel.slice(0, -name.length);
  return `<button class="git-file rv-file e-${esc(f.state)}" data-review-entry="${f.entry}" title="${esc(f.rel)}">
    <span class="letter">${letter}</span><span class="name"><b>${esc(name)}</b>${f.lines ? ` <span class="rv-lines">L${esc(f.lines)}</span>` : ''} <span class="m">${esc(f.note || folder)}</span></span>
    <span class="lines">${f.binary ? '' : `${f.insertions ? `<span class="plus">+${f.insertions}</span>` : ''}${f.deletions ? ` <span class="minus">−${f.deletions}</span>` : ''}`}</span></button>`;
}

const isPending = (d, target, guide) => {
  const a = asking.get(d.slug);
  return !!a && a.target === target && Date.now() - a.at < 15 * 60_000 && (!guide || Date.parse(guide.createdAt) < a.at);
};

/** `early`: the guide alone, before the diff is read (no stale mark, nothing to ask again yet). */
function guideHtml(d, target, range, guide, path, early = false) {
  const pending = early || isPending(d, target, guide);
  const askButton = label => `<button class="btn ${guide ? '' : 'primary'}" data-review-ask ${pending ? 'disabled' : ''}>${pending ? t('side.review.guide.pending') : label}</button>`;
  if (!guide && d.folder) return ''; // a folder without a session: nobody to write the guide
  if (!guide) return `<div class="rv-empty"><p>${t('side.review.guide.offer')}</p>${askButton(t('side.review.guide.ask'))}</div>`;
  const done = readSteps(d.slug, target, guide);
  const stale = guide.fingerprint && range.fingerprint && guide.fingerprint !== range.fingerprint;
  const list = items => (items.length > 1 ? `<ul>${items.map(x => `<li>${prose(x)}</li>`).join('')}</ul>` : prose(items[0]));
  const scope = guide.scope || {};
  const rows = [['asked', scope.asked && prose(scope.asked), ''], ['done', scope.done && prose(scope.done), ''],
    ['extra', scope.extra?.length && list(scope.extra), 'extra'], ['notDone', scope.notDone?.length && list(scope.notDone), '']].filter(r => r[1]);
  const steps = path.steps.map((s, k) => {
    const isRead = done.has(k), files = s.files.filter(f => !f.missing).length;
    const open = unfolded.get(`${d.slug}|${target}|${k}`) ?? (!isRead && s.attention !== 'low');
    return `<div class="rv-step ${esc(s.attention)} ${isRead ? 'done' : ''}">
      <div class="rv-step-head" data-review-step="${k}"><span class="n">${k + 1}</span><span class="t">${esc(s.title)}</span>
        <span class="rv-att ${esc(s.attention)}">${t(`side.review.guide.attention.${s.attention}`)}${open ? '' : ` · ${t('side.review.files', { n: files })}`}</span>
        <button class="rv-check" data-review-read="${k}" title="${t(isRead ? 'side.review.guide.unreadTitle' : 'side.review.guide.readTitle')}">${isRead ? '✓' : ''}</button></div>
      ${open ? `<div class="rv-step-body">${s.why ? `<p class="rv-why">${prose(s.why)}</p>` : ''}
        ${s.check ? `<p class="rv-look">${t('side.review.guide.check', { text: prose(s.check) })}</p>` : ''}${s.files.map(pathFile).join('')}</div>` : ''}
    </div>`;
  }).join('');
  return `${stale ? `<div class="rv-stale"><span>⚠ ${t('side.review.guide.stale')}</span><span class="sp"></span>${askButton(t('side.review.guide.update'))}</div>` : ''}
    <div class="rv-section">${t('side.review.guide.inShort')}${stale ? '' : `<span class="sp"></span>${early ? '' : pending ? `<span class="m">${t('side.review.guide.pending')}</span>` : `<button class="rv-redo" data-review-ask title="${t('side.review.guide.redoTitle')}">↻</button>`}`}</div>
    <p class="rv-summary">${prose(guide.summary)}</p>
    ${rows.length ? `<dl class="rv-scope">${rows.map(([k, html, cls]) => `<dt class="${cls}">${t(`side.review.guide.scope.${k}`)}</dt><dd class="${cls}">${html}</dd>`).join('')}</dl>` : ''}
    ${guide.doubts?.length ? `<div class="rv-doubts"><b>${t('side.review.guide.doubts')}</b><ul>${guide.doubts.map(x => `<li>${prose(x)}</li>`).join('')}</ul></div>` : ''}
    <div class="rv-section">${t('side.review.guide.path')}<span class="sp"></span><span class="m">${t('side.review.guide.progress', { done: done.size, n: path.steps.length })}</span>
      <span class="rv-progress"><i style="width:${Math.round((done.size * 100) / path.steps.length)}%"></i></span></div>
    ${steps}
    ${path.out.length ? `<div class="rv-section" title="${t('side.review.guide.outTitle')}">${t('side.review.guide.out', { n: path.out.length })}</div>${path.out.map(pathFile).join('')}` : ''}`;
}

function bodyHtml(d, target, range, guide, path) {
  if (!range) return skeleton('lines', 5);
  if (range.foreign) return `<p class="m">${t('side.review.foreign')}</p>`;
  if (range.noBase) return `<p class="m">${t('side.review.noBase')}</p>`;
  if (range.error || !range.files) return `<p class="m">${t('side.review.unreadable', { message: esc(range.error || '?') })}</p>`;
  if (!range.files.length) return `<p class="m">${t('side.review.nothing', { base: esc(range.baseName) })}</p>`;
  const uncommitted = range.head ? '' : ` <span class="m">· ${t('side.review.uncommitted')}</span>`;
  // With a guide, every file is in the reading path or under "Outside the path": the flat list would repeat them
  return guideHtml(d, target, range, guide, path) + (guide ? '' : `<div class="rv-section">${t('side.review.allFiles', { n: range.files.length })}${uncommitted}</div>
    ${filesHtml(range.files, 'data-review-file')}`);
}

/**
 * Paints the tab for session `d` (tab bar `bar` on top) from the last reading. Called inside the effect of
 * `mountSide`, which reads `review` and calls `refreshReview`.
 */
export function renderReview(d, bar) {
  if (sideTab() !== 'review' || sideTarget()?.slug !== d.slug) return;
  const el = $('#right'), r = readingOf(d), scroll = el.scrollTop;
  el.classList.remove('mode-git');
  const targets = r?.targets, range = r?.range, files = range?.files || [];
  const target = r?.target || chosen.get(d.slug) || workFolders(d)[0].id;
  // Nothing read yet (first display of this session since the page loaded): the guide is already in the session, it
  // shows at once, its files as the guide names them; the header and the diff follow
  const early = !r && d.reviews?.[target] ? d.reviews[target] : null;
  const guide = early || (r && files.length ? d.reviews?.[r.target] || null : null);
  const path = early ? readingPath([...new Set(early.steps.flatMap(s => s.files.map(f => f.path)))].map(rel => ({ rel, state: 'modified', pending: true })), early)
    : guide ? readingPath(files, guide) : null;
  el.innerHTML = `${bar}<div id="review">${early ? `<p class="m rv-reading">${t('side.review.guide.reading')}</p>` + guideHtml(d, target, {}, early, path, true)
    : !targets ? skeleton('lines', 6)
    : targets.notGit ? `<p class="m">${t('side.review.notGit')}</p>`
    : problemsHtml(targets) + targetsHtml(targets, r.target) + headHtml(d, targets, r.target, range) + bodyHtml(d, r.target, range, guide, path)}</div>`;
  el.scrollTop = scroll;
  const repaint = () => review.set({ ...(review() || {}) });
  el.querySelectorAll('[data-review-target]').forEach(b => b.addEventListener('click', () => {
    chosen.set(d.slug, b.dataset.reviewTarget);
    // The diff of the other target is not read yet: its header shows at once, the files as a skeleton
    readings.delete(d.slug); // the reading kept is that of the target left
    review.set({ ...r, target: b.dataset.reviewTarget, range: null });
    refreshReview(d, true);
  }));
  const viewerOptions = { title: `${range?.baseName} → ${range?.headName || 'HEAD'}`, range: range && { base: range.mergeBase, head: range.head, baseName: range.baseName, headName: range.headName } };
  const menu = (b, f) => b.addEventListener('contextmenu', e => { e.preventDefault(); pathMenu({ dataset: { path: f.path }, textContent: '' }, e.clientX, e.clientY); });
  // Without a guide: the files of the diff, in their order
  el.querySelectorAll('[data-review-file]').forEach(b => {
    const f = files[+b.dataset.i];
    b.addEventListener('click', () => openViewer(f.path, files.map(x => x.path), files.indexOf(f), { ...viewerOptions, files }));
    menu(b, f);
  });
  // With a guide: the editor follows the reading path (steps, then the files outside it)
  el.querySelectorAll('[data-review-entry]').forEach(b => {
    const n = +b.dataset.reviewEntry, f = path.entries[n].file;
    b.addEventListener('click', () => openViewer(f.path, path.entries.map(e => e.file.path), n, {
      ...viewerOptions, files,
      guide: { path, isRead: k => readSteps(d.slug, r.target, guide).has(k), toggleRead: k => toggleRead(d.slug, r.target, guide, k) },
    }));
    menu(b, f);
  });
  el.querySelectorAll('[data-review-read]').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation();
    unfolded.delete(`${d.slug}|${target}|${b.dataset.reviewRead}`); // back to the default: a read step folds
    toggleRead(d.slug, target, guide, +b.dataset.reviewRead);
  }));
  el.querySelectorAll('[data-review-step]').forEach(h => h.addEventListener('click', () => {
    const key = `${d.slug}|${target}|${h.dataset.reviewStep}`;
    unfolded.set(key, !h.parentElement.querySelector('.rv-step-body'));
    repaint();
  }));
  el.querySelectorAll('[data-review-ask]').forEach(b => b.addEventListener('click', async () => {
    asking.set(d.slug, { target: r.target, at: Date.now() });
    repaint();
    try {
      await requestGuide(d.slug, {
        target: r.target, dir: (targets.folders.find(f => f.id === r.target) || targets.folders[0]).dir, baseName: range.baseName, headName: range.headName, mergeBase: range.mergeBase, head: range.head, fingerprint: range.fingerprint,
        files: files.map(f => ({ rel: f.rel, state: f.state, insertions: f.insertions, deletions: f.deletions })),
      });
    } catch (e) { asking.delete(d.slug); repaint(); alert(t('side.review.guide.askFailed', { message: e.message })); }
  }));
}
