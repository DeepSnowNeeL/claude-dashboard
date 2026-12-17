import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanQuickReplies, replyText, MAX_REPLIES, MAX_LABEL } from '../public/core/quick-replies.js';

test('keeps label and text, drops a text equal to the label or empty', () => {
  assert.deepEqual(cleanQuickReplies([{ label: ' go ', text: '' }, { label: 'détaille', text: ' explique-moi plus ' }, { label: 'x', text: 'x' }]),
    [{ label: 'go' }, { label: 'détaille', text: 'explique-moi plus' }, { label: 'x' }]);
});

test('drops rows without a label and anything that is not a list', () => {
  assert.deepEqual(cleanQuickReplies([{ label: '  ', text: 'orphan' }, null, 'go']), []);
  assert.deepEqual(cleanQuickReplies({ label: 'go' }), []);
});

test('caps the number of rows and the label length', () => {
  const many = cleanQuickReplies(Array.from({ length: 50 }, (_, i) => ({ label: `r${i}` })));
  assert.equal(many.length, MAX_REPLIES);
  assert.equal(cleanQuickReplies([{ label: 'a'.repeat(100) }])[0].label.length, MAX_LABEL);
});

test('a reply sends its text, otherwise its label', () => {
  assert.equal(replyText({ label: 'go' }), 'go');
  assert.equal(replyText({ label: 'détaille', text: 'explique-moi' }), 'explique-moi');
});
