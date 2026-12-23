import fs from 'node:fs';
import path from 'node:path';
import type {LevelKey} from '../../src/brand/tokens';
import type {Episode, Level, Mode, ShortKind, StyleId} from '../../src/episode/types';
import {DATA, daysBetween, EPISODES, fail, readJson, rng, shuffle, writeJson, localDate} from './util';

// ---------- topics ----------

// A topic is what an episode asks about (YouTubers, dog breeds, 90s movies).
// Its kind is how a question looks on screen, and matches Media['kind'].
// Its source is where the items and their media come from.
export type Kind = 'logo' | 'image' | 'emoji' | 'screens' | 'audio' | 'text';

// How to find an item's Wikipedia page when the pool doesn't name it:
// likely exact titles first ({answer} and {year} get filled in), then search.
// accept, reject and prefer are case-insensitive regexes. When a pool is
// built, an item's intro must match accept and must not match reject (people
// and channels in a list of shows).
export type WikiHints = {exact?: string[]; accept?: string; reject?: string; query?: string; prefer?: string};

export type TopicDef = {
  kind: Kind;
  source: string;
  title: {lead: string; highlight: string};
  noun: string;
  thing?: [string, string]; // what the answers are, one and many, when the title names the picture instead: a logo's answer is a brand
  prompt: string[];
  from?: string[];
  wiki?: WikiHints;
  credit?: string;
  notes?: string;
  category?: string; // the playlist it belongs to (data/playlists.json)
  season?: {from: string; to: string}; // MM-DD: only runs then, and goes first
  retired?: string; // why it doesn't come back
  games?: Mode[]; // the only games it plays, when its questions don't suit them all
  bet?: {score: number; until: string}; // a new topic worth trying before its kind's score says so: counts as this until it has its own numbers, or until that day
  levels?: Level[]; // for building its pool; an episode's levels come from its game
};

export type Topic = Omit<TopicDef, 'levels'> & {
  id: string;
  levels: Level[];
  clip?: Partial<Record<LevelKey, number>>;
};

type KindsFile = {minGapDays: number; crossTopicDays: number; kinds: Record<Kind, {levels: Level[]; clip?: Partial<Record<LevelKey, number>>}>};
type TopicsFile = {note?: string; queue: string[]; topics: Record<string, TopicDef>};

export const TOPICS_FILE = path.join(DATA, 'topics.json');
export const kinds = () => readJson<KindsFile>(path.join(DATA, 'kinds.json'));
export const topicsFile = () => readJson<TopicsFile>(TOPICS_FILE);

export const topic = (id: string): Topic => {
  const def = topicsFile().topics[id] ?? fail(`unknown topic ${id} (not in data/topics.json)`);
  const k = kinds().kinds[def.kind] ?? fail(`topic ${id}: unknown kind ${def.kind}`);
  return {...def, id, levels: def.levels ?? k.levels, ...(k.clip ? {clip: k.clip} : {})};
};

// What the weekly report learned (qp report): how well topics, kinds of
// question, games and kinds of Short have done, 1 being average, each video
// judged on its first 7 days.
type Learned = {topics?: Record<string, number>; kinds?: Partial<Record<Kind, number>>; shorts?: Partial<Record<ShortKind, number>>; games?: Partial<Record<Mode, {score: number; videos: number}>>};
export const learned = (): Learned => {
  const f = path.join(DATA, 'learned.json');
  return fs.existsSync(f) ? readJson<Learned>(f) : {};
};

// A season's dates (MM-DD) are when people care: the holiday, the event, the
// turn of the year. Its topic starts running seasonLeadDays before that
// (data/formats.json, two weeks since 2026-12-21), so the videos are up and
// found while interest builds, and it stops at the season's end.
export const seasonLeadDays = () => readJson<{seasonLeadDays?: number}>(path.join(DATA, 'formats.json')).seasonLeadDays ?? 0;
const shiftDay = (md: string, days: number) => new Date(Date.UTC(2001, Number(md.slice(0, 2)) - 1, Number(md.slice(3)) + days)).toISOString().slice(5, 10);
export const seasonStart = (t: {season?: {from: string}}, lead = seasonLeadDays()) => (t.season ? shiftDay(t.season.from, -lead) : undefined);
export const inSeason = (t: {season?: {from: string; to: string}}, date: string, lead = seasonLeadDays()) => {
  if (!t.season) return true;
  const d = date.slice(5);
  const from = seasonStart(t, lead)!;
  const {to} = t.season;
  return from <= to ? d >= from && d <= to : d >= from || d <= to;
};

