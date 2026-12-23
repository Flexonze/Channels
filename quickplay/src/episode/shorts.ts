// What a Short says about itself the moment it starts: the game in two or
// three words, what to do, and the host saying the same. Someone who swipes
// onto it has about a second to get it, and no title card to read.
import type {Episode, ShortSpec} from './types';

export type Opening = {
  title: string[]; // "word*" is highlighted
  rule: string; // under the title
  hook: string; // the host's first words
};

// What the answers are, one and many. A logo's answer is a brand.
export const thing = (ep: Episode): [string, string] => ep.thing ?? [ep.title.highlight, ep.noun];

const COUNT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const words = (s: string) => s.split(' ').filter(Boolean);
const lead = (s: string) => s[0].toUpperCase() + s.slice(1);

export const openingOf = (ep: Episode, s: ShortSpec): Opening => {
  const name = `${ep.title.lead} ${ep.title.highlight}`;
  const title = [...words(ep.title.lead), `${ep.title.highlight}*`];
  const mode = s.kind === 'mini' ? (ep.mode ?? 'classic') : s.kind;
  switch (mode) {
    case 'real-or-fake': {
      const q = ep.questions[s.items[0].q];
      return {title: ['real', 'or', 'fake?*'], rule: `${q.media.kind === 'text' ? 'is it' : 'is this'} ${s.items[0].claim ?? q.claim}?`, hook: 'Real, or fake?'};
    }
    case 'missing-letters':
      return {title: ['guess', 'the', `${thing(ep)[0]}*`], rule: 'fill in the missing letters', hook: `Guess the ${thing(ep)[0]}. Most of the letters are missing.`};
    case 'choices':
      return {title, rule: 'a, b, c or d?', hook: `${lead(name)}. A, B, C, or D?`};
    case 'higher-lower':
      return {title: ['which', 'one', 'gets', 'looked', 'up', 'more?*'], rule: 'pick one before time runs out', hook: 'Which one gets looked up more? Pick one.'};
    case 'zoom':
      return {title, rule: 'before it zooms out', hook: `${lead(name)} before it zooms out.`};
    case 'blur':
      return {title, rule: 'before it comes into focus', hook: `${lead(name)} before it comes into focus.`};
    default:
      return {title, rule: `${s.items.length} ${ep.noun}, ${s.seconds} seconds each`, hook: `${lead(name)}. You've got ${COUNT[s.seconds] ?? s.seconds} seconds.`};
  }
};
