// Activity reports in the dashboard: the 📊 button next to ⚙ Options (shown when the option is on) opens the report
// window, and a session asked from that window is displayed here.
import { $ } from '../core/dom.js';
import { effect } from '../core/signals.js';
import { t } from '../i18n/index.js';
import { reportSettings, loadReportSettings, openReportWindow, listenOpenRequests } from '../services/reports.js';

export function mountReportButton() {
  const button = $('#report-footer');
  button.onclick = openReportWindow;
  effect(() => {
    button.hidden = !reportSettings()?.enabled;
    // The icon alone: with ⚙ Options and the level badge, the bottom of the list has no room for a third label
    button.textContent = '📊';
    button.title = t('report.buttonTitle');
    button.setAttribute('aria-label', t('report.button'));
  });
  loadReportSettings();
  listenOpenRequests(slug => { location.hash = slug; });
}