// How well a topic is expected to do, 1 being average: its score from the
// weekly report, or for a topic with no numbers yet, how its kind of question
// does. Until 2026-12-22 a new topic counted as 1, so a decade of songs
// nobody had tried lost to basketball players, though songs were 70% of the
// channel's watch time. In season it's worth SEASON times as much.
export const SEASON = 1.6;
export const topicScore = (id: string, l: Learned = learned(), topics = topicsFile().topics) => {
  if (l.topics?.[id] !== undefined) return l.topics[id];
  const [kind, bet] = [l.kinds?.[topics[id]?.kind] ?? 1, topics[id]?.bet];
  return bet && localDate() <= bet.until ? Math.max(kind, bet.score) : kind;
};

// Best expected first. Equal scores keep the order given (the queue's).
export const byScore = (ids: string[], boost: (id: string) => number = () => 1) => {
  const [l, topics] = [learned(), topicsFile().topics];
  return ids.map((id, i) => ({id, i, s: topicScore(id, l, topics) * boost(id)})).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.id);
};

// The topic for a day and its game: every topic that can run, queued or run
// before, best expected watch time first (views until 2026-12-22). One in
// season gets a boost, but not the day after another seasonal one. The queue
// only decides between topics with the same score, such as new ones. A topic
// needs topicGapDays before any return, and minGapDays before the same game
// (unless it only has one).
// Two days of the same question kind in a row are avoided when something
// else can run.
export const nextTopic = (date: string, mode: Mode, h: History, ok: (t: Topic, m: Mode) => string | null, topicGapDays: number) => {
  const {minGapDays} = kinds();
  const file = topicsFile();
  const skipped: string[] = [];
  const near = h.episodes.filter((e) => Math.abs(daysBetween(e.date, date)) === 1 && file.topics[e.format]);
  const nearKinds = new Set(near.map((e) => file.topics[e.format].kind));
  const nearSeasonal = near.some((e) => file.topics[e.format].season);
  const past = [...new Set(h.episodes.map((e) => e.format))].filter((id) => file.topics[id]);
  const seasonal = nearSeasonal ? [] : Object.keys(file.topics).filter((id) => file.topics[id].season && inSeason(file.topics[id], date));
  const order = byScore([...new Set([...seasonal, ...file.queue, ...past])], (id) => (seasonal.includes(id) ? SEASON : 1));
  const fits: Topic[] = [];
  for (const id of order) {
    const t = topic(id);
    const runs = h.episodes.filter((e) => e.format === id);
    const gap = (list: typeof runs) => Math.min(Infinity, ...list.map((e) => Math.abs(daysBetween(e.date, date))));
    const why = t.retired
      ? `retired: ${t.retired}`
      : !inSeason(t, date)
        ? 'out of season'
        : gap(runs) < topicGapDays || gap(runs.filter((e) => (e.mode ?? 'classic') === mode)) < (t.games?.length === 1 ? topicGapDays : minGapDays)
          ? `ran ${runs.map((e) => e.date).sort().pop()}`
          : ok(t, mode);
    if (why) {
      if (file.queue.includes(id)) skipped.push(`${id} (${why})`);
    } else fits.push(t);
  }
  return {topic: fits.find((t) => !nearKinds.has(t.kind)) ?? fits[0] ?? null, skipped};
};

// Packaging takes the topic off the queue, so the next run moves on. A topic
// queued twice (for two games) keeps its second place.
export const dequeue = (id: string) => {
  const f = topicsFile();
  const i = f.queue.indexOf(id);
  if (i < 0) return;
  f.queue.splice(i, 1);
  writeJson(TOPICS_FILE, f);
};

// ---------- pools ----------

// views: Wikipedia pageviews over the last 60 days (or another popularity
// number), which sets the tier. wiki: the item's Wikipedia page. key: the
// source's own id (simple-icons slug, Steam name, TVmaze id, Deezer id).
export type PoolItem = {
  id: string;
  answer: string;
  tier: number;
  year?: number;
  steam?: string;
  wiki?: string;
  views?: number;
  key?: string;
  image?: string;
  aspect?: number;
  credit?: string;
  artist?: string; // songs and lyrics
  clue?: string[]; // text questions: the quote, country or trivia question shown on screen
  wrong?: string[]; // trivia: its own wrong answers, three or more
};

export const TIER_LEVEL: Record<number, LevelKey> = {1: 'easy', 2: 'medium', 3: 'hard', 4: 'impossible'};
export const LEVEL_TIER: Record<LevelKey, number> = {easy: 1, medium: 2, hard: 3, impossible: 4};

// The pool items an episode's level draws from, in groups, first choice first.
// Easier than the pool's own tiers since 2026-12-16: people who get most
// answers right want another quiz. The hard levels take the better known part
// of tier 3, and tier 4 is only there for a pool that has run out.
const PLAY: Record<LevelKey, number[]> = {easy: [1, 2], medium: [2, 1], hard: [3, 2], impossible: [3, 2]};
export const playGroups = (items: PoolItem[], level: LevelKey): PoolItem[][] => {
  const tier = (t: number) => items.filter((i) => i.tier === t);
  const third = tier(3);
  const known = third.every((i) => i.views !== undefined) ? [...third].sort((a, b) => b.views! - a.views!).slice(0, Math.ceil(third.length * 0.6)) : third;
  return [...PLAY[level].map((t) => (t === 3 ? known : tier(t))), third, tier(4)];
};

