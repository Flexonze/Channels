import type {Episode, Level, Mode, Question, ShortSpec, VoiceLine} from './types';

export const FPS = 30;

// Everything sits on a musical grid: 120 beats a minute, so a beat is 15
// frames, a bar 60, and the timer's seconds fall on every other beat. The
// score (scripts/score.py) is written to this timeline, which is why a reveal
// always lands on the beat.
export const HALF_BAR = 30;
export const BAR = 60;
const snap = (frames: number, grid: number) => Math.ceil(frames / grid) * grid;

// ---------- frame budgets ----------

// Minimum lengths. An answer stays up until its narration is done, so a
// question with a spoken fact runs longer than one without.
export const TIMING = {
  intro: 78,
  level: 62,
  outro: 250,
  subscribe: 150,
  long: {enter: 14, reveal: 10, hold: 48, tail: 12},
  speed: {enter: 8, reveal: 7, hold: 30, tail: 6},
  short: {enter: 10, reveal: 8, hold: 34, tail: 6},
};

// A Short is a circle. The first question is already on screen and settled at
// frame 0, and its entrance plays at the very end instead, so the last answer
// runs into the first question with no card in between. LEAD is how long that entrance takes: one beat, so the
// video starts on a beat as well.
export const LEAD = 15;

// Episodes without a mode were made before 2026-12-15 and are never rendered
// again. Their timings stay so qp stats can read their retention curves.
const OLD_LONG = {intro: 84, level: 60, enter: 15, reveal: 12, hold: 66, holdFact: 108, outro: 240, endScreen: 600};
const OLD_SHORT = {hook: 50, enter: 10, reveal: 10, hold: 45, end: 230};
const OLD_LOOP = {enter: 10, reveal: 10, hold: 54};

export type QuestionTiming = {enter: number; think: number; reveal: number; hold: number};
// A narration line and when it starts, in frames from the segment's start.
export type Cue = {line: VoiceLine; at: number};

export type Segment =
  | {kind: 'intro'; from: number; dur: number; cues?: Cue[]}
  | {kind: 'level'; from: number; dur: number; level: Level; index: number; cues?: Cue[]}
  | {kind: 'question'; from: number; dur: number; q: Question; n: number; level: Level; timing: QuestionTiming; firstOfLevel: boolean; before: number; worth: number; claim?: string; cues?: Cue[]}
  | {kind: 'outro'; from: number; dur: number; cues?: Cue[]}
  | {kind: 'subscribe'; from: number; dur: number; cues?: Cue[]}
  | {kind: 'end-screen'; from: number; dur: number; cues?: Cue[]}
  | {kind: 'hook'; from: number; dur: number; cues?: Cue[]}
  | {kind: 'short-end'; from: number; dur: number; cues?: Cue[]};

type WithoutFrom<T> = T extends unknown ? Omit<T, 'from'> : never;
export type Timeline = {segments: Segment[]; duration: number};

const levelOf = (ep: Episode, q: Question) => ep.levels.find((l) => l.key === q.level)!;

const builder = () => {
  const segments: Segment[] = [];
  let at = 0;
  return {
    segments,
    push: (s: WithoutFrom<Segment>) => {
      segments.push({...s, from: at} as Segment);
      at += s.dur;
    },
    get duration() {
      return at;
    },
  };
};

// ---------- points ----------

export const LEVEL_POINTS = {easy: 1, medium: 2, hard: 3, impossible: 5} as const;

// In the reveal games the picture starts unreadable, so an answer before
// halfway counts double.
export const doubles = (mode?: Mode) => mode === 'blur' || mode === 'zoom';
export const worth = (mode: Mode | undefined, q: Question) => LEVEL_POINTS[q.level] * (doubles(mode) ? 2 : 1);
export const perfectScore = (ep: Episode) => ep.questions.reduce((n, q) => n + worth(ep.mode, q), 0);

// ---------- narration ----------

const line = (ep: Episode, key: string) => ep.voice?.lines[key];
const GAP = 7; // frames between two lines
const THINK = 105; // the least time left after a question that's read out loud

// Extra half bars, spread evenly over n questions.
const extra = (pace: number, i: number, n: number) => (Math.floor(((i + 1) * pace) / n) - Math.floor((i * pace) / n)) * HALF_BAR;

// The lines said from the reveal on, and how long the answer has to stay up.
const revealCues = (ep: Episode, rv: number, keys: (string | undefined)[], t: {reveal: number; hold: number; tail: number}) => {
  const cues: Cue[] = [];
  let at = rv + 10; // the answer lands on the beat, and the host comes in once it has rung
  for (const key of keys) {
    const l = key ? line(ep, key) : undefined;
    if (!l) continue;
    cues.push({line: l, at});
    at += l.frames + GAP;
  }
  const spoken = cues.length ? at - GAP - rv - t.reveal + t.tail : 0;
  return {cues, hold: Math.max(t.hold, spoken)};
};

