// qp stats: how published episodes are doing. The live counts come from the
// Data API. Everything else comes from the YouTube Analytics API, which runs
// one to three days behind and counts days in Pacific time. Impressions and
// click-through rate aren't in that API: they come from the daily reach
// report of the YouTube Reporting API, kept in data/cache/reports/.
import fs from 'node:fs';
import path from 'node:path';
import {FPS, longTimeline, shortTimeline} from '../../src/episode/timeline';
import type {ShortKind, ShortSpec} from '../../src/episode/types';
import {episodeDir, EpisodeFile, loadEpisode} from './data';
import {pacific, reachBetween, ReachIndex, savedReach, syncReach} from './reach';
import {liveAt, loadPublished} from './upload';
import {EPISODES, fail, fmtLocal, readJson, writeJson} from './util';
import * as yt from './youtube';

type Kind = 'long' | 'short';
type Mark = {label: string; at: number; watching?: number}; // at: seconds in; watching: share of viewers still there (above 1 means rewatches)
export type VideoStats = {
  kind: Kind;
  id: string;
  url: string;
  title?: string;
  live: {views: number; likes: number; comments: number};
  through?: string; // last day the analytics cover
  totals?: {views: number; engagedViews?: number; minutes: number; avgSeconds: number; avgPercent: number; likes: number; shares: number; subscribers: number};
  daily?: {day: string; views: number; minutes?: number}[]; // minutes: since 2026-12-22
  traffic?: {source: string; views: number; minutes: number}[];
  marks?: Mark[];
  curve?: {at: number; watching: number; relative?: number}[]; // at: share of the video, 0.01 to 1
  reach?: {impressions: number; ctr: number; through: string}; // ctr from 0 to 1
};
export type EpisodeStats = {id: string; fetchedAt: string; from: string; to: string; long?: VideoStats; short?: VideoStats; shorts?: Partial<Record<ShortKind, VideoStats>>; shortToLong?: number};

// Every video is judged on the views of its first JUDGE_DAYS days (decided
// 2026-12-21), so one up for a month doesn't beat one up for a week. The
// days are Pacific days from the one the episode went public, as Analytics
// counts them. Null until Analytics cover all of them, usually two or three
// days after the seventh.
export const JUDGE_DAYS = 7;
const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const sumAt = (v: VideoStats | undefined, from: string, days: number, of: (d: {views: number; minutes?: number}) => number): number | null => {
  if (!v?.daily || !v.through || v.through < plusDays(from, days - 1)) return null;
  const end = plusDays(from, days);
  return v.daily.filter((d) => d.day >= from && d.day < end).reduce((a, d) => a + of(d), 0);
};
export const viewsAt = (v: VideoStats | undefined, from: string, days = JUDGE_DAYS) => sumAt(v, from, days, (d) => d.views);
// Null too when the numbers were read before 2026-12-22, without minutes.
export const minutesAt = (v: VideoStats | undefined, from: string, days = JUDGE_DAYS) => (v?.daily?.some((d) => d.minutes === undefined) ? null : sumAt(v, from, days, (d) => d.minutes!));

// insightTrafficSourceType values, named as Studio names them.
const SOURCES: Record<string, string> = {
  SHORTS: 'Shorts feed',
  SHORTS_CONTENT_LINKS: "Short's related-video link",
  RELATED_VIDEO: 'Suggested videos',
  SUBSCRIBER: 'Browse features',
  YT_SEARCH: 'YouTube search',
  YT_CHANNEL: 'Channel pages',
  YT_OTHER_PAGE: 'Other YouTube features',
  YT_PLAYLIST_PAGE: 'Playlist pages',
  PLAYLIST: 'Playlists',
  END_SCREEN: 'End screens',
  NOTIFICATION: 'Notifications',
  HASHTAGS: 'Hashtag pages',
  EXT_URL: 'External',
  NO_LINK_OTHER: 'Direct or unknown',
  NO_LINK_EMBEDDED: 'Embedded',
};

