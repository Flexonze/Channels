// The weekly report (qp report): what's working, read from YouTube, and the
// changes the pipeline makes because of it. It moves the art direction test
// along (data/styles.json), scores topics, kinds of question, games and kinds
// of Short (data/learned.json) on every video's first 7 days, moves days
// from games that do worse to games that do better (modeFor in modes.ts),
// retires topics that flopped twice, and puts the best past topics back on
// the queue for a new game. Topics are then picked by those scores
// (nextTopic in data.ts).
//
// What counts is what the Partner Program counts (since 2026-12-22): watch
// time on long videos. A topic is scored mostly on its long video's, with its
// Shorts' views as a hint. By views alone, basketball players (12 long views,
// one lucky Short) outranked songs of the 2000s (745 views, 31 hours).
import fs from 'node:fs';
import path from 'node:path';
import type {Mode, ShortKind} from '../../src/episode/types';
import {EpisodeFile, Kind, loadEpisode, loadHistory, topic, topicsFile, TOPICS_FILE} from './data';
import {longHasSongs} from './modes';
import {gamesTried, modeDef, TRIES} from './modes';
import {ChannelStats, channelStats, collectAll, EpisodeStats, JUDGE_DAYS, minutesAt, savedAll, VideoStats, viewsAt} from './stats';
import {updateStyles} from './styles';
import {DATA, daysBetween, localDate, readJson, writeJson} from './util';

const DIR = path.join(DATA, 'reports');
const EVERY = 7;

const files = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /^\d{4}-\d\d-\d\d\.md$/.test(f)).sort() : []);
export const lastReport = () => files().pop()?.slice(0, 10);
export const reportDue = (today = localDate()) => !lastReport() || daysBetween(lastReport()!, today) >= EVERY;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0;
};
const pct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;
const num = (x: number) => Math.round(x).toLocaleString('en-US');

type Row = {name: string; n: number; views: number; mid: number; impressions: number; ctr: number; watched: number; minutes: number; subs: number};
const summarize = (name: string, vs: VideoStats[]): Row => {
  const impressions = vs.reduce((a, v) => a + (v.reach?.impressions ?? 0), 0);
  const clicks = vs.reduce((a, v) => a + (v.reach ? v.reach.impressions * v.reach.ctr : 0), 0);
  const seen = vs.filter((v) => v.totals);
  const views = seen.reduce((a, v) => a + v.totals!.views, 0);
  return {
    name,
    n: vs.length,
    views: vs.reduce((a, v) => a + v.live.views, 0),
    mid: median(vs.map((v) => v.live.views)),
    impressions,
    ctr: impressions ? clicks / impressions : 0,
    watched: views ? seen.reduce((a, v) => a + v.totals!.avgPercent * v.totals!.views, 0) / views / 100 : 0,
    minutes: seen.reduce((a, v) => a + v.totals!.minutes, 0),
    subs: seen.reduce((a, v) => a + v.totals!.subscribers, 0),
  };
};
const group = (pairs: [string, VideoStats | undefined][]) => {
  const by = new Map<string, VideoStats[]>();
  for (const [k, v] of pairs) if (v) by.set(k, [...(by.get(k) ?? []), v]);
  return [...by].map(([k, vs]) => summarize(k, vs)).sort((a, b) => b.mid - a.mid || b.views - a.views);
};
const longTable = (what: string, rows: Row[], extra?: {head: string; cell: (r: Row) => string}) =>
  [
    `| ${what} | Videos | Views | Median | Impressions | Click rate | Watched |${extra ? ` ${extra.head} |` : ''}`,
    `|---|--:|--:|--:|--:|--:|--:|${extra ? '--:|' : ''}`,
    ...rows.map((r) => `| ${r.name} | ${r.n} | ${num(r.views)} | ${num(r.mid)} | ${num(r.impressions)} | ${r.impressions ? pct(r.ctr, 1) : '-'} | ${r.watched ? pct(r.watched) : '-'} |${extra ? ` ${extra.cell(r)} |` : ''}`),
  ].join('\n');
const shortTable = (what: string, rows: Row[], week: Map<string, number[]>) =>
  [
    `| ${what} | Shorts | Views | Median | Median, first ${JUDGE_DAYS} days | Watched | Subscribers |`,
    '|---|--:|--:|--:|--:|--:|--:|',
    ...rows.map((r) => `| ${r.name} | ${r.n} | ${num(r.views)} | ${num(r.mid)} | ${week.get(r.name)?.length ? `${num(median(week.get(r.name)!))} (${week.get(r.name)!.length})` : '-'} | ${r.watched ? pct(r.watched) : '-'} | ${r.subs} |`),
  ].join('\n');