const opening = (ep: Episode, key: string, at: number, min: number, tail: number) => {
  const l = line(ep, key);
  return {cues: l ? [{line: l, at}] : [], dur: snap(Math.max(min, l ? at + l.frames + tail : 0), BAR)};
};

// When a song clip starts, in frames from its question's start, and how long it
// runs: with the timer, or once the host has said a Short's opening line.
export const clipOf = (s: Extract<Segment, {kind: 'question'}>): {at: number; frames: number} | null => {
  if (s.q.media.kind !== 'audio' || s.q.rival) return null;
  const {enter, think} = s.timing;
  const spoken = (s.cues ?? []).filter((c) => c.at < enter + 10).map((c) => c.at + c.line.frames + 4);
  const at = Math.max(enter, ...spoken);
  return {at, frames: Math.min(enter + think - at, Math.round(s.q.media.seconds * FPS))};
};

// ---------- long video ----------

const oldLong = (ep: Episode): Timeline => {
  const b = builder();
  b.push({kind: 'intro', dur: OLD_LONG.intro});
  let current: string | null = null;
  ep.questions.forEach((q, i) => {
    const level = levelOf(ep, q);
    const firstOfLevel = q.level !== current;
    if (firstOfLevel) {
      current = q.level;
      b.push({kind: 'level', dur: OLD_LONG.level, level, index: ep.levels.indexOf(level)});
    }
    const timing = {enter: OLD_LONG.enter, think: level.seconds * FPS, reveal: OLD_LONG.reveal, hold: q.fact ? OLD_LONG.holdFact : OLD_LONG.hold};
    b.push({kind: 'question', dur: timing.enter + timing.think + timing.reveal + timing.hold, q, n: i + 1, level, timing, firstOfLevel, before: 0, worth: 1});
  });
  b.push({kind: 'outro', dur: OLD_LONG.outro});
  b.push({kind: 'end-screen', dur: OLD_LONG.endScreen});
  return {segments: b.segments, duration: b.duration};
};

export const longTimeline = (ep: Episode): Timeline => {
  if (!ep.mode) return oldLong(ep);
  const b = builder();
  const t = ep.mode === 'speed' ? TIMING.speed : TIMING.long;
  b.push({kind: 'intro', ...opening(ep, 'intro', 10, TIMING.intro, 6)});
  let current: string | null = null;
  let score = 0;
  ep.questions.forEach((q, i) => {
    const level = levelOf(ep, q);
    const firstOfLevel = q.level !== current;
    const index = ep.levels.indexOf(level);
    if (firstOfLevel) {
      current = q.level;
      // Level 1 gets no card: a third of viewers leave in the first 30
      // seconds, so the first question comes straight after the intro.
      if (index > 0) b.push({kind: 'level', level, index, ...opening(ep, `level:${index + 1}`, 14, TIMING.level, 8)});
    }
    const claim = line(ep, `claim:${i}`);
    const aside = line(ep, `aside:${i}`);
    // A question read out loud (trivia) leaves time to think after it.
    const read = claim && q.media.kind === 'text' ? 6 + claim.frames + THINK : 0;
    const rv = snap(Math.max(level.seconds * FPS, read), HALF_BAR);
    const r = revealCues(ep, rv, [`answer:${i}`], t);
    const grid = ep.mode === 'speed' ? HALF_BAR : BAR;
    const dur = snap(rv + t.reveal + r.hold, grid) + extra(ep.pace ?? 0, i, ep.questions.length);
    const timing = {enter: t.enter, think: rv - t.enter, reveal: t.reveal, hold: dur - rv - t.reveal};
    const pts = worth(ep.mode, q);
    const asideAt = Math.max(40, claim ? 6 + claim.frames + GAP : 0); // never over the claim
    b.push({
      kind: 'question',
      dur,
      q,
      n: i + 1,
      level,
      timing,
      firstOfLevel,
      before: score,
      worth: pts,
      ...(q.claim ? {claim: q.claim} : {}),
      // An aside waits a moment, and only runs if it's over before the last second.
      cues: [...(claim ? [{line: claim, at: 6}] : []), ...(aside && asideAt + aside.frames < rv - FPS ? [{line: aside, at: asideAt}] : []), ...r.cues],
    });
    score += pts;
  });
  b.push({kind: 'outro', ...opening(ep, 'outro', 16, TIMING.outro, 30)});
  b.push({kind: 'subscribe', ...opening(ep, 'subscribe', 12, TIMING.subscribe, 45)});
  return {segments: b.segments, duration: b.duration};
};

// ---------- Shorts ----------

export const oldShortQuestions = (ep: Episode) => ep.short!.picks.map((i) => ep.questions[i]);

