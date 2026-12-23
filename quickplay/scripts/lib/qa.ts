import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {FPS, longTimeline, shortTimeline} from '../../src/episode/timeline';
import {loudnessOf} from './audio';
import type {Question} from '../../src/episode/types';
import {dequeue, episodeDir, EpisodeFile, loadHistory, saveHistory} from './data';
import {mediaMissing} from './media';
import {modeDef} from './modes';
import {hasSoundtrack} from './soundtrack';
import {stale, targetOf} from './voice';
import {normalize} from './util';
import {writePackage} from './upload';

// ---------- pre-render validation ----------

export const check = (ep: EpisodeFile) => {
  const problems: string[] = [];
  const warn: string[] = [];
  const dir = episodeDir(ep.id);
  if (!ep.mode) return {problems: ['made before the weekday games; it can only be read, not changed'], warn, long: fmt(longTimeline(ep).duration / FPS), shorts: fmt(shortTimeline(ep).duration / FPS), facts: ep.questions.filter((q) => q.fact).length};
  const mode = modeDef(ep.mode);

  ep.questions.forEach((q, i) => {
    if (mediaMissing(q, dir))
      problems.push(
        `Q${i + 1} ${q.answer}: media missing or incomplete${q.media.kind === 'emoji' ? ' (write media.names, then run qp fetch)' : q.media.kind === 'text' ? ' (write media.lines)' : ''}`,
      );
    if (q.media.kind === 'audio' && !q.media.checked) warn.push(`Q${i + 1} ${q.answer}: clip not checked against a transcript, so the title may be sung in it`);
    if (q.media.kind === 'text' && q.media.lines.length) {
      const shown = normalize(q.media.lines.join(' '));
      if (normalize(q.answer).length > 2 && shown.includes(normalize(q.answer))) problems.push(`Q${i + 1} ${q.answer}: the clue shows the answer`);
      const lyrics = path.join(dir, 'assets', 'lyrics', `${q.id}.txt`);
      if (fs.existsSync(lyrics)) {
        if (!/_{3,}/.test(q.media.lines.join(' '))) problems.push(`Q${i + 1}: the lyric needs a ___ blank for the answer`);
        const filled = normalize(q.media.lines.join(' ').replace(/_{3,}/, q.answer));
        if (!normalize(fs.readFileSync(lyrics, 'utf8')).includes(filled)) problems.push(`Q${i + 1}: the lyric, with "${q.answer}" in the blank, isn't in assets/lyrics/${q.id}.txt`);
      }
    }
    if (q.media.kind === 'emoji' && (q.media.names.length < 2 || q.media.names.length > 5)) problems.push(`Q${i + 1} ${q.answer}: use 2 to 5 emoji`);
    if (q.fact && q.fact.length > 100) problems.push(`Q${i + 1} fact is ${q.fact.length} chars, keep it under 100`);
    if (q.fact && !q.factSource) problems.push(`Q${i + 1} fact has no factSource URL`);
    gameProblems(ep, q).forEach((p) => problems.push(`Q${i + 1} ${q.answer}: ${p}`));
    if (q.rival && mediaMissing({...q, media: q.rival.media}, dir)) problems.push(`Q${i + 1} ${q.rival.answer}: media missing`);
  });
  const answers = ep.questions.flatMap((q) => [q.answer, ...(q.rival ? [q.rival.answer] : [])]).map((a) => a.toLowerCase());
  const dupes = answers.filter((a, i) => answers.indexOf(a) !== i);
  if (dupes.length) problems.push(`duplicate answers: ${dupes.join(', ')}`);

  const facts = ep.questions.filter((q) => q.fact).length;
  const ratio = facts / ep.questions.length;
  const [min, max] = mode.facts;
  if (ratio < min || ratio > max) problems.push(`${facts} facts on ${ep.questions.length} questions; ${mode.name} wants ${Math.ceil(min * ep.questions.length)} to ${Math.floor(max * ep.questions.length)}`);

  if (!ep.shorts?.length) problems.push('no Shorts');
  for (const s of ep.shorts ?? []) {
    if (s.items.some((x) => !ep.questions[x.q])) problems.push(`short ${s.kind}: points at a question that doesn't exist`);
    if (new Set(s.items.map((x) => x.q)).size !== s.items.length) problems.push(`short ${s.kind}: asks the same question twice`);
    if (s.kind === 'real-or-fake') s.items.forEach((x) => !x.claim && problems.push(`short ${s.kind}: question ${x.q + 1} has no claimed name`));
    const tough = s.items.filter((x) => ep.questions[x.q] && ep.questions[x.q].level !== 'easy' && ep.questions[x.q].level !== 'medium');
    if (tough.length) warn.push(`short ${s.kind} asks ${tough.map((x) => `Q${x.q + 1} ${ep.questions[x.q].answer} (${ep.questions[x.q].level})`).join(', ')}: Shorts should be easy or medium, so most viewers get most of them`);
    const secs = shortTimeline(ep, s).duration / FPS;
    if (secs > 59) problems.push(`short ${s.kind} is ${fmt(secs)}; keep it under a minute`);
  }
  if (!ep.style) problems.push('no art direction (style)');
  if (!ep.handle) problems.push('no channel handle');
  problems.push(...stale(ep).map((x) => `${x}; run qp voice ${ep.id}`));
  if (ep.voice && ep.voice.name !== 'none' && Object.values(ep.voice.lines).some((l) => !l.words?.length)) problems.push(`some lines have no captions; run qp voice ${ep.id}`);
  if (ep.teaser.length < 3 || ep.teaser.some((i) => !ep.questions[i])) problems.push('teaser needs 3 valid question indexes');

  const c = ep.copy;
  if (!c) problems.push('copy is missing (titles, description, tags, shorts)');
  else {
    if (c.titles.length < 3) problems.push('copy.titles needs 3 options');
    c.titles.forEach((t) => t.length > 100 && problems.push(`title over 100 chars: ${t}`));
    if (!c.title) problems.push('copy.title is missing: pick the title to upload with, one of copy.titles');
    else if (c.title.length > 100) problems.push(`copy.title over 100 chars: ${c.title}`);
    if (!c.description || c.description.length > 3500) problems.push('copy.description missing or over 3500 chars (chapters and credits get appended)');
    if (c.tags.join(',').length > 450) problems.push('copy.tags over 450 chars total');
    for (const s of ep.shorts ?? []) {
      const t = c.shorts?.[s.kind];
      if (!t?.title || t.title.length > 100) problems.push(`copy.shorts["${s.kind}"].title missing or over 100 chars`);
      if (!t?.description) problems.push(`copy.shorts["${s.kind}"].description missing`);
    }
  }

  const secs = longTimeline(ep).duration / FPS;
  const [least, most] = [1, -1].map((x) => targetOf(ep) - x * (ep.target ? targetOf(ep) * 0.1 : 45));
  if (secs > most) problems.push(`long video is ${fmt(secs)}; keep it under ${fmt(most)} (shorten or drop some facts, then run qp voice)`);
  if (secs < least) problems.push(`long video is ${fmt(secs)}; keep it over ${fmt(least)} (add facts, then run qp voice)`);
  const shorts = (ep.shorts ?? []).map((s) => `${s.kind} ${fmt(shortTimeline(ep, s).duration / FPS)}`).join(', ');
  return {problems, warn, long: fmt(secs), shorts, facts};
};

