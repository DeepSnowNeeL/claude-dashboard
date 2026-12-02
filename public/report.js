// Activity report window (report.html): what moved across the sessions over a day, a week or a sprint. Bootstrap:
// sets the language, then mounts the report. Opened from the dashboard (📊 next to ⚙ Options).
import { $ } from './core/dom.js';
import { t, setLanguage, resolveLanguage, language, translateDom } from './i18n/index.js';
import { readLanguageInfo } from './services/options.js';
import { mountReport } from './components/report/view.js';

const languageInfo = await readLanguageInfo().catch(() => ({}));
setLanguage(resolveLanguage(languageInfo.setting || 'auto', navigator.language));
document.documentElement.lang = language();
translateDom(document);
document.title = t('report.windowTitle');

mountReport($('#report'));
