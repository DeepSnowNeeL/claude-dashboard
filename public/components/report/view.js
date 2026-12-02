// Activity report window: mounts its parts, follows the address (#week/2026-12-02) and keeps the report fresh.
// Spec: docs/specs/2026-12-02-activity-reports.md.
import { effect } from '../../core/signals.js';
import { view, report, readAddress, loadReport, loadReportSettings } from '../../services/reports.js';
import { mountToolbar } from './toolbar.js';
import { mountPeriod } from './period.js';
import { mountSubjects } from './subjects.js';

export function mountReport(el) {
  el.innerHTML = '<header class="rp-top"></header><main class="rp-main"><div class="rp-head-zone"></div><div class="rp-subjects"></div></main>';
  mountToolbar(el.querySelector('.rp-top'));
  mountPeriod(el.querySelector('.rp-head-zone'));
  mountSubjects(el.querySelector('.rp-subjects'));

  loadReportSettings();
  window.addEventListener('hashchange', readAddress);
  readAddress();
  effect(() => { view(); loadReport(); });
  // The period that contains today moves while the sessions work: read again every minute while the window shows,
  // and when it comes back to the front
  const refresh = () => { if (!document.hidden && (report()?.current || report()?.error)) loadReport(true); };
  setInterval(refresh, 60_000);
  window.addEventListener('focus', refresh);
}
