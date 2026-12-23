// The music for an episode's videos, laid to their timelines. qp render runs
// this before anything is drawn. It's the channel's own set of tracks
// (soundtrack.ts); without one, scripts/score.py writes a score instead.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {clipOf, FPS, LEAD, longTimeline, Segment, shortTimeline, Timeline} from '../../src/episode/timeline';
import {episodeDir, EpisodeFile} from './data';
import {bed, bedFile, hasSoundtrack, trackFor} from './soundtrack';
import {fail, ROOT} from './util';

const PY = path.join(ROOT, '.venv', 'bin', 'python');
const sec = (frames: number) => Math.round((frames / FPS) * 1000) / 1000;

const job = (ep: EpisodeFile, name: string, t: Timeline, loop: boolean) => {
  const level = (s: Segment) => (s.kind === 'question' ? ep.levels.indexOf(s.level) : s.kind === 'level' ? s.index : s.kind === 'intro' ? 0 : ep.levels.length - 1);
  return {
    style: ep.style ?? 'sticker',
    // The long video and its Shorts are different pieces in the same style.
    seed: `${ep.id}:${name}`,
    seconds: sec(t.duration),
    loop,
    shift: loop ? sec(LEAD) : 0,
    segments: t.segments.map((s) => ({
      kind: s.kind === 'short-end' || s.kind === 'subscribe' ? 'outro' : s.kind,
      at: sec(s.from),
      len: sec(s.dur),
      // A Short is over in under a minute, so it stays in one key and tune,
      // and only its last questions push harder.
      level: loop ? (s.kind === 'question' && s.n > 3 ? 2 : 0) : level(s),
      ...(s.kind === 'question' ? {reveal: sec(s.timing.enter + s.timing.think), first: s.firstOfLevel} : {}),
    })),
    voice: t.segments.flatMap((s) => (s.cues ?? []).map((c) => [sec(s.from + c.at), sec(s.from + c.at + c.line.frames)])),
    // The missing letters Short shows a song's name and never plays it.
    clips: t.segments.flatMap((s) => {
      const c = s.kind === 'question' && name !== 'short-missing-letters' ? clipOf(s) : null;
      return c ? [[sec(s.from + c.at), sec(s.from + c.at + c.frames)]] : [];
    }),
    out: path.join(episodeDir(ep.id), 'assets', 'music', `${name}.wav`),
  };
};

export const writeScore = (ep: EpisodeFile) => {
  const jobs = [job(ep, 'long', longTimeline(ep), false), ...(ep.shorts ?? []).map((s) => job(ep, `short-${s.kind}`, shortTimeline(ep, s), true))];
  fs.rmSync(path.join(episodeDir(ep.id), 'assets', 'music'), {recursive: true, force: true});
  if (hasSoundtrack()) {
    const used = new Set<string>();
    jobs.forEach((j, i) => {
      // A new track at every level card of the long video, one for a Short.
      const starts = [0, ...j.segments.filter((s) => s.kind === 'level').map((s) => s.at)];
      const plan = j.loop ? [{at: 0, track: trackFor(ep.id, i - 1)}] : starts.map((at, n) => ({at, track: trackFor(ep.id, n)}));
      plan.forEach((p) => used.add(p.track));
      bed({do: 'mix', ...j, plan, tracks: Object.fromEntries(plan.map((p) => [p.track, bedFile(p.track)]))});
      console.log(`  ${path.basename(j.out, '.wav')}: ${plan.map((p) => p.track).join(', ')}`);
    });
    ep.score = jobs.map((j) => path.basename(j.out, '.wav'));
    ep.scoreBy = 'eleven-music';
    console.log(`Music laid: ${[...used].join(', ')}`);
    return;
  }
  delete ep.scoreBy;
  for (const j of jobs) {
    const r = spawnSync(PY, [path.join(ROOT, 'scripts', 'score.py')], {input: JSON.stringify(j), encoding: 'utf8', maxBuffer: 1 << 24, timeout: 10 * 60_000});
    if (r.status !== 0) fail(`writing the music failed: ${r.stderr.trim().split('\n').slice(-5).join('\n')}`);
  }
  ep.score = jobs.map((j) => path.basename(j.out, '.wav'));
  console.log(`Music written: ${ep.score.join(', ')} (${jobs[0].style})`);
};
