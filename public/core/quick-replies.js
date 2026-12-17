// Quick replies under the input: `{ label, text }`, the label on the button, the text put in the input (empty: the
// label itself). Shared by the page and the page server (`quick-replies.json`), which both clean them here.
import { t } from '../i18n/index.js';

export const MAX_REPLIES = 30;
export const MAX_LABEL = 40;
export const MAX_TEXT = 4000;

/** Valid replies only (label required, lengths capped); anything that is not a list gives an empty list. */
export function cleanQuickReplies(list) {
  return (Array.isArray(list) ? list : [])
    .map(r => ({ label: String(r?.label ?? '').trim().slice(0, MAX_LABEL), text: String(r?.text ?? '').trim().slice(0, MAX_TEXT) }))
    .filter(r => r.label)
    .slice(0, MAX_REPLIES)
    .map(r => (r.text && r.text !== r.label ? r : { label: r.label }));
}

/** Text a reply puts in the input. */
export const replyText = r => r.text || r.label;

/** Replies of the installation, otherwise the default ones of the interface language. */
export const repliesOrDefault = list => list || t('conversation.center.shortcuts').split('|').map(label => ({ label }));
