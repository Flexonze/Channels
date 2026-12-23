// The games: which one a day plays, whether a topic suits it, and the parts
// of a question only some games have (a claimed name, four choices, a rival).
import fs from 'node:fs';
import path from 'node:path';
import type {LevelKey} from '../../src/brand/tokens';
import {article} from '../../src/episode/letters';
import type {Level, Media, Mode, Question, ShortKind, ShortSpec} from '../../src/episode/types';
import {episodeDir, EpisodeFile, hasPool, History, Kind, lastUsedFn, learned, loadHistory, pool, PoolItem, Topic, topic} from './data';
import {CACHE, DATA, daysBetween, fail, readJson, rng, shuffle} from './util';

type ShortCfg = {count: number; seconds: number};
type ModeDef = {
  name: string;
  kinds: Kind[];
  minPool: number;
  needsViews?: boolean;
  facts: [number, number];
  levels: {default: Level[]} & Partial<Record<Kind, Level[]>>;
};
type FormatsFile = {
  week: Record<string, Mode>;
  topicGapDays: number;
  modes: Record<Mode, ModeDef>;
  ratios: Record<LevelKey, [number, number]>;
  seasonLeadDays?: number;
  editions?: {[day: string]: {minutes: number; kinds: Kind[]; minPool: number}};
  shorts: {perDay: number; keep?: Mode[]; longOnly?: Mode[]; mini: Partial<Record<Mode | Kind, ShortCfg>>} & Record<Exclude<ShortKind, 'mini'>, ShortCfg>;
};
export const formats = () => readJson<FormatsFile>(path.join(DATA, 'formats.json'));
export const modeDef = (m: Mode) => formats().modes[m] ?? fail(`unknown mode ${m} (data/formats.json)`);
export const MODES = () => Object.keys(formats().modes) as Mode[];

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// A day's game. Each weekday has its own (data/formats.json) until every game
// has had TRIES long videos with numbers. From then on the weekly report's
// scores count (data/learned.json, 1 is average): a game that does worse than
// average gives up some of its days to the ones that do better. It always
// keeps a quarter, so it stays tested and can come back.
export const TRIES = 2;
const KEEP = 0.25;
export const gamesTried = () => {
  const g = learned().games ?? {};
  const all = [...new Set(Object.values(formats().week))];
  return {all, scores: g, ready: all.every((m) => (g[m]?.videos ?? 0) >= TRIES)};
};
export const modeFor = (date: string): Mode => {
  const day = (shift = 0) => formats().week[DAYS[(new Date(`${date}T12:00`).getDay() + shift + 7) % 7]];
  const own = day();
  const {all, scores, ready} = gamesTried();
  if (!ready) return own;
  const score = (m: Mode) => scores[m]!.score;
  const rand = rng(`${date}:game`);
  if (rand() < Math.max(KEEP, score(own))) return own;
  // Never the same game two days running.
  const near = new Set([day(-1), day(1), ...loadHistory().episodes.filter((e) => Math.abs(daysBetween(e.date, date)) === 1).map((e) => e.mode)]);
  const better = all.filter((m) => score(m) > 1 && m !== own && !near.has(m));
  let x = rand() * better.reduce((n, m) => n + score(m), 0);
  return better.find((m) => (x -= score(m)) <= 0) ?? own;
};
// How long a day's video is when it isn't the usual nine minutes
// (formats.json, editions): since 2026-12-22 the test of a longer song quiz.
const USUAL = 9;
export const minutesFor = (date: string, t: Topic): number => {
  const e = formats().editions?.[DAYS[new Date(`${date}T12:00`).getDay()]];
  return e && e.kinds.includes(t.kind) && hasPool(t.id) && pool(t.id).length >= e.minPool ? e.minutes : USUAL;
};
// A longer video asks more questions at the same pace.
export const stretch = (levels: Level[], minutes: number): Level[] => (minutes === USUAL ? levels : levels.map((l) => ({...l, count: Math.round((l.count * minutes) / USUAL)})));
export const modeLevels = (m: Mode, kind: Kind): Level[] => modeDef(m).levels[kind] ?? modeDef(m).levels.default;