// A group's score against the average, pulled toward 1 when there are few
// videos behind it. View counts swing wildly, so it works on their logs.
const scores = (pairs: [string, number][]) => {
  const all = pairs.map(([, v]) => Math.log1p(v));
  const mean = all.reduce((a, b) => a + b, 0) / Math.max(1, all.length);
  const by = new Map<string, number[]>();
  for (const [k, v] of pairs) by.set(k, [...(by.get(k) ?? []), Math.log1p(v)]);
  return Object.fromEntries([...by].map(([k, xs]) => [k, Math.round(Math.min(2.5, Math.max(0.4, Math.exp(((xs.reduce((a, b) => a + b, 0) / xs.length - mean) * xs.length) / (xs.length + 3)))) * 100) / 100]));
};

// ---------- every video's first 7 days ----------

// One video, judged on its first JUDGE_DAYS days: a long video on the minutes
// watched, a Short on its views (value). game: what it's compared with: a
// long video with long videos, a Short with Shorts that play the same game
// (the mini Short plays the day's). lift: how far above (or below) the
// typical one it did, on a log scale. weight: how much it says about its
// topic. Three Shorts together say about as much as half a long video.
type Reading = {id: string; date: string; topic: string; mode?: Mode; video: 'long' | ShortKind; label: string; game: string; views: number; value: number; lift: number; weight: number; percent?: number; extended?: boolean};
const SHORT_WEIGHT = 0.17;

// The name a Short goes by in the report's tables.
const shortLabel = (kind: ShortKind, mode?: Mode) => (kind === 'mini' && mode ? `mini (${mode})` : kind);

const readings = (eps: {s: EpisodeStats; ep: EpisodeFile}[]): Reading[] => {
  const raw: Omit<Reading, 'lift'>[] = [];
  for (const {s, ep} of eps) {
    const add = (video: Reading['video'], game: string, v: VideoStats | undefined, label: string) => {
      const views = viewsAt(v, s.from);
      const long = video === 'long';
      const value = long ? minutesAt(v, s.from) : views;
      if (views !== null && value !== null) raw.push({id: ep.id, date: ep.date, topic: ep.format, mode: ep.mode, video, label, game, views, value, weight: long ? 1 : SHORT_WEIGHT, percent: v?.totals?.avgPercent, extended: !!ep.target});
    };
    add('long', 'long', s.long, 'long');
    add('mini', 'short:classic', s.short, 'mini'); // before the weekday games: one Short, in the classic game
    for (const [k, v] of Object.entries(s.shorts ?? {}) as [ShortKind, VideoStats][]) add(k, `short:${k === 'mini' ? (ep.mode ?? 'classic') : k}`, v, shortLabel(k, ep.mode));
  }
  // A game with fewer than three readings is compared with all Shorts (or
  // all long videos) instead.
  const log = (r: {value: number}) => Math.log1p(r.value);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const isLong = (g: string) => g === 'long';
  const typical = new Map(
    [...new Set(raw.map((r) => r.game))].map((g) => {
      const own = raw.filter((r) => r.game === g);
      return [g, avg((own.length >= 3 ? own : raw.filter((r) => isLong(r.game) === isLong(g))).map(log))] as const;
    }),
  );
  return raw.map((r) => ({...r, lift: log(r) - typical.get(r.game)!}));
};

// The average lift of some readings, pulled toward a prior that counts as
// `strength` long videos.
const pulled = (rs: Reading[], prior: number, strength: number) => (rs.reduce((a, r) => a + r.weight * r.lift, 0) + prior * strength) / (rs.reduce((a, r) => a + r.weight, 0) + strength);
// As a score, where 1 is typical.
const asScore = (lift: number) => Math.round(Math.min(20, Math.max(0.05, Math.exp(lift))) * 100) / 100;