// What a question needs for the episode's game.
const gameProblems = (ep: EpisodeFile, q: Question) => {
  const out: string[] = [];
  if (ep.mode === 'real-or-fake' && !q.claim) out.push('no claimed name');
  if (ep.mode === 'choices') {
    if (q.options?.length !== 4 || new Set(q.options.map((o) => o.toLowerCase())).size !== 4) out.push('needs four different choices');
    else if (!q.options.includes(q.answer)) out.push('the answer is not one of the choices');
  }
  if (ep.mode === 'higher-lower') {
    if (!q.rival || !q.value) out.push('no rival or no view count');
    else if (q.value <= q.rival.value) out.push(`${q.rival.answer} has more views, so the answer is wrong`);
  }
  return out;
};

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// ---------- post-render checks ----------

const probe = (file: string) => {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate:format=duration', '-of', 'json', file]).toString();
  return JSON.parse(out) as {streams: {codec_type: string; width?: number; height?: number; r_frame_rate?: string}[]; format: {duration: string}};
};

const grab = (file: string, times: number[], outFile: string, width: number, cols: number) => {
  const tmp = fs.mkdtempSync(path.join(path.dirname(outFile), '.frames-'));
  times.forEach((t, i) =>
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', t.toFixed(2), '-i', file, '-frames:v', '1', '-vf', `scale=${width}:-2`, path.join(tmp, `f${String(i).padStart(2, '0')}.png`)]),
  );
  const rows = Math.ceil(times.length / cols);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', path.join(tmp, 'f%02d.png'), '-vf', `tile=${cols}x${rows}:padding=6:color=white`, '-frames:v', '1', outFile]);
  fs.rmSync(tmp, {recursive: true, force: true});
};

