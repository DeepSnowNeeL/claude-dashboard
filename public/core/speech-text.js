// Text of a Claude answer made fit to be read aloud (spec docs/specs/2026-12-01-text-to-speech.md): what a voice
// would stumble on is shortened (paths, addresses, symbols), and long blocks are split into sentences, as Chrome cuts
// long utterances. Pure: tested in tests/speech-text.test.mjs.

export const MAX_CHUNK = 200;

const URL_RE = /\bhttps?:\/\/([^\s/:]+)[^\s]*/gi;
// A path: segments separated by / or \ with a name at the end (`server/tts.mjs`, `E:\a\b`); read by its name
const PATH_RE = /(?:[A-Za-z]:)?(?:[\w.@~-]*[\\/])+([\w.@-]+)/g;
// Pictographs, arrows and box symbols the voices read as their Unicode name ("check mark", "right arrow")
const SYMBOLS_RE = /[\p{Extended_Pictographic}\u2190-\u21ff\u2300-\u23ff\u2500-\u27bf\u2b00-\u2bff\ufe0f\u200d]/gu;

/** Text of one block as it should be read. */
export function speakable(text) {
  return String(text || '')
    .replace(URL_RE, '$1')
    // A file name or a deeper path; not 3/4, 01/12/2026 nor et/ou
    .replace(PATH_RE, (all, name) => (/[a-z]/i.test(all) && (name.includes('.') || all.split(/[\\/]/).length > 2) ? name : all))
    .replace(SYMBOLS_RE, ' ')
    .replace(/[*_`#|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Pieces of at most `max` characters, cut after a sentence, else after a comma, else between words. */
export function sentences(text, max = MAX_CHUNK) {
  const out = [];
  const push = piece => {
    piece = piece.trim();
    if (!piece) return;
    const last = out.length - 1;
    if (last >= 0 && out[last].length + 1 + piece.length <= max) out[last] += ` ${piece}`;
    else out.push(piece);
  };
  for (const sentence of String(text || '').split(/(?<=[.!?…:;])\s+/)) {
    if (sentence.length <= max) { push(sentence); continue; }
    for (const part of sentence.split(/(?<=,)\s+/)) {
      if (part.length <= max) { push(part); continue; }
      let line = '';
      for (const word of part.split(/\s+/)) {
        if (line && line.length + 1 + word.length > max) { push(line); line = ''; }
        line = line ? `${line} ${word}` : word;
      }
      push(line);
    }
  }
  return out;
}