// Why a topic can't play a game, or null when it can. A topic without a pool
// is judged by its kind alone, since its pool gets built for the episode.
export const misfit = (t: Topic, m: Mode): string | null => {
  const d = modeDef(m);
  if (!d.kinds.includes(t.kind)) return `${d.name} doesn't work with ${t.kind} questions`;
  // A lyric's answer is its missing words, so other songs' titles can't stand in for it.
  if (t.source === 'lrclib' && m !== 'classic') return `lyrics only work in classic`;
  if (t.kind === 'text' && m === 'real-or-fake' && t.source !== 'trivia') return `only trivia has wrong answers written for it`;
  if (t.games && !t.games.includes(m)) return `it only plays ${t.games.join(', ')}`;
  if (!hasPool(t.id)) return null;
  const items = pool(t.id);
  if (items.length < d.minPool) return `${items.length} items, ${d.name} needs ${d.minPool}`;
  if (d.needsViews && items.filter((i) => i.wiki).length < d.minPool) return `its pool has no Wikipedia pages to count views of`;
  return null;
};

// ---------- decoys: believable wrong names ----------

// An article says he, she or they about its subject. A fake name for a photo
// comes from people the articles describe the same way, or it's a giveaway.
const pronouns = (extract = '') => {
  const n = (re: RegExp) => (extract.match(re) ?? []).length;
  const she = n(/\b(she|her|hers|actress)\b/gi);
  const he = n(/\b(he|his|him)\b/gi);
  return she > he ? 'she' : he > she ? 'he' : '';
};

const extractsOf = (topicId: string): Record<string, {extract: string} | null> => {
  const f = path.join(CACHE, 'wiki', `${topicId}.json`);
  return fs.existsSync(f) ? readJson(f) : {};
};

// The n names closest to an item: the same tier, era and pronouns first, then
// shuffled so the same pairs don't come back every time.
export const decoys = (topicId: string, q: {id: string; answer: string; year?: number}, n: number, seed: string, avoid: Set<string> = new Set()): string[] => {
  const items = pool(topicId);
  const me = items.find((i) => i.id === q.id);
  // A trivia question comes with its own: another question's answer would be a giveaway.
  if (me?.wrong) return shuffle(me.wrong.filter((w) => !avoid.has(w)), rng(`${seed}:${q.id}:decoy`)).slice(0, n);
  const ex = extractsOf(topicId);
  const mine = pronouns(ex[q.id]?.extract);
  const rand = rng(`${seed}:${q.id}:decoy`);
  const near = shuffle(items.filter((i) => i.id !== q.id && i.answer.toLowerCase() !== q.answer.toLowerCase() && !avoid.has(i.answer)), rand)
    .map((i) => {
      const theirs = pronouns(ex[i.id]?.extract);
      const gap = Math.abs(i.tier - (me?.tier ?? 2));
      const years = i.year && q.year ? Math.min(6, Math.abs(i.year - q.year) / 5) : 0;
      return {i, far: gap * 2 + years + (mine && theirs && mine !== theirs ? 20 : 0)};
    })
    .sort((a, b) => a.far - b.far)
    .slice(0, Math.max(10, n * 4))
    .map((x) => x.i.answer);
  return shuffle(near, rand).slice(0, n);
};

// About half the claims are real, never more than three of a kind in a row.
const realPattern = (n: number, seed: string) => {
  const rand = rng(`${seed}:real`);
  const out: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const run = out.slice(-3);
    let v = rand() < 0.5;
    if (run.length === 3 && run.every((x) => x === run[0])) v = !run[0];
    out.push(v);
  }
  return out;
};

// Fills in what the episode's game adds to question i. Runs again after a swap.
export const dress = (ep: EpisodeFile, i: number) => {
  const q = ep.questions[i];
  delete q.claim;
  delete q.options;
  if (ep.mode === 'real-or-fake') {
    q.claim = realPattern(ep.questions.length, ep.id)[i] ? q.answer : decoys(ep.format, q, 1, ep.id)[0];
  }
  if (ep.mode === 'choices') {
    q.options = shuffle([q.answer, ...decoys(ep.format, q, 3, ep.id)], rng(`${ep.id}:${q.id}:options`));
  }
};

