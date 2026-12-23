// The automatic art direction test: which look the next episode gets, and
// what the click rates say so far.
//
// A look's click rate isn't clicks over impressions summed up. One flags
// video had 6,326 impressions and a typical one has under 100, so a plain sum
// would mostly measure which look was lucky enough to get the big video.
// Instead each video is one noisy reading of its look, and how much videos
// with the same look differ from each other is measured and allowed for.
import fs from 'node:fs';
import path from 'node:path';
import type {StyleId} from '../../src/episode/types';
import {EpisodeFile, loadEpisode} from './data';
import {ReachIndex, reachBetween} from './reach';
import {liveAt, loadPublished} from './upload';
import {DATA, daysBetween, EPISODES, localDate, readJson, rng, writeJson} from './util';

type StylesFile = {
  note: string;
  started: string;
  looks: StyleId[];
  minVideos: number;
  windowDays: number;
  lock: {chance: number; minVideos: number; minDays: number; minImpressions: number};
  weights: Partial<Record<StyleId, number>> | null; // share of uploads, set once a week
  weightsFrom: string | null;
  locked: {look: StyleId; on: string; why: string} | null;
};
const FILE = path.join(DATA, 'styles.json');
export const stylesConfig = () => readJson<StylesFile>(FILE);

const styled = (): EpisodeFile[] =>
  fs.existsSync(EPISODES)
    ? fs
        .readdirSync(EPISODES)
        .filter((d) => fs.existsSync(path.join(EPISODES, d, 'episode.json')))
        .map((d) => loadEpisode(d))
        // A failure that was fixed since leaves its FAILED.md behind.
        .filter((e) => e.style && (e.status === 'uploaded' || !fs.existsSync(path.join(EPISODES, e.id, 'FAILED.md'))))
        .sort((a, b) => a.date.localeCompare(b.date))
    : [];

// ---------- the next episode's look ----------

export const chooseStyle = (date: string, seed: string): {style: StyleId; why: string} => {
  const c = stylesConfig();
  if (c.locked) return {style: c.locked.look, why: `locked in on ${c.locked.on}`};
  const eps = styled();
  const count = (s: StyleId) => eps.filter((e) => e.style === s).length;
  const near = eps.filter((e) => Math.abs(daysBetween(e.date, date)) <= 1).map((e) => e.style);
  const open = c.looks.filter((s) => !near.includes(s)); // never the same look two days running
  const pool = open.length ? open : c.looks;
  if (!c.weights) {
    // Taking turns. Five looks over a seven-day week of games means every look
    // meets every game once in five weeks.
    const last = (s: StyleId) => eps.filter((e) => e.style === s).pop()?.date ?? '';
    const style = [...pool].sort((a, b) => count(a) - count(b) || last(a).localeCompare(last(b)) || c.looks.indexOf(a) - c.looks.indexOf(b))[0];
    return {style, why: `its turn (${count(style)} so far)`};
  }
  const w = pool.map((s) => c.weights![s] ?? 0);
  let x = rng(`${seed}:style`)() * w.reduce((a, b) => a + b, 0);
  const i = Math.max(0, w.findIndex((v) => (x -= v) <= 0));
  return {style: pool[i], why: `${Math.round((c.weights[pool[i]] ?? 0) * 100)}% of uploads this week`};
};

// ---------- reading the results ----------

export type LookResult = {look: StyleId; videos: number; impressions: number; clicks: number; ctr: number; low: number; high: number; best: number}; // best: chance it has the highest click rate

const logit = (p: number) => Math.log(p / (1 - p));
const expit = (x: number) => 1 / (1 + Math.exp(-x));
const normal = (rand: () => number) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

type Reading = {look: string; impressions: number; clicks: number};