export const qa = (ep: EpisodeFile) => {
  const dir = episodeDir(ep.id);
  const problems: string[] = [];
  const report: string[] = [];
  const specs = [
    {name: 'long', w: 1920, h: 1080, t: longTimeline(ep)},
    ...(ep.shorts ?? []).map((s) => ({name: `short-${s.kind}`, w: 1080, h: 1920, t: shortTimeline(ep, s)})),
  ];
  if (hasSoundtrack() && ep.scoreBy !== 'eleven-music') problems.push("it doesn't have the channel's music (data/soundtrack.json); run qp render again");
  for (const s of specs) {
    const file = path.join(dir, 'out', `${s.name}.mp4`);
    if (!fs.existsSync(file)) {
      problems.push(`${s.name}.mp4 missing`);
      continue;
    }
    const p = probe(file);
    const v = p.streams.find((x) => x.codec_type === 'video');
    const hasAudio = p.streams.some((x) => x.codec_type === 'audio');
    const dur = Number(p.format.duration);
    const want = s.t.duration / FPS;
    if (!v || v.width !== s.w || v.height !== s.h) problems.push(`${s.name}: wrong size ${v?.width}x${v?.height}`);
    if (v?.r_frame_rate !== '30/1') problems.push(`${s.name}: frame rate ${v?.r_frame_rate}`);
    if (!hasAudio) problems.push(`${s.name}: no audio track`);
    if (Math.abs(dur - want) > 0.6) problems.push(`${s.name}: duration ${dur.toFixed(1)} s, expected ${want.toFixed(1)} s`);
    const {I, peak} = loudnessOf(file);
    if (!(I > -16 && I < -12.5)) problems.push(`${s.name}: loudness ${I} LUFS, expected about -14`);
    if (!(peak <= -0.5)) problems.push(`${s.name}: peak ${peak} dBFS is too hot`);
    report.push(`${s.name}: ${v?.width}x${v?.height}, ${dur.toFixed(1)} s, ${I} LUFS, peak ${peak} dBFS`);

    // Frames to look at: a spread of questions mid-timer and at the answer.
    // A Short has to make sense at once, so its sheet starts with its first second.
    const times: number[] = s.name === 'long' ? [] : [0, 1];
    const qs = s.t.segments.filter((x) => x.kind === 'question');
    const pick = s.name === 'long' ? [0, 0.1, 0.3, 0.5, 0.65, 0.8, 0.92, 1].map((x) => Math.round(x * (qs.length - 1))) : qs.map((_, i) => i);
    const intro = s.t.segments[0];
    if (intro.kind !== 'question') times.push((intro.from + intro.dur / 2) / FPS);
    if (s.name === 'long') {
      const lvl = s.t.segments.find((x) => x.kind === 'level')!;
      times.push((lvl.from + 30) / FPS);
    }
    for (const i of [...new Set(pick)].filter((i) => qs[i])) {
      const q = qs[i] as Extract<typeof qs[number], {kind: 'question'}>;
      times.push((q.from + q.timing.enter + q.timing.think * 0.6) / FPS);
      times.push((q.from + q.timing.enter + q.timing.think + q.timing.reveal + 30) / FPS);
    }
    const tail = s.t.segments.filter((x) => x.kind === 'outro' || x.kind === 'subscribe' || x.kind === 'short-end');
    tail.forEach((x) => times.push((x.from + Math.min(x.dur - 20, 150)) / FPS));
    const sheet = path.join(dir, 'review', `frames-${s.name}.png`);
    fs.mkdirSync(path.dirname(sheet), {recursive: true});
    grab(file, times, sheet, s.name === 'long' ? 480 : 270, s.name === 'long' ? 4 : 4);
    report.push(`frames: ${sheet}`);
  }
  return {problems, report};
};

// ---------- packaging ----------

export const pkg = (ep: EpisodeFile) => {
  const file = writePackage(ep);
  const h = loadHistory();
  for (const q of ep.questions) for (const id of [q.id, ...(q.rival ? [q.rival.id] : [])]) h.used[`${ep.format}:${id}`] = ep.date;
  const prev = h.episodes.find((e) => e.id === ep.id);
  h.episodes = h.episodes.filter((e) => e.id !== ep.id);
  h.episodes.push({id: ep.id, date: ep.date, format: ep.format, status: prev?.status === 'uploaded' ? 'uploaded' : 'packaged', mode: ep.mode, style: ep.style, shorts: ep.shorts?.map((s) => s.kind)});
  saveHistory(h);
  if (!prev) dequeue(ep.format);
  return file;
};