const oldShort = (ep: Episode): Timeline => {
  const b = builder();
  const s = ep.short!;
  const t = s.loop ? OLD_LOOP : OLD_SHORT;
  if (!s.loop) b.push({kind: 'hook', dur: OLD_SHORT.hook});
  let current: string | null = null;
  oldShortQuestions(ep).forEach((q, i) => {
    const timing = {enter: t.enter, think: s.seconds * FPS, reveal: t.reveal, hold: t.hold};
    const firstOfLevel = q.level !== current;
    current = q.level;
    b.push({kind: 'question', dur: timing.enter + timing.think + timing.reveal + timing.hold, q, n: i + 1, level: levelOf(ep, q), timing, firstOfLevel, before: 0, worth: 1});
  });
  if (!s.loop) b.push({kind: 'short-end', dur: OLD_SHORT.end});
  return {segments: b.segments, duration: b.duration};
};

// The game a Short's questions play.
export const shortMode = (ep: Episode, s: ShortSpec): Mode => {
  if (s.kind === 'real-or-fake') return 'real-or-fake';
  if (s.kind === 'choices') return 'choices';
  return ep.mode === 'speed' ? 'classic' : (ep.mode ?? 'classic');
};

export const shortTimeline = (ep: Episode, spec?: ShortSpec): Timeline => {
  if (!spec) return oldShort(ep);
  const t = TIMING.short;
  const k = spec.kind;
  const asked = spec.items.map((item, i) => {
    const q = item.options ? {...ep.questions[item.q], options: item.options} : ep.questions[item.q];
    const claim = item.claim ?? q.claim;
    const hook = i === 0 ? line(ep, `${k}:hook`) : undefined;
    const said = line(ep, `${k}:claim:${i}`);
    const enter = i === 0 ? LEAD : t.enter;
    const hookAt = LEAD + 2; // the second frame a viewer sees
    const claimAt = hook ? hookAt + hook.frames + 4 : 5;
    // The first question also carries the opening line, and never reveals
    // before the lines are finished.
    const spokenTo = said ? claimAt + said.frames : hook ? hookAt + hook.frames : 0;
    // A song waits for the host, so the timer waits for the song.
    const song = q.media.kind === 'audio' && k !== 'missing-letters' ? Math.round(q.media.seconds * FPS) : 0;
    const rv = snap(Math.max(spec.seconds * FPS + (i === 0 ? LEAD : 0), spokenTo + (q.media.kind === 'text' ? 60 : 20), spokenTo ? spokenTo + 4 + song : 0), HALF_BAR);
    const r = revealCues(ep, rv, [`${k}:answer:${i}`], t);
    const cues = [...(hook ? [{line: hook, at: hookAt}] : []), ...(said ? [{line: said, at: claimAt}] : []), ...r.cues];
    return {q, i, claim, enter, rv, cues, dur: snap(rv + t.reveal + r.hold, HALF_BAR)};
  });
  // The music repeats every two bars, so a whole number of those loops.
  const total = asked.reduce((n, x) => n + x.dur, 0);
  const spare = (snap(total, BAR * 2) - total) / HALF_BAR;
  const b = builder();
  asked.forEach(({q, i, claim, enter, rv, cues, dur: d}) => {
    const dur = d + extra(spare, i, asked.length);
    b.push({
      kind: 'question',
      dur,
      q,
      n: i + 1,
      level: levelOf(ep, q),
      timing: {enter, think: rv - enter, reveal: t.reveal, hold: dur - rv - t.reveal},
      firstOfLevel: i === 0,
      before: i,
      worth: 1,
      ...(claim ? {claim} : {}),
      cues,
    });
  });
  return {segments: b.segments, duration: b.duration};
};

// "40 logos", or rounds in higher or lower, where every question has two.
// "71 songs", not "71 90s songs": the title next to it says which ones.
export const afterNumber = (noun: string) => noun.replace(/^\d+s /, '');
export const countLabel = (ep: Episode) => (ep.mode === 'higher-lower' ? `${ep.questions.length} rounds of ${ep.noun}` : `${ep.questions.length} ${afterNumber(ep.noun)}`);

const stamp = (frames: number) => {
  const s = Math.floor(frames / FPS);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// YouTube chapters: must start at 0:00, at least three, each 10 s or longer.
export const chapters = (ep: Episode) => {
  const {segments} = longTimeline(ep);
  const name = (i: number, l: Level) => `Level ${i + 1}: ${l.key[0].toUpperCase()}${l.key.slice(1)}`;
  // The intro is only a few seconds, so level 1's chapter starts at 0:00.
  const out: string[] = ep.mode ? [`0:00 ${name(0, ep.levels[0])}`] : [];
  for (const s of segments) {
    if (s.kind === 'level') out.push(`${out.length ? stamp(s.from) : '0:00'} ${name(s.index, s.level)}`);
    if (s.kind === 'outro') out.push(`${stamp(s.from)} How did you do?`);
  }
  return out;
};