const num = (x: number) => x.toLocaleString('en-US');
const count = (x: number, what: string) => `${num(x)} ${what}${x === 1 ? '' : 's'}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const clock = (s: number) => {
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
const hours = (minutes: number) => (minutes < 60 ? `${Math.round(minutes)} min` : `${(minutes / 60).toFixed(1)} h`);

// Points worth reading the retention curve at: where each part of the video starts.
const marks = (ep: EpisodeFile, kind: Kind, spec?: ShortSpec) => {
  const {segments, duration} = kind === 'long' ? longTimeline(ep) : shortTimeline(ep, spec);
  const out: Mark[] = kind === 'long' ? [{label: '', at: 30}] : [];
  for (const s of segments) {
    const at = s.from / FPS;
    if (s.kind === 'level') out.push({label: `level ${s.index + 1}`, at});
    if (s.kind === 'question' && kind === 'short') out.push({label: `Q${s.n}`, at});
    if (s.kind === 'outro') out.push({label: 'outro', at});
    if (s.kind === 'end-screen') out.push({label: 'end screen', at});
    if (s.kind === 'short-end') out.push({label: 'end card', at});
  }
  return {marks: out.sort((a, b) => a.at - b.at), seconds: duration / FPS};
};

// ---------- analytics ----------

const video = async (ep: EpisodeFile, kind: Kind, id: string, url: string, live: yt.Counts | undefined, range: {start: string; end: string}, spec?: ShortSpec) => {
  const v: VideoStats = {kind, id, url, title: live?.title, live: {views: live?.views ?? 0, likes: live?.likes ?? 0, comments: live?.comments ?? 0}};
  const filters = `video==${id}`;
  const [daily, [t], [engaged], traffic, curve] = await Promise.all([
    yt.report({...range, filters, dimensions: 'day', metrics: ['views', 'estimatedMinutesWatched'], sort: 'day'}),
    yt.report({...range, filters, metrics: ['views', 'estimatedMinutesWatched', 'averageViewDuration', 'averageViewPercentage', 'likes', 'shares', 'subscribersGained']}),
    yt.report({...range, filters, metrics: ['engagedViews']}),
    yt.report({...range, filters, dimensions: 'insightTrafficSourceType', metrics: ['views', 'estimatedMinutesWatched'], sort: '-views'}),
    yt.report({...range, filters, dimensions: 'elapsedVideoTimeRatio', metrics: ['audienceWatchRatio', 'relativeRetentionPerformance'], sort: 'elapsedVideoTimeRatio'}),
  ]);
  if (!daily.length) return v; // nothing processed yet
  v.through = String(daily[daily.length - 1].day);
  v.daily = daily.map((r) => ({day: String(r.day), views: Number(r.views), minutes: Number(r.estimatedMinutesWatched)}));
  v.totals = {
    views: Number(t.views),
    engagedViews: engaged ? Number(engaged.engagedViews) : undefined,
    minutes: Number(t.estimatedMinutesWatched),
    avgSeconds: Number(t.averageViewDuration),
    avgPercent: Number(t.averageViewPercentage),
    likes: Number(t.likes),
    shares: Number(t.shares),
    subscribers: Number(t.subscribersGained),
  };
  v.traffic = traffic.map((r) => ({source: String(r.insightTrafficSourceType), views: Number(r.views), minutes: Number(r.estimatedMinutesWatched)}));
  if (curve.length) {
    v.curve = curve.map((r) => ({at: Number(r.elapsedVideoTimeRatio), watching: Number(r.audienceWatchRatio), relative: r.relativeRetentionPerformance === undefined ? undefined : Number(r.relativeRetentionPerformance)}));
    const m = marks(ep, kind, spec);
    v.marks = m.marks.map((mark) => {
      const share = Math.min(1, mark.at / m.seconds);
      const nearest = v.curve!.reduce((best, p) => (Math.abs(p.at - share) < Math.abs(best.at - share) ? p : best));
      return {...mark, watching: nearest.watching};
    });
  }
  return v;
};

const print = (s: EpisodeStats) => {
  console.log(`\n${s.id}`);
  for (const v of [s.long, s.short, ...Object.values(s.shorts ?? {})]) {
    if (!v) continue;
    console.log(`  ${v.kind === 'long' ? 'Long ' : 'Short'} ${v.url}  ${v.title ?? ''}`);
    console.log(`    Now: ${count(v.live.views, 'view')}, ${count(v.live.likes, 'like')}, ${count(v.live.comments, 'comment')}`);
    if (v.reach) console.log(`    Reach through ${v.reach.through}: ${count(v.reach.impressions, 'impression')}${v.reach.impressions ? `, ${(v.reach.ctr * 100).toFixed(1)}% click-through` : ''}`);
    if (!v.totals) {
      console.log('    No analytics yet. YouTube usually publishes them one to three days after upload.');
      continue;
    }
    const t = v.totals;
    const engaged = t.engagedViews !== undefined && v.kind === 'short' ? ` (${num(t.engagedViews)} engaged)` : '';
    console.log(`    Through ${v.through}: ${count(t.views, 'view')}${engaged}, ${hours(t.minutes)} watched, average view ${clock(t.avgSeconds)} (${Math.round(t.avgPercent)}%), ${count(t.likes, 'like')}, ${count(t.shares, 'share')}, +${count(t.subscribers, 'subscriber')}`);
    if (v.traffic?.length) console.log(`    Traffic: ${v.traffic.slice(0, 6).map((r) => `${SOURCES[r.source] ?? r.source} ${num(r.views)}`).join(', ')}`);
    if (v.marks?.length) console.log(`    Still watching: ${v.marks.map((m) => `${clock(m.at)}${m.label ? ` ${m.label}` : ''} ${pct(m.watching!)}`).join(', ')}`);
  }
  if (s.shortToLong !== undefined) console.log(`  Short to long: ${pct(s.shortToLong)} of the Short's engaged views led to a view of the long video`);
};