// How well a game holds people: the share of the video they watch, against
// the average game. Views are mostly the topic's doing; staying is the game's.
// Pulled toward 1 as if one average video were behind every game.
const gameScores = (longs: Reading[]) => {
  const rows = longs.filter((r) => r.mode && r.percent && r.views > 0 && !r.extended).map((r) => ({m: r.mode!, p: r.percent!, w: Math.min(100, r.views)}));
  const mean = (xs: typeof rows) => xs.reduce((a, r) => a + r.p * r.w, 0) / Math.max(1, xs.reduce((a, r) => a + r.w, 0));
  const all = mean(rows);
  return Object.fromEntries(
    [...new Set(rows.map((r) => r.m))].map((m) => {
      const own = rows.filter((r) => r.m === m);
      const w = own.reduce((a, r) => a + r.w, 0);
      const score = (mean(own) * w + all * 50) / (w + 50) / all;
      return [m, {score: Math.round(score * 100) / 100, videos: own.length}];
    }),
  ) as Partial<Record<Mode, {score: number; videos: number}>>;
};

// ---------- how far from the Partner Program ----------

type Goal = {subscribers: number; hours: number};
const goal = () => readJson<{goal: Goal}>(path.join(DATA, 'channel.json')).goal;
const when = (left: number, perDay: number, today: string) => {
  if (left <= 0) return 'reached';
  if (perDay <= 0) return 'no pace yet';
  const days = Math.ceil(left / perDay);
  return days > 1500 ? 'more than four years away at this pace' : `about ${new Date(Date.parse(`${today}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 7)} at this pace`;
};
const progress = (c: ChannelStats | null, songShare: number, today: string) => {
  if (!c) return 'Not read this time.';
  const g = goal();
  const [h, s] = [c.hoursRecent / c.days, c.subsRecent / c.days];
  return `| | Now | Needed | Last ${c.days} days | When |
|---|--:|--:|--:|---|
| Subscribers | ${num(c.subscribers)} | ${num(g.subscribers)} | ${c.subsRecent >= 0 ? '+' : ''}${c.subsRecent} | ${when(g.subscribers - c.subscribers, s, today)} |
| Public watch hours, last 365 days | ${num(c.hoursYear)} | ${num(g.hours)} | ${num(c.hoursRecent)} | ${when(g.hours - c.hoursYear, h, today)} |

