// The host's words on screen while they're said: a line cut into phrases that
// fit their place, each word with the frame it's spoken at.
import type {VoiceLine} from './types';

export type Phrase = {words: {w: string; at: number}[]; from: number; to: number};

// A line can spell a word one way and say it another: "{Imgur|Imager}".
export const shown = (text: string) => text.replace(/\{([^{}|]*)\|([^{}]*)\}/g, '$1');
export const said = (text: string) => text.replace(/\{([^{}|]*)\|([^{}]*)\}/g, '$2');

const size = (ws: {w: string}[]) => ws.reduce((n, x) => n + x.w.length + 1, -1);

// Phrases of at most max characters: a sentence each where it fits, cut into
// even parts where it doesn't. A very short one ("Puma.") joins the next.
export const phrases = (line: VoiceLine, max: number): Phrase[] => {
  const all = (line.words ?? []).map(([w, at]) => ({w, at}));
  const sentences: (typeof all)[] = [[]];
  for (const x of all) {
    sentences[sentences.length - 1].push(x);
    if (/[.!?…]["'”’)]*$/.test(x.w)) sentences.push([]);
  }
  const parts: (typeof all)[] = [];
  for (const s of sentences.filter((x) => x.length)) {
    const want = size(s) / Math.ceil(size(s) / max);
    let cur: typeof all = [];
    s.forEach((x, i) => {
      if (cur.length && size([...cur, x]) > max) {
        parts.push(cur);
        cur = [];
      }
      cur.push(x);
      const left = size(s.slice(i + 1));
      if (left > 0 && size(s) > max && (size(cur) >= want || (size(cur) >= want * 0.65 && /[,:;]$/.test(x.w))) && left > 6) {
        parts.push(cur);
        cur = [];
      }
    });
    if (cur.length) parts.push(cur);
  }
  const joined: (typeof all)[] = [];
  for (const p of parts) {
    const last = joined[joined.length - 1];
    if (last && size(last) <= 14 && size([...last, ...p]) <= max) last.push(...p);
    else joined.push([...p]);
  }
  return joined.map((ws, i) => ({words: ws, from: i ? ws[0].at : 0, to: joined[i + 1]?.[0].at ?? line.frames + 4}));
};