// ---------- higher or lower ----------

export type Pair = {level: LevelKey; hi: PoolItem; lo: PoolItem};

// Two items whose Wikipedia views differ by a level's ratio: a big gap is
// easy, a small one is hard. Least recently used items first.
export const findPair = (items: PoolItem[], views: Map<string, number>, level: LevelKey, taken: Set<string>, seed: string, lastUsed: (id: string) => string): Pair | null => {
  const [min, max] = formats().ratios[level];
  const rand = rng(seed);
  const free = shuffle(items.filter((i) => !taken.has(i.id) && (views.get(i.id) ?? 0) >= 3000), rand).sort((a, b) => lastUsed(a.id).localeCompare(lastUsed(b.id)));
  for (const a of free) {
    const b = free.find((x) => {
      if (x.id === a.id) return false;
      const [hi, lo] = [views.get(a.id)!, views.get(x.id)!].sort((p, q) => q - p);
      return hi / lo >= min && hi / lo < max;
    });
    if (b) return views.get(a.id)! > views.get(b.id)! ? {level, hi: a, lo: b} : {level, hi: b, lo: a};
  }
  return null;
};

export const pairItems = (topicId: string, levels: Level[], views: Map<string, number>, h: History, seed: string, date: string): Pair[] => {
  const items = pool(topicId);
  const lastUsed = lastUsedFn(topicId, h, date);
  const taken = new Set<string>();
  const out: Pair[] = [];
  for (const l of levels) {
    // Well-known names throughout: nobody can weigh two people they've never heard of.
    const known = items.filter((i) => i.tier <= (l.key === 'easy' || l.key === 'medium' ? 2 : 3));
    for (let k = 0; k < l.count; k++) {
      const p = findPair(known, views, l.key, taken, `${seed}:${l.key}:${k}`, lastUsed) ?? findPair(items, views, l.key, taken, `${seed}:${l.key}:${k}`, lastUsed);
      if (!p) break;
      taken.add(p.hi.id).add(p.lo.id);
      out.push(p);
    }
  }
  return out;
};

// ---------- Shorts ----------

