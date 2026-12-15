// Dialog shown when a message is sent to a session whose folder is gone (worktree deleted): recreate the worktree, or
// use another folder. Only at that moment: the history of such a session stays readable without any folder.
import { esc } from '../../core/dom.js';
import { projects, serverMode } from '../../core/state.js';
import { readMissingFolder, relocateFolder } from '../../services/sessions.js';
import { readBranches } from '../../services/projects.js';
import { t } from '../../i18n/index.js';

/**
 * Runs `run` (the sending of a message). If the engine answers that the session's folder is gone, asks the developer
 * how to continue, then runs it again.
 * @param {{slug: string, title?: string}} d session
 * @param {() => Promise<unknown>} run the call that sends the message
 * @returns {Promise<boolean>} false when the developer cancelled (nothing sent)
 * @throws {Error} any other failure of `run`
 */
export async function sendWithFolder(d, run) {
  try { await run(); return true; } catch (e) {
    if (!e.data?.folderMissing) throw e;
  }
  const { info } = await readMissingFolder(d.slug);
  if (info && !(await askFolder(d, info))) return false;
  await run();
  return true;
}

/** The dialog; resolves true once the session has a folder again, false on cancel. */
function askFolder(d, info) {
  return new Promise(resolve => {
    document.querySelector('.modal-backdrop')?.remove();
    const state = info.state, branch = info.branch;
    // The branch can be taken again as is (kept locally or on origin), unless git already has it open elsewhere
    const known = !!(state && (state.local || state.remote));
    const blocked = state?.worktree || null;
    const recreate = !info.repo ? `<p class="m">${t('conversation.folderMissing.noRepo')}</p>`
      : blocked ? `<p class="m">${t('conversation.folderMissing.alreadyOpen', { branch: esc(branch), path: esc(blocked) })}</p>
          <div class="fm-row"><button class="btn on" data-folder="${esc(blocked)}">${t('conversation.folderMissing.useThatFolder')}</button></div>`
      : `<p class="m">${known ? t(state.local ? 'conversation.folderMissing.branchLocal' : 'conversation.folderMissing.branchRemote', { branch: esc(branch) })
          : branch ? t('conversation.folderMissing.branchGone', { branch: esc(branch) }) : t('conversation.folderMissing.branchUnknown')}
          <br>${t('conversation.folderMissing.recreateAt', { path: esc(info.cwd) })}</p>
          <div class="fm-row" ${known ? 'hidden' : ''}>
            <label>${t('conversation.folderMissing.branchName')} <input id="fm-branch" value="${esc(branch || '')}" autocomplete="off" spellcheck="false"></label>
            <label>${t('conversation.folderMissing.base')} <input id="fm-base" list="fm-bases" placeholder="${esc(t('conversation.folderMissing.basePlaceholder'))}" autocomplete="off" spellcheck="false"></label>
            <datalist id="fm-bases"></datalist>
          </div>
          <div class="fm-row"><button class="btn on" data-recreate>${t('conversation.folderMissing.recreateButton')}</button></div>`;
    const folders = projects().flatMap(p => p.worktrees.map(w => w.path));
    // Native folder picker of the app (the browser cannot give a real path); elsewhere the path is typed or taken from the list
    const canBrowse = !serverMode() && !!window.desktop?.chooseFolder;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal folder-missing" role="dialog"><button class="close-x" title="${t('common.closeEsc')}">×</button>
      <h3>❗ ${t('conversation.folderMissing.title')}</h3>
      <p class="m">${t('conversation.folderMissing.hint')}</p>
      <div class="fm-option"><h4>↻ ${t('conversation.folderMissing.recreate')}</h4>${recreate}</div>
      <div class="fm-option"><h4>📁 ${t('conversation.folderMissing.other')}</h4>
        <p class="m">${t('conversation.folderMissing.otherHint')}</p>
        <div class="fm-row"><input id="fm-folder" list="fm-folders" placeholder="${esc(t('conversation.folderMissing.folderPlaceholder'))}" value="${esc(info.repo || '')}" autocomplete="off" spellcheck="false">
          <datalist id="fm-folders">${folders.map(f => `<option value="${esc(f)}">`).join('')}</datalist>
          ${canBrowse ? `<button class="btn" data-browse>${t('conversation.folderMissing.browse')}</button>` : ''}</div>
        <div class="fm-row">
          <button class="btn on" data-folder-input>${t('conversation.folderMissing.useFolder')}</button></div>
      </div>
      <div class="fm-error" hidden></div>
      <div class="fm-foot"><button class="btn" data-cancel>${t('conversation.folderMissing.cancel')}</button></div></div>`;
    const finish = ok => { backdrop.remove(); resolve(ok); };
    const error = backdrop.querySelector('.fm-error');
    // One attempt at a time: the buttons wait for the engine (a checkout can take a while)
    const attempt = async body => {
      backdrop.querySelectorAll('button').forEach(b => { b.disabled = true; });
      error.hidden = false; error.textContent = t('conversation.folderMissing.working');
      try { await relocateFolder(d.slug, body); finish(true); } catch (e) {
        error.textContent = e.message;
        backdrop.querySelectorAll('button').forEach(b => { b.disabled = false; });
      }
    };
    backdrop.addEventListener('click', e => { if (e.target === backdrop) finish(false); });
    backdrop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); finish(false); } });
    backdrop.querySelector('.close-x').onclick = () => finish(false);
    backdrop.querySelector('[data-cancel]').onclick = () => finish(false);
    backdrop.querySelector('[data-recreate]')?.addEventListener('click', () => attempt({
      mode: 'recreate', branch: backdrop.querySelector('#fm-branch').value.trim(), base: backdrop.querySelector('#fm-base').value.trim(),
    }));
    backdrop.querySelector('[data-folder]')?.addEventListener('click', e => attempt({ mode: 'folder', folder: e.currentTarget.dataset.folder }));
    backdrop.querySelector('[data-browse]')?.addEventListener('click', async () => {
      // An app started before the picker existed has no handler: the path stays typed
      const picked = await window.desktop.chooseFolder().catch(() => null);
      window.desktop.restoreFocus?.(); // after the native dialog, the page no longer gets the keyboard
      if (picked) backdrop.querySelector('#fm-folder').value = picked;
    });
    backdrop.querySelector('[data-folder-input]').addEventListener('click', () => attempt({ mode: 'folder', folder: backdrop.querySelector('#fm-folder').value.trim() }));
    document.body.append(backdrop);
    backdrop.querySelector('[data-recreate], [data-folder], #fm-folder')?.focus();
    // Bases offered for a branch that no longer exists
    if (info.repo && !known) readBranches(info.repo).then(l => {
      backdrop.querySelector('#fm-bases').innerHTML = l.filter(b => b.main).map(b => `<option value="${esc(b.name)}">`).join('');
      const base = backdrop.querySelector('#fm-base');
      if (base && !base.value) base.value = l.find(b => b.main)?.name || '';
    }).catch(() => {});
  });
}
