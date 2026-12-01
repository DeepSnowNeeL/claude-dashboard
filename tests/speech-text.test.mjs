import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speakable, sentences } from '../public/core/speech-text.js';

test('speakable: paths read by their name, addresses by their host', () => {
  assert.equal(speakable('Voir server/tts.mjs et E:\\claude-dashboard\\server.mjs'), 'Voir tts.mjs et server.mjs');
  assert.equal(speakable('Lien https://github.com/rhasspy/piper/releases ici'), 'Lien github.com ici');
});

test('speakable: symbols and markdown leftovers dropped, spaces collapsed', () => {
  assert.equal(speakable('✓ fait → suite  **gras** `code` 🔊'), 'fait suite gras code');
  assert.equal(speakable('a | b | c'), 'a b c');
});

test('speakable: ordinary punctuation kept', () => {
  assert.equal(speakable('Les 42 tests passent, 3/4 du temps.'), 'Les 42 tests passent, 3/4 du temps.');
  assert.equal(speakable('le 01/12/2026, et/ou'), 'le 01/12/2026, et/ou');
  assert.equal(speakable('dans public/core/dom'), 'dans dom');
});

test('sentences: short text stays whole, sentences grouped up to the limit', () => {
  assert.deepEqual(sentences('Un. Deux. Trois.'), ['Un. Deux. Trois.']);
  assert.deepEqual(sentences('Aaaa. Bbbb. Cccc.', 12), ['Aaaa. Bbbb.', 'Cccc.']);
});

test('sentences: a long sentence is cut at commas, then between words', () => {
  assert.deepEqual(sentences('un deux, trois quatre', 10), ['un deux,', 'trois', 'quatre']);
  const long = Array.from({ length: 80 }, (_, i) => `mot${i}`).join(' ');
  const out = sentences(long, 50);
  assert.ok(out.every(p => p.length <= 50));
  assert.equal(out.join(' '), long);
});

test('sentences: empty text gives nothing', () => {
  assert.deepEqual(sentences('   '), []);
});