export const poolFile = (topicId: string) => path.join(DATA, 'pools', `${topicId}.json`);
export const hasPool = (topicId: string) => fs.existsSync(poolFile(topicId));
export const pool = (topicId: string) => {
  if (!hasPool(topicId)) fail(`topic ${topicId} has no pool yet (data/pools/${topicId}.json). Build it with qp list and qp pool.`);
  return readJson<{items: PoolItem[]}>(poolFile(topicId)).items;
};

// Extra fields the scripts keep in episode.json. Remotion ignores them.
export type EpisodeFile = Episode & {
  spares: Partial<Record<LevelKey, string[]>>;
  log: string[];
  supersededBy?: string; // another episode took its day before it went public; its uploads stay private
  held?: boolean; // uploaded private with no date, until someone says go (qp release)
};

export const episodeDir = (id: string) => path.join(EPISODES, id);
export const loadEpisode = (id: string) => {
  const file = path.join(episodeDir(id), 'episode.json');
  if (!fs.existsSync(file)) throw new Error(`No episode ${id} (looked for ${file})`);
  return readJson<EpisodeFile>(file);
};
export const saveEpisode = (ep: EpisodeFile) => writeJson(path.join(episodeDir(ep.id), 'episode.json'), ep);
export const note = (ep: EpisodeFile, msg: string) => ep.log.push(`${new Date().toISOString()} ${msg}`);

// ---------- history ----------

// episodes[].format holds the topic id (the field predates topics).
export type History = {
  episodes: {id: string; date: string; format: string; status: string; mode?: Mode; style?: StyleId; shorts?: ShortKind[]}[];
  used: Record<string, string>; // "topic:itemId" -> last date used
};

const HISTORY = path.join(DATA, 'history.json');
export const loadHistory = (): History => (fs.existsSync(HISTORY) ? readJson<History>(HISTORY) : {episodes: [], used: {}});
export const saveHistory = (h: History) => writeJson(HISTORY, h);

// When an item was last used, for ordering picks: its own topic's last use,
// or a use in any other topic within crossTopicDays (Rihanna in Singers
// shouldn't come straight back in Celebrities). Item ids are slugs of the
// answer, so the same person has the same id everywhere.
export const lastUsedFn = (topicId: string, h: History, date: string) => {
  const {crossTopicDays} = kinds();
  const recent = new Map<string, string>();
  for (const [key, d] of Object.entries(h.used)) {
    const i = key.indexOf(':');
    if (key.slice(0, i) === topicId) continue;
    const id = key.slice(i + 1);
    if (daysBetween(d, date) < crossTopicDays && (recent.get(id) ?? '') < d) recent.set(id, d);
  }
  return (id: string) => {
    const own = h.used[`${topicId}:${id}`] ?? '0000-00-00';
    const other = recent.get(id);
    return other && other > own ? other : own;
  };
};

// For each level: least recently used items of its first group (playGroups),
// shuffled within equal last-use dates, plus spares for swaps. Borrows from
// the next group when one runs dry.
export const pickItems = (topicId: string, levels: Level[], h: History, seed: string, date: string) => {
  const items = pool(topicId);
  const rand = rng(seed);
  const taken = new Set<string>();
  const lastUsed = lastUsedFn(topicId, h, date);
  const out: {level: LevelKey; item: PoolItem}[] = [];
  const spares: Partial<Record<LevelKey, string[]>> = {};
  for (const level of levels) {
    const want = level.count + Math.ceil(level.count * 0.5);
    let candidates: PoolItem[] = [];
    for (const g of playGroups(items, level.key)) {
      const group = shuffle(g.filter((i) => !taken.has(i.id) && !candidates.includes(i)), rand).sort((a, b) => lastUsed(a.id).localeCompare(lastUsed(b.id)));
      candidates = candidates.concat(group);
      if (candidates.length >= want) break;
    }
    const chosen = candidates.slice(0, level.count);
    chosen.forEach((i) => taken.add(i.id));
    spares[level.key] = candidates.slice(level.count, want).map((i) => i.id);
    candidates.slice(level.count, want).forEach((i) => taken.add(i.id));
    for (const item of shuffle(chosen, rand)) out.push({level: level.key, item});
  }
  return {picked: out, spares};
};

export const nextEpisodeId = (date: string, topicId: string) => {
  let id = `${date}-${topicId}`;
  for (let n = 2; fs.existsSync(episodeDir(id)); n++) id = `${date}-${topicId}-${n}`;
  return id;
};