// Six letters or more without "The", so there are still three to find after
// the hint.
const lettersOk = (name: string) => {
  const answer = name.slice(article(name));
  const words = answer.split(' ');
  return /^[A-Za-zÀ-ÿ .'-]+$/.test(answer) && answer.replace(/[^\p{L}]/gu, '').length >= 6 && answer.length <= 22 && words.length <= 2 && words.every((w) => w.length <= 11) && (answer.match(/[aeiouà-åè-ïò-öù-ü]/gi) ?? []).length >= 2 && (answer.match(/[b-df-hj-np-tv-z]/gi) ?? []).length >= 3;
};

// The game a Short plays: the mini one plays the day's.
const playsAs = (ep: EpisodeFile, s: ShortKind): Mode | 'missing-letters' => (s === 'mini' ? (ep.mode ?? 'classic') : s);

// Whether a kind of Short works for an episode. A song clip makes a Short
// claimable, so songs only appear in the ones that need to be heard. Games in
// shorts.longOnly (higher or lower, since 2026-12-21: 9 views against 976 and
// 721 for the day's other Shorts) are never a Short.
const shortFits = (ep: EpisodeFile, kind: Kind, s: ShortKind): boolean => {
  if (s === 'mini') return !(formats().shorts.longOnly ?? []).includes(ep.mode ?? 'classic');
  if (s === 'missing-letters') return kind !== 'text' && ep.questions.filter((q) => (q.level === 'easy' || q.level === 'medium') && lettersOk(q.answer)).length >= formats().shorts['missing-letters'].count;
  // Wrong options for a lyric would be other songs' words, which give it away.
  if (s === 'choices') return ep.mode !== 'choices' && topic(ep.format).source !== 'lrclib';
  return (kind === 'logo' || kind === 'image' || kind === 'screens' || topic(ep.format).source === 'trivia') && ep.mode !== 'real-or-fake';
};

// The day's Shorts, in the order they go public. The day's own game first
// (unless it's long only), then the games in shorts.keep (real or fake and
// A, B, C or D since 2026-12-21, the ones that drew the views) whenever the
// topic suits them, then the others in turns until there are shorts.perDay.
// weights: how well each kind has done, from the weekly report
// (data/learned.json). recent: kinds used lately, oldest first.
export const pickShorts = (ep: EpisodeFile, kind: Kind, recent: ShortKind[], weights: Partial<Record<ShortKind, number>> = {}): ShortSpec[] => {
  const cfg = formats().shorts;
  const rand = rng(`${ep.id}:shorts`);
  const keep = new Set<string>(cfg.keep ?? []);
  const offered = (['mini', 'real-or-fake', 'choices', 'missing-letters'] as ShortKind[]).filter((k) => shortFits(ep, kind, k));
  const first = offered.filter((k) => k === 'mini' || keep.has(playsAs(ep, k)));
  // The rest take turns: longest unused first, nudged by how well each kind has done.
  const age = (k: ShortKind) => (recent.length - 1 - recent.lastIndexOf(k)) * (weights[k] ?? 1);
  const rest = offered.filter((k) => !first.includes(k)).sort((a, b) => age(b) - age(a));
  const kinds: ShortKind[] = [...first, ...rest].slice(0, cfg.perDay);
  const used = new Set<number>();
  const at = (f: (q: Question) => boolean) => shuffle(ep.questions.map((q, i) => ({q, i})).filter((x) => !used.has(x.i) && f(x.q)), rand).map((x) => x.i);
  const take = (f: (q: Question) => boolean) => {
    const i = at(f)[0];
    if (i !== undefined) used.add(i);
    return i;
  };
  // Mostly easy, then medium, and nothing harder unless there's nothing left:
  // someone who gets four out of five watches the next one.
  const ramp: LevelKey[] = ['easy', 'easy', 'easy', 'medium', 'medium'];
  return kinds.map((k) => {
    const c = k === 'mini' ? ((ep.mode === 'classic' ? cfg.mini[kind] : undefined) ?? cfg.mini[ep.mode ?? 'classic'] ?? cfg.mini.classic!) : cfg[k];
    const ok = k === 'missing-letters' ? (q: Question) => lettersOk(q.answer) : () => true;
    // A question read out loud takes longer, and a Short has to end within a minute.
    const count = c.count - (topic(ep.format).source === 'trivia' ? 1 : 0);
    const plan = Array.from({length: count}, (_, i) => ramp[Math.round((i * (ramp.length - 1)) / Math.max(1, count - 1))]);
    const picks = plan.map((l) => take((q) => q.level === l && ok(q)) ?? take((q) => (q.level === 'easy' || q.level === 'medium') && ok(q)) ?? take((q) => q.level === 'hard' && ok(q)) ?? take(ok)).filter((x): x is number => x !== undefined);
    const pattern = realPattern(picks.length, `${ep.id}:${k}`);
    return {
      kind: k,
      seconds: c.seconds,
      items: picks.map((i, n) => {
        const q = ep.questions[i];
        return {
          q: i,
          ...(k === 'real-or-fake' ? {claim: pattern[n] ? q.answer : decoys(ep.format, q, 1, `${ep.id}:short`)[0]} : {}),
          ...(k === 'choices' ? {options: shuffle([q.answer, ...decoys(ep.format, q, 3, `${ep.id}:short`)], rng(`${ep.id}:short:${q.id}`))} : {}),
        };
      }),
    };
  });
};

// ---------- which videos play song clips ----------

// Song previews draw copyright claims, and YouTube doesn't pay for channels
// built on them, so every upload with one is tagged and can be found again.
const isSong = (m: Media) => m.kind === 'audio';
export const longHasSongs = (ep: EpisodeFile) => ep.questions.some((q) => isSong(q.media));
export const shortHasSongs = (ep: EpisodeFile, s?: ShortSpec) =>
  s ? s.kind !== 'missing-letters' && s.items.some((x) => isSong(ep.questions[x.q].media)) : !!ep.short?.picks.some((i) => isSong(ep.questions[i].media));

export const episodeExists = (id: string) => fs.existsSync(path.join(episodeDir(id), 'episode.json'));