const publishedIds = () => (fs.existsSync(EPISODES) ? fs.readdirSync(EPISODES).filter((d) => fs.existsSync(path.join(EPISODES, d, 'out', 'published.json'))).sort() : []);

// Reads every published episode's numbers and saves them in its
// out/stats.json. say: print them too.
export const collect = async (ids: string[], say: boolean): Promise<{stats: EpisodeStats[]; reach: ReachIndex}> => {
  const analytics = yt.canReadAnalytics();
  if (!analytics) console.log('The YouTube login has no Analytics permission, so only public counts are shown. Run `npx tsx scripts/qp.ts auth` to add it.');
  const eps = ids.map((id) => ({ep: loadEpisode(id), pub: loadPublished(id)}));
  const videosOf = (pub: ReturnType<typeof loadPublished>) => [pub.long, pub.short, ...Object.values(pub.shorts ?? {})].filter((v) => v?.id);
  const live = await yt.videoCounts(eps.flatMap(({pub}) => videosOf(pub).map((v) => v!.id!)));
  const end = pacific(new Date());
  let reach = savedReach();
  if (analytics) {
    try {
      reach = await syncReach();
    } catch (e) {
      if (!(e instanceof yt.YtError)) throw e;
      console.log(`Impressions and click-through may be out of date: ${e.message}${yt.hint(e) ? `\n${yt.hint(e)}` : ''}`);
    }
  }
  const read = async ({ep, pub}: (typeof eps)[number]): Promise<EpisodeStats | null> => {
    if (ep.held) return null;
    const since = liveAt(pub);
    if (since && Date.parse(since) > Date.now()) {
      if (say) console.log(`\n${ep.id}: scheduled, goes public ${fmtLocal(since)}`);
      return null;
    }
    const range = {start: pacific(new Date(since ?? Date.now())), end};
    const s: EpisodeStats = {id: ep.id, fetchedAt: new Date().toISOString(), from: range.start, to: range.end};
    const one = async (kind: Kind, p: {id?: string; url?: string}, spec?: ShortSpec) => {
      const id = p.id!;
      const v: VideoStats = analytics
        ? await video(ep, kind, id, p.url ?? '', live[id], range, spec)
        : {kind, id, url: p.url ?? '', title: live[id]?.title, live: {views: live[id]?.views ?? 0, likes: live[id]?.likes ?? 0, comments: live[id]?.comments ?? 0}};
      v.reach = reachBetween(reach, id, range.start) ?? undefined;
      return v;
    };
    if (pub.long?.id) s.long = await one('long', pub.long);
    if (pub.short?.id) s.short = await one('short', pub.short);
    for (const spec of ep.shorts ?? []) {
      const p = pub.shorts?.[spec.kind];
      // The day's later Shorts may still be waiting for their time.
      if (p?.id && !(p.publishAt && Date.parse(p.publishAt) > Date.now())) (s.shorts ??= {})[spec.kind] = await one('short', p, spec);
    }
    // Viewers who tapped the Short's related-video link, against the Short's engaged views.
    const fromShort = s.long?.traffic?.find((r) => r.source === 'SHORTS_CONTENT_LINKS')?.views ?? 0;
    const shortViews = s.short?.totals?.engagedViews ?? s.short?.totals?.views ?? 0;
    if (s.long?.totals && shortViews > 0) s.shortToLong = fromShort / shortViews;
    writeJson(path.join(episodeDir(ep.id), 'out', 'stats.json'), s);
    return s;
  };
  // A few episodes at a time: one by one, the weekly report took minutes.
  const found: (EpisodeStats | null)[] = Array(eps.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({length: 4}, async () => {
    while (next < eps.length) {
      const i = next++;
      found[i] = await read(eps[i]);
    }
  }));
  const all = found.filter((s): s is EpisodeStats => !!s);
  if (say) all.forEach(print);
  return {stats: all, reach};
};