// readings: one per video.
export const judge = (looks: string[], readings: Reading[]): LookResult[] => {
  const rows = readings.filter((r) => r.impressions >= 20).map((r) => ({...r, y: logit((r.clicks + 0.5) / (r.impressions + 1)), v: 1 / (r.clicks + 0.5) + 1 / (r.impressions - r.clicks + 0.5)}));
  // How much videos differ beyond chance (DerSimonian-Laird), inside looks.
  // Too few videos can't show it, so it never goes below what the channel's
  // first 22 videos had.
  const FLOOR = 0.18;
  let q = 0;
  let df = 0;
  let cSum = 0;
  for (const l of looks) {
    const g = rows.filter((r) => r.look === l);
    if (g.length < 2) continue;
    const w = g.map((r) => 1 / r.v);
    const W = w.reduce((a, b) => a + b, 0);
    const m = g.reduce((a, r, i) => a + w[i] * r.y, 0) / W;
    q += g.reduce((a, r, i) => a + w[i] * (r.y - m) ** 2, 0);
    df += g.length - 1;
    cSum += W - w.reduce((a, b) => a + b * b, 0) / W;
  }
  const tau2 = Math.max(FLOOR, cSum > 0 ? (q - df) / cSum : 0);
  const all = rows.map((r) => 1 / (r.v + tau2));
  const center = rows.length ? rows.reduce((a, r, i) => a + all[i] * r.y, 0) / all.reduce((a, b) => a + b, 0) : logit(0.03);
  const PRIOR = 0.5 ** 2; // looks differ by up to about a factor of two
  const post = looks.map((l) => {
    const g = rows.filter((r) => r.look === l);
    const w = g.map((r) => 1 / (r.v + tau2));
    const prec = 1 / PRIOR + w.reduce((a, b) => a + b, 0);
    return {l, mean: (center / PRIOR + g.reduce((a, r, i) => a + w[i] * r.y, 0)) / prec, sd: Math.sqrt(1 / prec)};
  });
  const rand = rng('judge');
  const wins = new Map(looks.map((l) => [l, 0]));
  const DRAWS = 20000;
  for (let d = 0; d < DRAWS; d++) {
    let top = '';
    let max = -Infinity;
    for (const p of post) {
      const x = p.mean + p.sd * normal(rand);
      if (x > max) [max, top] = [x, p.l];
    }
    wins.set(top, wins.get(top)! + 1);
  }
  return post
    .map((p) => {
      const g = readings.filter((r) => r.look === p.l);
      const impressions = g.reduce((a, r) => a + r.impressions, 0);
      return {
        look: p.l as StyleId,
        videos: g.length,
        impressions,
        clicks: g.reduce((a, r) => a + r.clicks, 0),
        ctr: expit(p.mean),
        low: expit(p.mean - 1.64 * p.sd),
        high: expit(p.mean + 1.64 * p.sd),
        best: wins.get(p.l)! / DRAWS,
      };
    })
    .sort((a, b) => b.ctr - a.ctr);
};

// Every look keeps at least this share, so a slow starter can still recover.
const FLOOR_SHARE = 0.08;
export const shares = (results: LookResult[]) => {
  const raw = results.map((r) => Math.max(FLOOR_SHARE, r.best));
  const sum = raw.reduce((a, b) => a + b, 0);
  return Object.fromEntries(results.map((r, i) => [r.look, Math.round((raw[i] / sum) * 1000) / 1000])) as Partial<Record<StyleId, number>>;
};

// Reads each long video's clicks over its first two weeks, then moves the
// weekly shares or locks in a winner. Says what it did.
export const updateStyles = (index: ReachIndex, today = localDate()): {results: LookResult[]; news: string} => {
  const c = stylesConfig();
  const readings: Reading[] = [];
  for (const ep of styled()) {
    const pub = loadPublished(ep.id);
    const live = liveAt(pub);
    if (ep.date < c.started || ep.held || !pub.long?.id || !live || Date.parse(live) > Date.now() || !c.looks.includes(ep.style!)) continue;
    const r = reachBetween(index, pub.long.id, localDate(new Date(live)), c.windowDays);
    if (r) readings.push({look: ep.style!, impressions: r.impressions, clicks: r.clicks});
  }
  const results = judge(c.looks, readings);
  if (c.locked) return {results, news: `${c.locked.look} was locked in on ${c.locked.on}: ${c.locked.why}`};
  const ready = results.every((r) => readings.filter((x) => x.look === r.look && x.impressions >= 20).length >= c.minVideos);
  if (!ready) return {results, news: `still taking turns until every look has ${c.minVideos} videos with click data`};
  const top = [...results].sort((a, b) => b.best - a.best)[0];
  const days = daysBetween(c.started, today);
  const l = c.lock;
  if (top.best >= l.chance && top.videos >= l.minVideos && top.impressions >= l.minImpressions && days >= l.minDays) {
    c.locked = {look: top.look, on: today, why: `${(top.ctr * 100).toFixed(1)}% click rate over ${top.videos} videos, ${Math.round(top.best * 100)}% likely to be the best look`};
    writeJson(FILE, c);
    return {results, news: `locked in ${top.look}: ${c.locked.why}`};
  }
  if (!c.weightsFrom || daysBetween(c.weightsFrom, today) >= 7) {
    c.weights = shares(results);
    c.weightsFrom = today;
    writeJson(FILE, c);
    return {results, news: `new shares for the week: ${Object.entries(c.weights).map(([k, v]) => `${k} ${Math.round(v! * 100)}%`).join(', ')}`};
  }
  return {results, news: `no clear winner yet; ${top.look} leads with a ${Math.round(top.best * 100)}% chance of being best`};
};
