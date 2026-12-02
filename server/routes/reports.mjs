// Activity reports: state of the merge requests a report lists, read through the forge CLIs (server/forge.mjs). The
// report itself comes from the engine (GET /api/reports, relayed). Read only.
// Spec: docs/specs/2026-12-02-activity-reports.md.
import { sendJson } from '../../common.mjs';
import { mrStatus } from '../forge.mjs';
import { cleanMrUrls } from '../../public/core/mr-url.js';

export default {
  // `urls`: JSON array of merge request URLs → `{ url: { forge, number, title, state, draft, ci } }`; a request the
  // forge could not give (CLI missing, not logged in) only has `forge`, `number` and `unknown`
  'GET /api/reports/mrs': async (req, res, { url }) => {
    let urls = [];
    try { urls = cleanMrUrls(JSON.parse(url.searchParams.get('urls') || '[]'), 60); } catch { /* none */ }
    const states = {};
    await Promise.all(urls.map(async u => {
      const mr = await mrStatus(u).catch(() => null);
      if (!mr) return;
      states[u] = mr.problem ? { forge: mr.forge, number: mr.number, unknown: true }
        : { forge: mr.forge, number: mr.number, title: mr.title, state: mr.state, draft: mr.draft, ci: mr.ci };
    }));
    return sendJson(res, 200, states);
  },
};