export const stats = async (only?: string) => {
  const ids = only ? [only] : publishedIds();
  if (only && !loadPublished(only).long?.id && !loadPublished(only).short?.id) fail(`${only} isn't published yet`);
  if (!ids.length) return console.log('Nothing published yet.');
  await collect(ids, true);
};

// Where the channel stands: subscribers, watch hours on long videos (the only
// ones the Partner Program counts) over the last year and the last 4 weeks,
// and how much of the watching happens on a TV.
export type ChannelStats = {subscribers: number; hoursYear: number; hoursRecent: number; subsRecent: number; tvShare: number; days: number};
export const channelStats = async (days = 28): Promise<ChannelStats | null> => {
  if (!yt.canReadAnalytics()) return null;
  // Analytics run two or three days behind, so the window ends there.
  const end = pacific(new Date(Date.now() - 3 * 86_400_000));
  const start = plusDays(end, 1 - days);
  const vod = 'creatorContentType==videoOnDemand';
  const [subscribers, year, recent, gained, devices] = await Promise.all([
    yt.subscriberCount(),
    yt.report({start: plusDays(end, -364), end, filters: vod, metrics: ['estimatedMinutesWatched']}),
    yt.report({start, end, filters: vod, metrics: ['estimatedMinutesWatched']}),
    yt.report({start, end, metrics: ['subscribersGained', 'subscribersLost']}),
    yt.report({start, end, dimensions: 'deviceType', metrics: ['estimatedMinutesWatched']}),
  ]);
  const all = devices.reduce((a, r) => a + Number(r.estimatedMinutesWatched), 0);
  const tv = devices.filter((r) => r.deviceType === 'TV').reduce((a, r) => a + Number(r.estimatedMinutesWatched), 0);
  return {
    subscribers,
    hoursYear: Number(year[0]?.estimatedMinutesWatched ?? 0) / 60,
    hoursRecent: Number(recent[0]?.estimatedMinutesWatched ?? 0) / 60,
    subsRecent: Number(gained[0]?.subscribersGained ?? 0) - Number(gained[0]?.subscribersLost ?? 0),
    tvShare: all ? tv / all : 0,
    days,
  };
};

export const collectAll = () => collect(publishedIds(), false);

// The numbers the last collect wrote down, with no questions to YouTube.
export const savedAll = (): {stats: EpisodeStats[]; reach: ReachIndex} => ({
  stats: publishedIds().map((id) => path.join(episodeDir(id), 'out', 'stats.json')).filter((f) => fs.existsSync(f)).map((f) => readJson<EpisodeStats>(f)),
  reach: savedReach(),
});
