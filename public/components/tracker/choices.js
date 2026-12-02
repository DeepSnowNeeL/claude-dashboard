// Tracker profiles a session can be given: the "Tracker" select of the New session page and the menu of the header
// pill. The list comes from the engine (`availableProfiles()` of trackers.mjs): built-in profiles, then the full
// profiles composed with /tracker known to the installation.
import { esc } from '../../core/dom.js';
import { t } from '../../i18n/index.js';

/** Where a profile is saved, in a few words ("repo acme-api", "installation default"); '' for a built-in one. */
export function originLabel(p) {
  if (p.origin === 'library') return t('tracker.origin.library');
  if (p.origin === 'installation') return t('tracker.origin.installation');
  if (p.origin === 'install-repo') return t('tracker.origin.installRepo', { repo: p.where || '' });
  if (p.origin === 'repo') return t('tracker.origin.repo', { repo: p.where || '' });
  return '';
}

/** "Project tracker (🛠️ Dev tracker)": the first choice, the folder's profile. */
export const projectLabel = project => (project ? t('tracker.choice.project', { name: `${project.icon} ${project.name}` }) : t('tracker.choice.projectPlain'));

/** Options of the select: the project's (value ''), then built-in profiles, then composed ones, in groups. */
export function profileOptionsHtml({ profiles, project }, selected = '') {
  const option = p => `<option value="${esc(p.id)}" title="${esc(p.description || '')}" ${p.id === selected ? 'selected' : ''}>${esc(`${p.icon} ${p.name}`)}${originLabel(p) ? ` · ${esc(originLabel(p))}` : ''}</option>`;
  const builtIn = profiles.filter(p => p.origin === 'built-in'), composed = profiles.filter(p => p.origin !== 'built-in');
  return `<option value="" ${selected ? '' : 'selected'}>${esc(projectLabel(project))}</option>`
    + `<optgroup label="${esc(t('tracker.choice.builtIn'))}">${builtIn.map(option).join('')}</optgroup>`
    + (composed.length ? `<optgroup label="${esc(t('tracker.choice.composed'))}">${composed.map(option).join('')}</optgroup>` : '');
}
