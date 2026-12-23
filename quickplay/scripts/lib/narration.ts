// What the host says, line by line. Keys match the ones the timeline looks up
// (src/episode/timeline.ts).
//
// The good lines are written for the episode: line and aside on a question,
// and host for everything else. What's here fills the gaps, so an episode
// with none of that still has a host, only a plainer one.
import {afterNumber, doubles, LEVEL_POINTS, perfectScore} from '../../src/episode/timeline';
import {openingOf} from '../../src/episode/shorts';
import type {Mode, Question} from '../../src/episode/types';
import {EpisodeFile, topic} from './data';
import {rng} from './util';

const pick = <T>(options: T[], seed: string) => options[Math.floor(rng(seed)() * options.length)];
const PEOPLE = /celebrities|youtubers|footballers|players|actors|singers|rappers|leaders|people/;

const INTROS: Record<Mode, (n: number, noun: string, s: number) => string[]> = {
  classic: (n, noun) => [`Okay, ${n} ${noun}. They start out easy. They do not stay that way.`, `${n} ${noun}, four levels. Let's see how far you get.`],
  speed: (n, noun, s) => [`${n} ${noun}, and you get ${s} seconds for each one. Ready? Go.`, `Alright, this one's fast. ${n} ${noun}, ${s} seconds each.`],
  blur: (n, noun) => [`Okay, I can't find my glasses, and I've got ${n} ${noun} to get through. Help me out.`, `${n} ${noun}, and every one of them is out of focus. Get it early, and it's double points.`],
  zoom: (n, noun) => [`Okay, ${n} ${noun}, and I've zoomed in way too far on every single one.`, `${n} ${noun}, from way too close. Get it early, and it's double points.`],
  'real-or-fake': (n, noun) => [`I've got ${n} ${noun} here, and I'm going to lie to you about some of them.`, `${n} ${noun}. I'll give you a name. You tell me if I'm lying.`],
  'higher-lower': (_n, noun) => [`Two ${noun} at a time. All you have to do is tell me ${PEOPLE.test(noun) ? 'who' : 'which one'} people look up more.`, `Okay, ${PEOPLE.test(noun) ? "who's" : "which one's"} more famous? Wikipedia has the numbers, so there's no arguing.`],
  choices: (n, noun) => [`${n} ${noun}, and I'll even give you four options. How hard can it be?`, `Okay, ${n} ${noun}. The answer's always on the screen. You just have to pick it.`],
};

const LEVELS: Record<number, string[]> = {
  // The subscribe ask goes here, about two minutes in, where half the viewers still are.
  2: ["Warm-up's over. Two points each now. And there's a new one of these every day, so subscribe if you're having fun.", "Okay, level two, two points each. If you're enjoying this, subscribe. There's a new one tomorrow."],
  3: ["This is where it gets hard. Three points each.", "Level three. If you've got a perfect score, I'm impressed."],
  4: ["Last level. Five points each. You've got this.", "Okay, last few. Five points each."],
};

// Shown one way, said another (src/episode/captions.ts).
const name = (q: {answer: string; say?: string}) => (q.say ? `{${q.answer}|${q.say}}` : q.answer);
const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);
const amount = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} million` : `${Math.round(v / 1e3)} thousand`);

// A reveal nobody wrote a line for: the answer, said a few different ways, and
// the fact as it stands on screen.
const answerLine = (ep: EpisodeFile, q: Question, i: number, mode: Mode, claim: string | undefined, tell: boolean) => {
  const n = name(q);
  const seed = `${ep.id}:a${i}`;
  const fact = tell && q.fact ? ` ${q.fact}` : '';
  switch (mode) {
    case 'real-or-fake':
      return (claim === q.answer ? pick([`Yep, that's real.`, `That one's real.`, `It is! That's ${stop(n)}`], seed) : pick([`Nope. That's ${stop(n)}`, `Fake! It's ${stop(n)}`, `I made that up. It's ${stop(n)}`], seed)) + fact;
    case 'higher-lower':
      return pick([`It's ${n}, with ${amount(q.value ?? 0)}.`, `${n}. ${amount(q.value ?? 0)} views.`, `${n} takes it.`], seed) + fact;
    case 'choices':
      return pick([`It's ${'ABCD'[q.options?.indexOf(q.answer) ?? 0]}, ${stop(n)}`, stop(n), `That's ${stop(n)}`], seed) + fact;
    default:
      return pick([stop(n), stop(n), `It's ${stop(n)}`, `${n}, of course.`], seed) + fact;
  }
};

const claimLine = (q: Question, claim: string) => `${q.media.kind === 'text' ? 'Is it' : 'Is this'} ${claim === q.answer ? name(q) : claim}?`;

// A trivia question is read out loud, like on a quiz show. A country on a card
// or a line from a song isn't.
const asked = (ep: EpisodeFile, q: Question) => (q.media.kind === 'text' && topic(ep.format).source === 'trivia' ? q.media.lines.join(' ') : '');

export const script = (ep: EpisodeFile): Record<string, string> => {
  const mode = ep.mode!;
  const out: Record<string, string> = {};
  const n = ep.questions.length;
  out.intro = pick(INTROS[mode](n, afterNumber(ep.noun), ep.levels[0].seconds), `${ep.id}:intro`);
  ep.levels.forEach((l, i) => i > 0 && (out[`level:${i + 1}`] = pick(LEVELS[i + 1] ?? [`${LEVEL_POINTS[l.key]} points each now.`], `${ep.id}:l${i}`)));
  ep.questions.forEach((q, i) => {
    const said = [asked(ep, q), mode === 'real-or-fake' && q.claim ? claimLine(q, q.claim) : ''].filter(Boolean).join(' ');
    if (said) out[`claim:${i}`] = said;
    if (q.aside) out[`aside:${i}`] = q.aside;
    out[`answer:${i}`] = q.line ?? answerLine(ep, q, i, mode, q.claim, true);
  });
  out.outro = `And that's all ${n}. A perfect score was ${perfectScore(ep)}${doubles(mode) ? ', if you got every one of them early' : ''}. So, how'd you do? Tell me in the comments.`;
  out.subscribe = pick(["I'm back tomorrow with a different game. Subscribe, and I'll see you then.", "There's a new one every day, so subscribe, and I'll see you tomorrow."], `${ep.id}:sub`);

  for (const s of ep.shorts ?? []) {
    const k = s.kind;
    out[`${k}:hook`] = openingOf(ep, s).hook;
    const m: Mode = k === 'real-or-fake' || k === 'choices' ? k : k === 'mini' ? (mode === 'speed' ? 'speed' : mode) : 'classic';
    s.items.forEach((item, i) => {
      const q = item.options ? {...ep.questions[item.q], options: item.options} : ep.questions[item.q];
      const claim = item.claim ?? q.claim;
      const said = [asked(ep, q), m === 'real-or-fake' && claim ? claimLine(q, claim) : ''].filter(Boolean).join(' ');
      if (said) out[`${k}:claim:${i}`] = said;
      out[`${k}:answer:${i}`] = answerLine(ep, q, item.q, m, claim, false);
    });
  }
  // Lines written for this episode win, as long as they're for something in it.
  for (const [key, text] of Object.entries(ep.host ?? {})) if (key in out) out[key] = text;
  return out;
};