${pct(songShare)} of the hours are on videos that play song clips. They only count while the videos are public. ${pct(c.tvShare)} of the watching happens on a TV.`;
};

// An episode flopped when its videos did under a third as well as the typical
// ones in their first 7 days (on the log scale, the long video counting
// most). Two flops in a row retire the topic.
const FLOP = 1 / 3;
const QUEUE_MIN = 8;

export const report = async (today = localDate(), opt: {dryRun?: boolean; saved?: boolean} = {}) => {
  const [{stats, reach}, channel] = opt.saved ? [savedAll(), null] : await Promise.all([collectAll(), channelStats()]);
  const eps = stats.map((s) => ({s, ep: loadEpisode(s.id)}));
  const changes: string[] = [];
  const save = (file: string, data: unknown) => opt.dryRun || writeJson(file, data);

  const style: ReturnType<typeof updateStyles> = opt.dryRun ? {results: [], news: 'not checked in a dry run'} : updateStyles(reach, today);
  changes.push(`Art direction: ${style.news}.`);

  const rs = readings(eps);
  const longs = rs.filter((r) => r.video === 'long');
  const shortRs = rs.filter((r) => r.video !== 'long');
  // A topic is pulled toward its kind of question, and a kind toward average,
  // so a topic nobody has tried starts where its kind stands.
  const kindOf = (t: string) => topicsFile().topics[t]?.kind;
  const kindLift = Object.fromEntries([...new Set(rs.map((r) => kindOf(r.topic)).filter(Boolean))].map((k) => [k, pulled(rs.filter((r) => kindOf(r.topic) === k), 0, 1.5)])) as Partial<Record<Kind, number>>;
  const kindScores = Object.fromEntries(Object.entries(kindLift).map(([k, v]) => [k, asScore(v!)]));
  const topicScores = Object.fromEntries([...new Set(rs.map((r) => r.topic))].map((t) => [t, asScore(pulled(rs.filter((r) => r.topic === t), kindLift[kindOf(t)] ?? 0, 1.5))]));
  const shortScores = scores(shortRs.map((r) => [r.video, r.views])) as Partial<Record<ShortKind, number>>;
  const games = gameScores(longs);
  save(path.join(DATA, 'learned.json'), {
    note: `Written by qp report every week. 1 is average; higher did better. Every video is judged on its first ${JUDGE_DAYS} days. Topics: mostly the minutes watched on their long videos, with their Shorts' views as a hint, against the typical video of its type; qp new picks the best topic that can run. Kinds: the same for a kind of question, which is where a topic with no numbers starts. Games: by the share of the video people watch. Kinds of Short: by their own views.`,
    from: today,
    judgeDays: JUDGE_DAYS,
    topics: topicScores,
    kinds: kindScores,
    shorts: shortScores,
    games,
  });
  const ranked = Object.entries(topicScores).sort((a, b) => b[1] - a[1]);
  changes.push(
    ranked.length
      ? `Topics: picked by watch time in each video's first ${JUDGE_DAYS} days (${rs.length} videos judged, ${shortRs.length} of them Shorts). Best: ${ranked.slice(0, 3).map(([t, v]) => `${t} ${v}`).join(', ')}. Weakest: ${ranked.slice(-3).map(([t, v]) => `${t} ${v}`).join(', ')}. By kind: ${Object.entries(kindScores).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}.`
      : `Topics: no video is ${JUDGE_DAYS} days old with numbers yet, so the queue order stands.`,
  );

  const tried = gamesTried();
  if (!tried.ready) {
    const short = tried.all.filter((m) => (tried.scores[m]?.videos ?? 0) < TRIES);
    changes.push(`Games: each keeps its weekday until all ${tried.all.length} have ${TRIES} long videos judged on their first ${JUDGE_DAYS} days (${tried.all.length - short.length} so far).`);
  } else {
    const by = [...tried.all].sort((a, b) => tried.scores[b]!.score - tried.scores[a]!.score);
    const name = (m: Mode) => `${modeDef(m).name} (${tried.scores[m]!.score})`;
    const [up, down] = [by.filter((m) => tried.scores[m]!.score > 1), by.filter((m) => tried.scores[m]!.score < 1)];
    changes.push(down.length && up.length ? `Games: ${down.map(name).join(', ')} give up some of their days to ${up.map(name).join(', ')}.` : 'Games: no real difference yet, so each keeps its weekday.');
  }

  // A topic goes when its last two judged episodes both flopped.
  const f = topicsFile();
  const episodeLift = new Map<string, {date: string; topic: string; lift: number}>();
  for (const id of new Set(rs.map((r) => r.id))) {
    const mine = rs.filter((r) => r.id === id);
    episodeLift.set(id, {date: mine[0].date, topic: mine[0].topic, lift: pulled(mine, 0, 0)});
  }
  for (const t of new Set([...episodeLift.values()].map((e) => e.topic))) {
    const last = [...episodeLift.values()].filter((e) => e.topic === t).sort((a, b) => a.date.localeCompare(b.date)).slice(-2);
    if (f.topics[t] && !f.topics[t].retired && last.length === 2 && last.every((e) => Math.exp(e.lift) < FLOP)) {
      f.topics[t].retired = `its last 2 episodes drew ${last.map((e) => pct(Math.exp(e.lift))).join(' and ')} of what a typical episode does in its first ${JUDGE_DAYS} days (${today})`;
      f.queue = f.queue.filter((q) => q !== t);
      changes.push(`Retired the topic ${t}: ${f.topics[t].retired}.`);
    }
  }
  // Keep the queue from running dry with topics that did better than average.
  const h = loadHistory();
  const back = Object.entries(topicScores)
    .filter(([id, v]) => v > 1 && f.topics[id] && !f.topics[id].retired && !f.topics[id].season && !f.queue.includes(id) && !h.episodes.some((e) => e.format === id && Math.abs(daysBetween(e.date, today)) < 14))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
  while (f.queue.length < QUEUE_MIN && back.length) {
    const id = back.shift()!;
    f.queue.push(id);
    changes.push(`Queued ${id} again: it did better than average (${topicScores[id]}).`);
  }
  save(TOPICS_FILE, f);

  const week = eps.filter(({s}) => daysBetween(s.from, today) <= 7);
  const total = (xs: EpisodeStats[], f2: (v: VideoStats) => number) => xs.reduce((a, s) => a + [s.long, s.short, ...Object.values(s.shorts ?? {})].reduce((b, v) => b + (v ? f2(v) : 0), 0), 0);
  const longVideos = eps.map(({s}) => s.long).filter((v): v is VideoStats => !!v);
  const minutes = (vs: VideoStats[]) => vs.reduce((a, v) => a + (v.totals?.minutes ?? 0), 0);
  const songShare = minutes(eps.filter(({ep}) => longHasSongs(ep)).flatMap(({s}) => (s.long ? [s.long] : []))) / Math.max(1, minutes(longVideos));
  const subs = total(stats, (v) => v.totals?.subscribers ?? 0);
  const shortsOf = ({s, ep}: {s: EpisodeStats; ep: {mode?: Mode}}): [string, VideoStats | undefined][] => [['mini', s.short], ...(Object.entries(s.shorts ?? {}) as [ShortKind, VideoStats][]).map(([k, v]) => [shortLabel(k, ep.mode), v] as [string, VideoStats])];
  const shortWeek = new Map<string, number[]>();
  for (const r of shortRs) shortWeek.set(r.label, [...(shortWeek.get(r.label) ?? []), r.views]);

  const text = `# Week to ${today}

${num(total(week.map((w) => w.s), (v) => v.live.views))} views on the ${week.length} episodes from the last 7 days. ${subs} subscribers gained from videos since the start.

## Toward the Partner Program

${progress(channel, songShare, today)}

## What changed because of it

${changes.map((c) => `- ${c}`).join('\n')}

## Art direction

Click rates allow for how much videos differ by topic, so they're not a plain division. The range is where the true rate most likely sits.

| Look | Videos | Impressions | Click rate | Range | Chance it's best |
|---|--:|--:|--:|--:|--:|
${style.results.map((r) => `| ${r.look} | ${r.videos} | ${num(r.impressions)} | ${r.videos ? pct(r.ctr, 1) : '-'} | ${r.videos ? `${pct(r.low, 1)} to ${pct(r.high, 1)}` : '-'} | ${r.videos ? pct(r.best) : '-'} |`).join('\n')}

${eps.some(({ep}) => ep.mode) ? '' : 'No episodes with the new games are public yet.\n\n'}## Games

${longTable('Game', group(eps.filter(({ep}) => ep.mode).map(({s, ep}) => [modeDef(ep.mode!).name, s.long])))}

## Length test

Longer wins if a view lasts longer without fewer people starting it.

${lengthTable(eps)}

## Topics

What picks the next topics: the minutes watched on their long videos in the first ${JUDGE_DAYS} days against the typical long video, with their Shorts' views as a hint. 1 is typical; a topic with no numbers yet starts at its kind's score. The other columns are the long videos.

${longTable('Topic', group(eps.map(({s, ep}) => [ep.format, s.long])), {head: 'Score', cell: (r) => (topicScores[r.name] !== undefined ? String(topicScores[r.name]) : '-')})}

## Question kinds

${longTable('Kind', group(eps.map(({s, ep}) => [topicsFile().topics[ep.format] ? topic(ep.format).kind : 'other', s.long])))}

## Shorts

${shortTable('Kind', group(eps.flatMap(shortsOf)), shortWeek)}
`;
  const file = path.join(DIR, `${today}.md`);
  if (!opt.dryRun) {
    fs.mkdirSync(DIR, {recursive: true});
    fs.writeFileSync(file, text);
  }
  return {file, text, changes};
};

// The length test: minutes a view lasts, and how much of the video that is.
const lengthTable = (eps: {s: EpisodeStats; ep: EpisodeFile}[]) => {
  const rows = eps.filter(({s, ep}) => longHasSongs(ep) && s.long?.totals?.views);
  const line = (name: string, xs: typeof rows) => {
    const views = xs.reduce((a, {s}) => a + s.long!.totals!.views, 0);
    const minutes = xs.reduce((a, {s}) => a + s.long!.totals!.minutes, 0);
    return views ? `| ${name} | ${xs.length} | ${num(views)} | ${(minutes / views).toFixed(1)} | ${num(minutes / xs.length / 60)} |` : null;
  };
  return ['| Song quizzes | Videos | Views | Minutes a view | Hours a video |', '|---|--:|--:|--:|--:|', line('9 minutes', rows.filter(({ep}) => !ep.target)), line('Longer', rows.filter(({ep}) => ep.target))].filter(Boolean).join('\n');
};

export const latestReport = () => {
  const l = lastReport();
  return l ? fs.readFileSync(path.join(DIR, `${l}.md`), 'utf8') : null;
};
