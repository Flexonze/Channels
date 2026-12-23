// Impressions and click-through rate, from the daily reach reports of the
// YouTube Reporting API. Kept in data/cache/reports/, since YouTube deletes
// its copies after 60 days.
import fs from 'node:fs';
import path from 'node:path';
import {CACHE, readJson, writeJson} from './util';
import * as yt from './youtube';

const REACH = 'channel_reach_basic_a1';
const DIR = path.join(CACHE, 'reports', REACH);
const INDEX = path.join(DIR, 'index.json');
export type ReachIndex = Record<string, {id: string; createTime: string}>; // by Pacific day
export const pacific = (d: Date) => d.toLocaleDateString('en-CA', {timeZone: 'America/Los_Angeles'});

export const savedReach = (): ReachIndex => (fs.existsSync(INDEX) ? readJson<ReachIndex>(INDEX) : {});

// Downloads new and corrected daily reports, oldest first, so an interrupted
// sync picks up where it stopped.
export const syncReach = async (): Promise<ReachIndex> => {
  const job = await yt.reportJob(REACH);
  if (job.created) console.log('Asked YouTube for a daily reach report (impressions and click-through rate). The first ones arrive within two days.');
  const index = savedReach();
  const newest = Object.values(index).map((r) => r.createTime).sort((a, b) => Date.parse(a) - Date.parse(b)).pop();
  const reports = (await yt.bulkReports(job.id, newest)).sort((a, b) => Date.parse(a.createTime) - Date.parse(b.createTime));
  for (const r of reports) {
    const day = pacific(new Date(r.startTime));
    // A corrected report covers the same day with a later createTime.
    if (index[day] && Date.parse(index[day].createTime) >= Date.parse(r.createTime)) continue;
    fs.mkdirSync(DIR, {recursive: true});
    fs.writeFileSync(path.join(DIR, `${day}.csv`), await yt.downloadReport(r.downloadUrl));
    index[day] = {id: r.id, createTime: r.createTime};
    writeJson(INDEX, index);
  }
  return index;
};

const parsed = new Map<string, Record<string, {impressions: number; clicks: number}>>();
const day = (d: string) => {
  const hit = parsed.get(d);
  if (hit) return hit;
  const [head, ...lines] = fs.readFileSync(path.join(DIR, `${d}.csv`), 'utf8').trim().split(/\r?\n/);
  const cols = head.split(',');
  const [vi, ii, ci] = ['video_id', 'video_thumbnail_impressions', 'video_thumbnail_impressions_ctr'].map((c) => cols.indexOf(c));
  const out: Record<string, {impressions: number; clicks: number}> = {};
  for (const line of lines) {
    const c = line.split(',');
    const v = (out[c[vi]] ??= {impressions: 0, clicks: 0});
    v.impressions += Number(c[ii]);
    v.clicks += Number(c[ii]) * Number(c[ci]);
  }
  parsed.set(d, out);
  return out;
};

// One video's impressions and clicks from a day on, for `days` days (all of
// them without a limit). Null when no report covers that time yet.
export const reachBetween = (index: ReachIndex, id: string, from: string, days?: number) => {
  const all = Object.keys(index).filter((d) => d >= from).sort();
  const end = days ? pacific(new Date(Date.parse(`${from}T12:00:00Z`) + days * 86_400_000)) : undefined;
  const use = end ? all.filter((d) => d < end) : all;
  if (!use.length) return null;
  let impressions = 0;
  let clicks = 0;
  for (const d of use) {
    const v = day(d)[id];
    if (v) [impressions, clicks] = [impressions + v.impressions, clicks + v.clicks];
  }
  return {impressions, clicks, ctr: impressions ? clicks / impressions : 0, through: use[use.length - 1]};
};
