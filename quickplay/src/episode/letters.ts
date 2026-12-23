// The missing letters game: which letters of a name are hidden, and the one
// given back as a hint. Vowels go first, then consonants spread through the
// word, until about two thirds are gone. With only the vowels hidden it was
// too easy: "SH_Z_M" had one letter left to find after the hint.

const VOWEL = /[AEIOUÀ-ÅÈ-ÏÒ-ÖÙ-ÜĀĒĪŌŪ]/;
const LETTER = /\p{L}/u;

// A leading "The" is shown whole: hidden, it only wastes the hint.
export const article = (answer: string) => /^(the|an?) (?=\S)/i.exec(answer)?.[0].length ?? 0;

// How far into the timer the hint comes.
export const HINT_AT = 0.7;

export const maskOf = (answer: string): {chars: string[]; hidden: boolean[]; hint: number} => {
  const chars = [...answer.toUpperCase()];
  const from = article(answer);
  const letters = chars.flatMap((c, i) => (i >= from && LETTER.test(c) ? [i] : []));
  const n = letters.length;
  const want = Math.min(Math.max(4, Math.round(n * 0.65)), n - (n >= 8 ? 3 : 2));
  const hidden = chars.map((c, i) => i >= from && VOWEL.test(c));
  const run = () => hidden.reduce((s, h) => ({now: h ? s.now + 1 : 0, max: Math.max(s.max, h ? s.now + 1 : 0)}), {now: 0, max: 0}).max;
  while (hidden.filter(Boolean).length < want) {
    // Never a word's first letter. The one that leaves the shortest gap, and
    // the later one of two: the start of a name says the most.
    const free = letters.filter((i) => !hidden[i] && i > from && LETTER.test(chars[i - 1]));
    if (!free.length) break;
    const gap = (i: number) => {
      hidden[i] = true;
      const r = run();
      hidden[i] = false;
      return r;
    };
    hidden[free.sort((a, b) => gap(a) - gap(b) || b - a)[0]] = true;
  }
  return {chars, hidden, hint: hidden.indexOf(true)};
};
