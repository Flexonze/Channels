// When episodes go live, and which days already have one. Every run keeps
// today and the next `buffer` days (data/schedule.json) covered, so the days
// the computer is off still get a video.
import fs from 'node:fs';
import path from 'node:path';
import {episodeDir, EpisodeFile, loadEpisode} from './data';
import {liveAt, loadPublished} from './upload';
import {DATA, EPISODES, localDate, readJson} from './util';

type ScheduleFile = {buffer: number; minimum?: number; publishAt: string; shortsAt: string[]};
export const scheduleConfig = () => readJson<ScheduleFile>(path.join(DATA, 'schedule.json'));

export const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + n));
};

// The moment an episode dated `date` goes live, in the Mac's local time.
export const slotFor = (date: string, at = scheduleConfig().publishAt) => {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = at.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm);
};

// Each Short's moment, in the order the episode lists them.
export const shortSlots = (date: string, n: number) => {
  const {shortsAt, publishAt} = scheduleConfig();
  return Array.from({length: n}, (_, i) => slotFor(date, shortsAt[i] ?? publishAt));
};

export const failed = (id: string) => fs.existsSync(path.join(episodeDir(id), 'FAILED.md'));

export const allEpisodes = () =>
  fs.existsSync(EPISODES)
    ? fs
        .readdirSync(EPISODES)
        .filter((d) => fs.existsSync(path.join(EPISODES, d, 'episode.json')))
        .sort()
        .map((d) => loadEpisode(d))
    : [];

export type Entry = {ep: EpisodeFile; date: string; state: 'live' | 'scheduled' | 'held' | 'packaged' | 'unfinished' | 'failed'; at?: Date};

// Every episode and the day it airs: an uploaded one on the day it went (or
// goes) public, the others on their own date.
export const entries = (): Entry[] =>
  allEpisodes().filter((ep) => !ep.supersededBy).map((ep) => {
    // Waiting for a person. Its day is taken, so no run fills it.
    if (ep.held) return {ep, date: ep.date, state: 'held'};
    if (ep.status === 'uploaded') {
      const t = liveAt(loadPublished(ep.id));
      const at = t ? new Date(t) : slotFor(ep.date);
      return {ep, date: localDate(at), at, state: at.getTime() > Date.now() ? 'scheduled' : 'live'};
    }
    // Packaged stays packaged even after a failed upload (usually the login),
    // so the next run uploads it before making anything new.
    if (ep.status === 'packaged') return {ep, date: ep.date, state: 'packaged'};
    return {ep, date: ep.date, state: failed(ep.id) ? 'failed' : 'unfinished'};
  });

// The days that have an episode. A failed one leaves its day free, so the
// next run makes another. So does a held one (since 2026-12-21): it waits
// for a person with no date, and the day still gets a video. On 2026-12-19
// a held episode kept its day and nothing went out.
const takenDays = (list: Entry[]) => new Set(list.filter((e) => e.state !== 'failed' && e.state !== 'held').map((e) => e.date));

// The first day from `from` on with no episode.
export const firstFree = (list: Entry[], from: string) => {
  const taken = takenDays(list);
  let d = from;
  while (taken.has(d)) d = addDays(d, 1);
  return d;
};

// The days from today to today + buffer that have no episode yet.
export const gaps = (list: Entry[], buffer: number, today = localDate()) => {
  const taken = takenDays(list);
  return Array.from({length: buffer + 1}, (_, i) => addDays(today, i)).filter((d) => !taken.has(d));
};

// The last day, from today on without a break, whose long video is on
// YouTube with its date (scheduled, or already live). An episode that is
// made but not uploaded doesn't count: nothing would go out that day.
export const onYouTubeThrough = (list: Entry[], today = localDate()) => {
  const up = new Set(list.filter((e) => e.state === 'scheduled' || e.state === 'live').map((e) => e.date));
  let d = today;
  if (!up.has(d)) return null;
  while (up.has(addDays(d, 1))) d = addDays(d, 1);
  return d;
};
