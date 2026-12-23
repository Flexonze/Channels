// Quickplay episode tool. The make-episode skill drives it; every step is
// also safe to run by hand.
//
//   npx tsx scripts/qp.ts topics                      the queue in data/topics.json, every topic by score, and what runs next
//   npx tsx scripts/qp.ts list <Wikipedia page> [--grep re] [--limit n]   a list page's rows, to pick pool answers from
//   npx tsx scripts/qp.ts pool <topic> <candidates file> [--max n] [--force]   build data/pools/<topic>.json
//   npx tsx scripts/qp.ts queue                       same as topics
//   npx tsx scripts/qp.ts queue add <topic id | file.json>   put a topic back on the queue, or add new ones from a file of definitions
//   npx tsx scripts/qp.ts queue drop <topic id>        take a topic off the queue, and retire it if its pool couldn't be built
//   npx tsx scripts/qp.ts pool-edit <topic> [--drop id,id] [--tier id=2,id=3]   fix a pool
//   npx tsx scripts/qp.ts schedule [--buffer n]       which days have an episode and how far YouTube is scheduled; finishes uploads that were waiting for something
//   npx tsx scripts/qp.ts new [--topic id] [--mode id] [--style id] [--date YYYY-MM-DD] [--minutes n] [--buffer n] [--fresh]
//                                 makes an episode for the first day without one, in that weekday's game and the next art direction (prints
//                                 UPLOAD <id> when a packaged episode is waiting, RESUME <id> for an unfinished one, POOL <topic> when the
//                                 topic has no pool, FULL when the buffer is full)
//   npx tsx scripts/qp.ts fetch <id>                 download missing media (after writing emoji names)
//   npx tsx scripts/qp.ts swap <id> <n> [--with <poolId>]   replace question n with a spare
//   npx tsx scripts/qp.ts flip <id> <n>              real or fake and choices: pick other wrong names for question n
//   npx tsx scripts/qp.ts shots <id> <n> <i,j,k>     games: choose screenshots by index, hardest first
//   npx tsx scripts/qp.ts sources <id>                (re)build sources.json
//   npx tsx scripts/qp.ts source <id> <n> [Wikipedia title]   fix (or clear) a fact source
//   npx tsx scripts/qp.ts sheet <id>                 contact sheet PNGs in review/
//   npx tsx scripts/qp.ts voice <id> [--silent]      speak the narration and fit the length (run it after any change to questions, facts or the Shorts)
//                                 uses ElevenLabs when a key is saved and the plan has room; --free records with the free voice anyway
//   npx tsx scripts/qp.ts voice-key                  save an ElevenLabs API key (asks for it), and audition four voices
//   npx tsx scripts/qp.ts voice-pick [n]             the auditions, or choose one of them
//   npx tsx scripts/qp.ts music [make [name]]        the channel's music set, or make the tracks of it that don't exist yet (Eleven Music)
//   npx tsx scripts/qp.ts frames <id> long|thumbs|<kind of Short> <f1,f2,...>   stills for checking a layout
//   npx tsx scripts/qp.ts check <id>                 validate before rendering
//   npx tsx scripts/qp.ts render <id> [--only long|shorts|thumbs|<kind of Short>]
//   npx tsx scripts/qp.ts qa <id>                    probe, loudness, frame sheets in review/
//   npx tsx scripts/qp.ts package <id>               upload.json, upload.md, history
//   npx tsx scripts/qp.ts auth [--check]             sign in to YouTube once (or show the connected channel)
//   npx tsx scripts/qp.ts upload <id> [--now] [--private] [--dry-run] [--force]
//                                 upload the long video and the Shorts, each scheduled for its time on the episode's date (--now: public right away)
//   npx tsx scripts/qp.ts replace <id> [--only <kind of Short>] [--by <episode>]   before a new version of an episode that isn't public yet: takes the old uploads off the schedule
//   npx tsx scripts/qp.ts upload <id> --hold         upload private with no date, for someone to watch first
//   npx tsx scripts/qp.ts release <id> [--date YYYY-MM-DD]   give a held episode its dates: the first free day, or the one given
//   npx tsx scripts/qp.ts master <id>              finish a render whose mastering failed, from the raw render it kept
//   npx tsx scripts/qp.ts rethumb <id> [--only long]   put freshly rendered thumbnails (qp render <id> --only thumbs) on its videos that aren't public yet
//   npx tsx scripts/qp.ts status [id]
//   npx tsx scripts/qp.ts stats [id]                views, impressions, CTR, traffic, retention per section (out/stats.json)
//   npx tsx scripts/qp.ts report [--if-due] [--dry-run] [--saved]   the weekly report in data/reports/, and the changes it makes (--dry-run: show them, write nothing; --saved: the same from the last numbers read, in seconds)
//   npx tsx scripts/qp.ts styles                     the art direction test so far
//   npx tsx scripts/qp.ts song-clips [--make-private --confirm n]   uploads that play song clips
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {LevelKey} from '../src/brand/tokens';
import type {Mode, Question, ShortKind, StyleId} from '../src/episode/types';
import {
  byScore,
  episodeDir,
  EpisodeFile,
  hasPool,
  inSeason,
  lastUsedFn,
  learned,
  LEVEL_TIER,
  loadEpisode,
  loadHistory,
  nextEpisodeId,
  nextTopic,
  note,
  pickItems,
  playGroups,
  pool,
  poolFile,
  PoolItem,
  saveEpisode,
  saveHistory,
  seasonStart,
  Topic,
  topic,
  topicScore,
  TopicDef,
  TOPICS_FILE,
  topicsFile,
} from './lib/data';
import {buildMedia, deezerTrack, fetchEmoji, fetchShots, filmgrabFrames, iconExists, lrclibLyrics, mediaMissing, sourceReady, trailerFrames, tvmazeFrames} from './lib/media';
import {decoys, dress, findPair, formats, minutesFor, misfit, modeDef, modeFor, modeLevels, MODES, stretch, pairItems, pickShorts} from './lib/modes';
import {check, pkg, qa} from './lib/qa';
import {savedReach} from './lib/reach';
import {masterKept, Only, renderEpisode, renderFrames, renderSheet} from './lib/render';
import {report, reportDue} from './lib/report';
import {addDays, entries, firstFree, gaps, onYouTubeThrough, scheduleConfig, shortSlots, slotFor} from './lib/schedule';
import {songVideos, tagSongs} from './lib/songs';
import {bedFile, makeSoundtrack, soundtrack} from './lib/soundtrack';
import {savedAll, stats} from './lib/stats';
import {chooseStyle, stylesConfig, updateStyles} from './lib/styles';
import {finishUploaded, loadPublished, refreshThumbs, release, retireUploads, upload} from './lib/upload';
import {ElevenError, plan, saveKey} from './lib/eleven';
import {audition, auditions, episodesAMonth, narrationAhead, pickVoice, speak, targetOf} from './lib/voice';
import {DATA, daysBetween, EPISODES, fail, fmtLocal, localDate, normalize, readJson, rng, shuffle, slugify, writeJson} from './lib/util';
import {fetchTitle, fileCredits, listPage, LookupItem, lookupAll, Page, pages, pageviews, setCached, Source} from './lib/wiki';
import * as yt from './lib/youtube';

// A reader that stops early (qp topics | head) is not an error.
process.stdout.on('error', () => undefined);

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i > -1 ? args[i + 1] : undefined;
};
const has = (name: string) => args.includes(`--${name}`);
const BOOLEAN = ['--fresh', '--check', '--private', '--dry-run', '--force', '--now', '--silent', '--free', '--if-due', '--make-private', '--hold', '--saved'];
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && !BOOLEAN.includes(args[i - 1])));
const [cmd, id, ...rest] = positional;

type SourceRow = {n: number; id: string; answer: string} & Partial<Source>;
const sourcesFile = (epId: string) => path.join(episodeDir(epId), 'sources.json');

// How to find an item's Wikipedia page: the page the pool names, or the
// topic's hints (likely exact titles first, then search).
const fill = (tpl: string, q: {answer: string; year?: number}) => tpl.replaceAll('{answer}', q.answer).replaceAll('{year}', String(q.year ?? ''));
const lookupItem = (t: Topic, q: {id: string; answer: string; year?: number}, item?: PoolItem): LookupItem => {
  if (item?.wiki) return {id: q.id, answer: q.answer, exact: [item.wiki], query: item.wiki};
  const w = t.wiki ?? {};
  return {
    id: q.id,
    answer: q.answer,
    exact: (w.exact ?? ['{answer}']).map((e) => fill(e, q)),
    ...(w.accept ? {accept: new RegExp(w.accept, 'i')} : {}),
    query: fill(w.query ?? '{answer}', q),
    ...(w.prefer ? {prefer: new RegExp(w.prefer, 'i')} : {}),
  };
};

// A pool item as a question, with the fields the renderer and upload use.
const toQuestion = (it: PoolItem, level: Question['level'], media: Question['media']): Question => ({
  id: it.id,
  answer: it.answer,
  level,
  media,
  ...(it.year ? {year: it.year} : {}),
  ...(it.credit ? {credit: it.credit} : {}),
  ...(media.kind === 'audio' && media.artist ? {byline: media.artist} : {}),
  ...(media.kind === 'text' && media.sub ? {byline: media.sub} : {}),
});

const writeSources = async (ep: EpisodeFile, only?: number) => {
  const file = sourcesFile(ep.id);
  const rows: SourceRow[] = fs.existsSync(file) ? readJson<SourceRow[]>(file) : [];
  const idx = ep.questions.map((_, i) => i).filter((i) => only === undefined || i === only);
  const t = topic(ep.format);
  const items = new Map(pool(ep.format).map((p) => [p.id, p]));
  const found = await lookupAll(ep.format, idx.map((i) => lookupItem(t, ep.questions[i], items.get(ep.questions[i].id))));
  idx.forEach((i, k) => {
    const q = ep.questions[i];
    rows[i] = {n: i + 1, id: q.id, answer: q.answer, ...(found[k] ?? {})};
  });
  writeJson(file, rows);
};

// The three items on the intro and the thumbnail: two everyone knows and one
// they might not. Never the first question, which comes right after the intro.
const pickTeaser = (qs: Question[], seed: string) => {
  const rand = rng(seed + 'teaser');
  const at = (lvl: LevelKey) => shuffle(qs.map((q, i) => ({q, i})).filter((x) => x.i > 0 && x.q.level === lvl), rand).map((x) => x.i);
  const [easy, medium] = [at('easy'), at('medium')];
  return [easy[0], easy[1], medium[0]].filter((x) => x !== undefined);
};

const handle = () => readJson<{handle: string}>(path.join(DATA, 'channel.json')).handle;

// Views over the last 60 days for a whole pool, for higher or lower. Fresh
// every time: the number is on screen.
const poolViews = async (topicId: string) => {
  const items = pool(topicId).filter((i) => i.wiki);
  const pv = await pageviews([...new Set(items.map((i) => i.wiki!))]);
  return new Map(items.map((i) => [i.id, pv.get(i.wiki!) ?? 0]));
};

// Each episode is made for a day: the first one from today on that has no
// episode, as long as it's within the buffer.
const cmdNew = async () => {
  const today = localDate();
  const buffer = Number(flag('buffer') ?? scheduleConfig().buffer);
  const h = loadHistory();
  const list = entries();
  // History only knows an episode once it's packaged. One still being made, or
  // stopped halfway, counts too, or the next day gets its topic again (90s
  // songs for 2027-01-03 and again for the 4th). Only in memory: it isn't saved.
  for (const {ep, date, state} of list)
    if (state !== 'held' && ep.mode && !h.episodes.some((e) => e.id === ep.id)) {
      h.episodes.push({id: ep.id, date, format: ep.format, status: ep.status ?? state, mode: ep.mode, style: ep.style, shorts: ep.shorts?.map((s) => s.kind)});
      for (const q of ep.questions) for (const id of [q.id, ...(q.rival ? [q.rival.id] : [])]) h.used[`${ep.format}:${id}`] ??= date;
    }
  if (!has('fresh')) {
    // An episode that's packaged but not up yet goes before making a new one, oldest first.
    const waiting = list.find((e) => e.state === 'packaged');
    if (waiting) {
      console.log(`UPLOAD ${waiting.ep.id} is packaged and not uploaded yet. Upload it before making a new episode. Pass --fresh to make one anyway.`);
      return;
    }
    // Resume an unfinished episode for today or later instead of starting over.
    // One with FAILED.md is left alone, and its day gets a new episode.
    const forDate = flag('date');
    const open = list.find((e) => e.state === 'unfinished' && (forDate ? e.date === forDate : e.date >= today));
    if (open) {
      console.log(`RESUME ${open.ep.id} (status: ${open.ep.status}). Pass --fresh to start another.`);
      return;
    }
  }
  const date = flag('date') ?? firstFree(list, today);
  if (!flag('date') && !has('fresh') && date > addDays(today, buffer)) {
    console.log(`FULL every day from ${today} to ${addDays(today, buffer)} has an episode. Nothing to make.`);
    return;
  }
  const forced = flag('topic') ?? flag('format');
  const gap = formats().topicGapDays;
  const fit = (t: Topic, m: Mode) => (sourceReady(t) ? misfit(t, m) : `source ${t.source} not built yet`);
  let mode = (flag('mode') ?? modeFor(date)) as Mode;
  modeDef(mode);
  let t: Topic;
  if (forced) {
    t = topic(forced);
    const why = fit(t, mode);
    // A forced topic keeps its day's game when it can, else the first that suits it.
    if (why && flag('mode')) fail(why);
    if (why) mode = MODES().find((m) => !fit(t, m)) ?? fail(why);
  } else {
    // The day's game first. If no topic suits it, the game unused the longest.
    const lastPlayed = (m: Mode) => h.episodes.filter((e) => e.mode === m).map((e) => e.date).sort().pop() ?? '';
    const order = flag('mode') ? [mode] : [mode, ...MODES().filter((m) => m !== mode).sort((a, b) => lastPlayed(a).localeCompare(lastPlayed(b)))];
    let found: Topic | null = null;
    for (const m of order) {
      const next = nextTopic(date, m, h, fit, gap);
      if (next.topic) {
        [found, mode] = [next.topic, m];
        break;
      }
      console.log(`No topic for ${modeDef(m).name}: ${next.skipped.join(', ')}`);
    }
    t = found ?? fail('no topic can run. Add topics with qp queue add (see the make-episode skill).');
  }
  if (!hasPool(t.id)) {
    console.log(`POOL ${t.id} has no pool yet (for ${modeDef(mode).name}, which needs ${modeDef(mode).minPool} items or more). Build it (qp list, then qp pool ${t.id} <candidates file>), then run qp new again.`);
    return;
  }
  const epId = nextEpisodeId(date, t.id);
  const dir = episodeDir(epId);
  const assets = path.join(dir, 'assets');
  fs.mkdirSync(assets, {recursive: true});
  const minutes = Number(flag('minutes') ?? minutesFor(date, t));
  const levels = stretch(modeLevels(mode, t.kind), minutes);
  const look = flag('style') ? {style: flag('style') as StyleId, why: 'asked for'} : chooseStyle(date, epId);
  const items = new Map(pool(t.id).map((p) => [p.id, p]));
  const questions: Question[] = [];
  let spares: EpisodeFile['spares'] = {};
  const total = levels.reduce((n, l) => n + l.count, 0);
  console.log(`${epId}: goes live ${fmtLocal(slotFor(date))}. ${modeDef(mode).name}, ${total} ${t.noun}${minutes === 9 ? '' : ` in a ${minutes} minute edition`}, ${look.style} look (${look.why}). Building media...`);
  if (mode === 'higher-lower') {
    const views = await poolViews(t.id);
    for (const p of pairItems(t.id, levels, views, h, epId, date)) {
      try {
        questions.push(await duel(t, p, views, assets));
      } catch (e) {
        console.log(`  skip ${p.hi.answer} and ${p.lo.answer}: ${(e as Error).message}`);
      }
    }
  } else {
    const got = pickItems(t.id, levels, h, epId, date);
    spares = got.spares;
    for (const {level, item} of got.picked) {
      let it: PoolItem | undefined = item;
      while (it) {
        try {
          const media = await buildMedia(t, it, assets, level);
          questions.push(toQuestion(it, level, media));
          break;
        } catch (e) {
          console.log(`  skip ${it.answer}: ${(e as Error).message}`);
          const next = spares[level]?.shift();
          it = next ? items.get(next) : undefined;
        }
      }
    }
  }
  // A level that came up short keeps its place with the questions it has.
  const made = levels.map((l) => ({...l, count: questions.filter((q) => q.level === l.key).length})).filter((l) => l.count);
  const ep: EpisodeFile = {
    id: epId,
    date,
    format: t.id,
    mode,
    style: look.style,
    handle: handle(),
    title: t.title,
    noun: t.noun,
    ...(t.thing ? {thing: t.thing} : {}),
    prompt: t.prompt,
    ...(minutes === 9 ? {} : {target: minutes * 60}),
    levels: made,
    questions,
    teaser: pickTeaser(questions, epId),
    status: 'draft',
    spares,
    log: [],
  };
  questions.forEach((_, i) => dress(ep, i));
  ep.shorts = pickShorts(ep, t.kind, h.episodes.flatMap((e) => e.shorts ?? []), learned().shorts);
  note(ep, `created with ${questions.length} questions`);
  saveEpisode(ep);
  console.log('Looking up Wikipedia sources for facts...');
  await writeSources(ep);
  console.log(`\nCreated ${epId} in ${dir}`);
  console.log(`Shorts: ${ep.shorts.map((s) => s.kind).join(', ')}. Sources: ${sourcesFile(epId)}`);
  console.log(`Facts: ${modeDef(mode).name} wants ${Math.ceil(modeDef(mode).facts[0] * questions.length)} to ${Math.floor(modeDef(mode).facts[1] * questions.length)}.`);
  if (t.kind === 'emoji') console.log('Next: write media.names for every question (names from data/fluent-emoji-names.txt), then qp fetch.');
  if (t.source === 'lrclib') console.log('Next: for every question, pick a line from assets/lyrics/<question id>.txt, write it in media.lines with ___ for the missing words, and set answer to those words.');
};

// A higher or lower question: the winner is the answer, the other its rival.
const duel = async (t: Topic, p: {level: LevelKey; hi: PoolItem; lo: PoolItem}, views: Map<string, number>, assets: string): Promise<Question> => {
  const q = toQuestion(p.hi, p.level, await buildMedia(t, p.hi, assets, p.level));
  const media = await buildMedia(t, p.lo, assets, p.level);
  return {...q, value: views.get(p.hi.id)!, rival: {id: p.lo.id, answer: p.lo.answer, media, value: views.get(p.lo.id)!, ...(p.lo.credit ? {credit: p.lo.credit} : {})}};
};

// After question i changed: its wrong names, and any Short that claims one.
const redress = (ep: EpisodeFile, i: number, salt = '') => {
  dress(ep, i);
  const q = ep.questions[i];
  if (salt && q.claim && q.claim !== q.answer) q.claim = decoys(ep.format, q, 1, ep.id + salt)[0];
  if (salt && q.options) q.options = shuffle([q.answer, ...decoys(ep.format, q, 3, ep.id + salt)], rng(`${ep.id}${salt}:${q.id}`));
  for (const s of ep.shorts ?? [])
    for (const x of s.items) if (x.q === i && x.options) x.options = shuffle([q.answer, ...decoys(ep.format, q, 3, `${ep.id}:short${salt}`)], rng(`${ep.id}:short${salt}:${q.id}`));
  for (const s of ep.shorts ?? [])
    for (const x of s.items) if (x.q === i && x.claim) x.claim = rng(`${ep.id}:${q.id}:claim`)() < 0.5 ? q.answer : decoys(ep.format, q, 1, `${ep.id}:short${salt}`)[0];
};

const cmdFetch = async (ep: EpisodeFile) => {
  const assets = path.join(episodeDir(ep.id), 'assets');
  let n = 0;
  for (const [i, q] of ep.questions.entries()) {
    if (!mediaMissing(q, episodeDir(ep.id))) continue;
    if (q.media.kind === 'emoji' && !q.media.names.length) continue; // puzzle not written yet
    try {
      if (q.media.kind === 'emoji') q.media.srcs = await fetchEmoji(q.media.names, assets);
      else if (q.media.kind === 'screens' && (q.media.appid || q.media.ref) && q.media.alts) {
        const picks = q.media.srcs.map((s) => Number(/-(\d+)\.jpg$/.exec(s)?.[1]));
        q.media.srcs = await fetchShots(q.media.appid ?? q.media.ref!, q.media.alts, picks, assets);
      } else {
        const item = pool(ep.format).find((p) => p.id === q.id)!;
        q.media = await buildMedia(topic(ep.format), item, assets, q.level);
      }
      n++;
    } catch (e) {
      console.log(`Q${i + 1} ${q.answer}: ${(e as Error).message}`);
    }
  }
  note(ep, `fetch: ${n} questions updated`);
  saveEpisode(ep);
  const missing = ep.questions.filter((q) => mediaMissing(q, episodeDir(ep.id))).length;
  console.log(`${n} updated, ${missing} still missing`);
};

const cmdSwap = async (ep: EpisodeFile, n: number) => {
  const i = n - 1;
  const old = ep.questions[i] ?? fail(`no question ${n}`);
  const t = topic(ep.format);
  const items = new Map(pool(ep.format).map((p) => [p.id, p]));
  const inEpisode = new Set(ep.questions.flatMap((q) => [q.id, ...(q.rival ? [q.rival.id] : [])]));
  if (ep.mode === 'higher-lower') {
    // A pair is swapped whole: another two with the level's gap between them.
    const views = await poolViews(ep.format);
    const p = findPair(pool(ep.format), views, old.level, inEpisode, `${ep.id}:swap${n}:${ep.log.length}`, lastUsedFn(ep.format, loadHistory(), ep.date)) ?? fail(`no other pair left for ${old.level}`);
    ep.questions[i] = await duel(t, p, views, path.join(episodeDir(ep.id), 'assets'));
    redress(ep, i);
    note(ep, `swap Q${n}: ${old.answer} and ${old.rival?.answer} -> ${p.hi.answer} and ${p.lo.answer}`);
    saveEpisode(ep);
    await writeSources(ep, i);
    console.log(`Q${n}: now ${p.hi.answer} against ${p.lo.answer}`);
    return;
  }
  const want = flag('with');
  const queue = want ? [want] : [...(ep.spares[old.level] ?? [])];
  for (const candidate of queue) {
    const it = items.get(candidate);
    if (!it || inEpisode.has(candidate)) {
      if (want) fail(`${want} is not in the pool or is already in the episode`);
      continue;
    }
    try {
      const media = await buildMedia(t, it, path.join(episodeDir(ep.id), 'assets'), old.level);
      ep.questions[i] = toQuestion(it, old.level, media);
      redress(ep, i);
      ep.spares[old.level] = (ep.spares[old.level] ?? []).filter((s) => s !== candidate);
      note(ep, `swap Q${n}: ${old.answer} -> ${it.answer}`);
      saveEpisode(ep);
      await writeSources(ep, i);
      console.log(`Q${n}: ${old.answer} -> ${it.answer} (${ep.spares[old.level]?.length ?? 0} spares left for ${old.level})`);
      if (t.kind === 'emoji') console.log('Write media.names for it, then qp fetch.');
      return;
    } catch (e) {
      console.log(`  ${it.answer} failed: ${(e as Error).message}`);
      ep.spares[old.level] = (ep.spares[old.level] ?? []).filter((s) => s !== candidate);
    }
  }
  // Out of spares: take the least recently used pool item that suits the level.
  const lastUsed = lastUsedFn(ep.format, loadHistory(), ep.date);
  const fallback = playGroups(pool(ep.format), old.level)
    .map((g) => g.filter((p) => !inEpisode.has(p.id)).sort((a, b) => lastUsed(a.id).localeCompare(lastUsed(b.id)))[0])
    .find(Boolean) ?? fail(`no replacement left for ${old.level}`);
  args.push('--with', fallback.id);
  return cmdSwap(ep, n);
};

const cmdShots = async (ep: EpisodeFile, n: number, list: string) => {
  const q = ep.questions[n - 1] ?? fail(`no question ${n}`);
  if (q.media.kind !== 'screens' || !(q.media.appid || q.media.ref) || !q.media.alts) return fail('not a question with screenshots or frames');
  if (!list) {
    console.log(`${q.answer}: ${q.media.alts.length} screenshots available (0 to ${q.media.alts.length - 1}); current: ${q.media.srcs.join(', ')}`);
    return;
  }
  const picks = list.split(',').map(Number);
  q.media.srcs = await fetchShots(q.media.appid ?? q.media.ref!, q.media.alts, picks, path.join(episodeDir(ep.id), 'assets'));
  note(ep, `shots Q${n}: ${picks.join(',')}`);
  saveEpisode(ep);
  console.log(`Q${n} ${q.answer}: clues are now screenshots ${picks.join(', ')}`);
};

// ---------- topics and pools ----------

const cmdTopics = () => {
  const f = topicsFile();
  const h = loadHistory();
  const date = flag('date') ?? localDate();
  const mode = (flag('mode') ?? modeFor(date)) as Mode;
  const fit = (t: Topic, m: Mode) => (sourceReady(t) ? misfit(t, m) : `source ${t.source} not built yet`);
  const next = nextTopic(date, mode, h, fit, formats().topicGapDays).topic?.id;
  f.queue.forEach((id, i) => {
    const t = topic(id);
    const status = !sourceReady(t) ? `waits for source ${t.source}` : hasPool(id) ? `pool ready (${pool(id).length} items)` : 'needs a pool';
    console.log(`${String(i + 1).padStart(2)} ${id === next ? '>' : ' '} ${id.padEnd(22)} ${t.kind.padEnd(7)} ${`${t.title.lead} ${t.title.highlight}`.padEnd(30)} ${topicScore(id).toFixed(2)}  ${status}`);
  });
  const done = [...new Set(h.episodes.map((e) => e.format))];
  // Every topic that can come back, in the order qp new tries them (after any in season).
  const ranked = byScore([...new Set([...f.queue, ...done])].filter((id) => f.topics[id] && !f.topics[id].retired && !f.topics[id].season));
  const seasonal = Object.entries(f.topics).filter(([, t]) => t.season && !t.retired).map(([id, t]) => `${id} (runs ${seasonStart(t)} to ${t.season!.to}, season from ${t.season!.from}${inSeason(t, date) ? ', now' : ''})`);
  const retired = Object.entries(f.topics).filter(([, t]) => t.retired).map(([id]) => id);
  console.log(`\n${f.queue.length} queued. ${date} plays ${modeDef(mode).name}, with ${next ?? 'nothing that can run'}.`);
  console.log(`By score (watch time in each video's first 7 days, 1 is typical; a new topic starts at its kind's score): ${ranked.map((id) => `${id} ${topicScore(id).toFixed(2)}`).join(', ')}`);
  console.log(`Seasonal: ${seasonal.join(', ')}. Retired: ${retired.join(', ')}`);
};

// Adds topics without editing data/topics.json by hand, which an unattended
// run isn't allowed to do.
const cmdQueue = (what: string | undefined, arg: string | undefined) => {
  if (!what) return cmdTopics();
  const f = topicsFile();
  if (what === 'drop') {
    const t = f.topics[arg ?? ''] ?? fail(`no topic called ${arg}`);
    f.queue = f.queue.filter((q) => q !== arg);
    // Without a pool it was dropped because one couldn't be filled. Retired,
    // it won't stop the next run too.
    if (!hasPool(arg!)) t.retired = `couldn't fill a pool of 60 items (${localDate()})`;
    writeJson(TOPICS_FILE, f);
    console.log(`${arg} is off the queue${t.retired ? ' and retired: ' + t.retired : ''}`);
    return;
  }
  if (what !== 'add' || !arg) fail('usage: qp queue add <topic id | file.json>, or qp queue drop <topic id>');
  if (f.topics[arg!]) {
    if (f.topics[arg!].retired) fail(`${arg} is retired: ${f.topics[arg!].retired}`);
    f.queue.push(arg!);
    writeJson(TOPICS_FILE, f);
    console.log(`${arg} is queued again`);
    return;
  }
  if (!fs.existsSync(arg!)) fail(`no topic or file called ${arg}`);
  const categories = Object.keys(readJson<{categories: object}>(path.join(DATA, 'playlists.json')).categories);
  const defs = readJson<Record<string, TopicDef>>(arg!);
  for (const [id, d] of Object.entries(defs)) {
    const bad: string[] = [];
    if (!/^[a-z0-9-]+$/.test(id)) bad.push('the id must be lowercase words and dashes');
    if (f.topics[id]) bad.push('it exists already');
    for (const k of ['kind', 'source', 'title', 'noun', 'prompt', 'from', 'category'] as const) if (!d[k]) bad.push(`no ${k}`);
    if (!bad.length && !sourceReady({...d, id, levels: []} as Topic)) bad.push(`source ${d.source} doesn't make ${d.kind} questions`);
    if (d.category && !categories.includes(d.category)) bad.push(`category must be one of ${categories.join(', ')}`);
    if (d.title && (!d.title.lead || !d.title.highlight || d.title.highlight.split(' ').length > 2)) bad.push('title needs a lead and a highlight of one or two words');
    if (d.noun && d.noun.split(' ').length > 3) bad.push('keep noun to three words');
    if (d.season && !(/^\d\d-\d\d$/.test(d.season.from) && /^\d\d-\d\d$/.test(d.season.to))) bad.push('season dates are MM-DD');
    if (bad.length) fail(`${id}: ${bad.join('; ')}`);
    f.topics[id] = d;
    if (!d.season) f.queue.push(id);
    console.log(`Added ${id}${d.season ? ', for its season' : ' to the end of the queue'}`);
  }
  writeJson(TOPICS_FILE, f);
};

const cmdPoolEdit = (id: string) => {
  const file = readJson<{items: PoolItem[]}>(poolFile(id));
  const known = new Set(file.items.map((i) => i.id));
  const drop = (flag('drop') ?? '').split(',').filter(Boolean).map(slugify);
  const tiers = (flag('tier') ?? '').split(',').filter(Boolean).map((x) => x.split('=')).map(([k, v]) => [slugify(k), Number(v)] as const);
  const bad = [...drop, ...tiers.map(([k]) => k)].filter((k) => !known.has(k));
  if (bad.length) fail(`not in the pool: ${bad.join(', ')}`);
  if (tiers.some(([, v]) => ![1, 2, 3, 4].includes(v))) fail('a tier is 1 to 4');
  file.items = file.items.filter((i) => !drop.includes(i.id)).map((i) => ({...i, tier: tiers.find(([k]) => k === i.id)?.[1] ?? i.tier}));
  writeJson(poolFile(id), file);
  console.log(`${id}: ${drop.length} dropped, ${tiers.length} moved, ${file.items.length} left`);
};

const cmdSongClips = async () => {
  const videos = songVideos();
  if (!has('make-private')) {
    tagSongs();
    videos.forEach((v) => console.log(`${v.episode.padEnd(34)} ${v.kind.padEnd(16)} ${v.url}`));
    console.log(`\n${videos.length} uploads play song clips (data/song-clips.json).`);
    return;
  }
  // Only a person runs this, right before applying for the Partner Program.
  const open = (await yt.privacyOf(videos.map((v) => v.id))).filter((v) => v.status.privacyStatus !== 'private' || v.status.publishAt);
  if (Number(flag('confirm')) !== open.length) {
    open.forEach((v) => console.log(`https://youtu.be/${v.id}  ${v.title}`));
    // Only public videos' hours count toward the Partner Program.
    const longs = new Set(videos.filter((v) => v.kind === 'long').map((v) => v.episode));
    const minutes = savedAll().stats.reduce((n, s) => n + (longs.has(s.id) ? (s.long?.totals?.minutes ?? 0) : 0), 0);
    console.log(`\nWARNING: this takes about ${Math.round(minutes / 60)} watch hours away. The Partner Program only counts hours on public videos, so applying after this means applying without them.`);
    console.log(`\nThis makes these ${open.length} videos private. Run it again with --make-private --confirm ${open.length} to do it.`);
    return;
  }
  for (const v of open) {
    await yt.makePrivate(v);
    console.log(`private: ${v.title}`);
  }
};

const cmdStyles = () => {
  const c = stylesConfig();
  const {results, news} = updateStyles(savedReach());
  results.forEach((r) => console.log(`${r.look.padEnd(9)} ${String(r.videos).padStart(2)} videos  ${String(r.impressions).padStart(6)} impressions  ${r.videos ? `${(r.ctr * 100).toFixed(1)}% clicks (${(r.low * 100).toFixed(1)} to ${(r.high * 100).toFixed(1)})  ${Math.round(r.best * 100)}% chance it's best` : 'no data yet'}`));
  console.log(`\nSince ${c.started}: ${news}`);
};

const cmdList = async (title: string) => {
  const {title: real, lines} = await listPage(title);
  const re = flag('grep') ? new RegExp(flag('grep')!, 'i') : null;
  const limit = Number(flag('limit') ?? 400);
  const shown = lines.filter((l) => !re || re.test(l));
  console.log(`${real}: ${lines.length} rows${re ? `, ${shown.length} match` : ''}. Each line: [linked pages] row text`);
  shown.slice(0, limit).forEach((l) => console.log(l));
  if (shown.length > limit) console.log(`... ${shown.length - limit} more (pass --limit to see them)`);
};

// Candidates file, one item per line: Answer | Wikipedia title | key | year | clue
// Trivia has two more: the question goes in clue, then three wrong answers
// with ; between them, then a tier from 1 (easy) to 4.
// Only the answer is required. # starts a comment. key is the source's id
// (simple-icons slug), or the artist for songs and lyrics. clue is the text
// a text question shows (the country for a capital, the quote for a film).
type Candidate = {id: string; answer: string; wiki?: string; key?: string; year?: number; artist?: string; clue?: string; wrong?: string[]; tier?: number};

const readCandidates = (file: string) => {
  const out: Candidate[] = [];
  const dropped: string[] = [];
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [answer, wiki, key, year, clue, wrong, tier] = line.split('|').map((x) => x.trim());
    if (!answer) continue;
    const id = slugify(answer);
    if (out.some((c) => c.id === id)) {
      dropped.push(`${answer}: listed twice`);
      continue;
    }
    out.push({id, answer, ...(wiki ? {wiki} : {}), ...(key ? {key} : {}), ...(/^\d{4}$/.test(year ?? '') ? {year: Number(year)} : {}), ...(clue ? {clue} : {}), ...(wrong ? {wrong: wrong.split(';').map((w) => w.trim()).filter(Boolean)} : {}), ...(/^[1-4]$/.test(tier ?? '') ? {tier: Number(tier)} : {})});
  }
  return {cands: out, dropped};
};

// What a source needs from an item's page before it can make a question.
// Sources that search another site (FILMGRAB, TVmaze) also fill in the key
// the episode build uses later.
const probe = async (t: Topic, c: Candidate, page: Page): Promise<string | null> => {
  if (t.source === 'filmgrab') {
    const fg = await filmgrabFrames(c.answer, c.year);
    if (fg) return null;
    const tr = await trailerFrames(page.title);
    return tr.length >= 3 ? null : 'not on FILMGRAB and no trailer frames';
  }
  if (t.source === 'deezer') {
    const dz = await deezerTrack(c.answer, c.key);
    if (!dz) return `no Deezer preview for "${c.answer}"${c.key ? ` by ${c.key}` : ''}`;
    c.artist = dz.artist;
    c.key = String(dz.id);
    return null;
  }
  if (t.source === 'lrclib') {
    if (!c.key) return 'no artist given (put it in the key column)';
    if (!(await lrclibLyrics(c.answer, c.key))) return `no lyrics on LRCLIB for "${c.answer}" by ${c.key}`;
    c.artist = c.key;
    return null;
  }
  if (t.source === 'list' && !c.clue) return 'no clue (the fifth column)';
  if (t.source === 'trivia') {
    if (!c.clue?.endsWith('?')) return 'no question (the fifth column)';
    if (c.clue.length > 90) return `the question is ${c.clue.length} characters, keep it under 90`;
    if (new Set((c.wrong ?? []).map(normalize)).size < 3) return 'needs three different wrong answers (the sixth column, ; between them)';
    if (c.wrong!.some((w) => normalize(w) === normalize(c.answer))) return 'a wrong answer is the right one';
    if (!c.tier) return 'no tier (the seventh column)';
    // Word by word: an intro says "Yuri Alekseyevich Gagarin".
    if (!c.answer.split(/\s+/).every((w) => normalize(page.extract).includes(normalize(w)))) return `the intro of ${page.title} doesn't have the answer in it`;
    if (normalize(c.clue).includes(normalize(c.answer))) return 'the question has the answer in it';
  }
  if (t.source === 'tvmaze') {
    const tv = await tvmazeFrames(c.answer, c.key);
    if (!tv) return 'no episode stills on TVmaze';
    c.key = String(tv.id);
    return null;
  }
  if (t.source === 'wiki-image') {
    if (!page.image) return 'no lead image on Wikipedia';
    if (Math.min(page.image.width, page.image.height) < 300) return `lead image is only ${page.image.width}x${page.image.height}`;
  }
  if (t.source === 'simple-icons' && !iconExists(c.key ?? c.id)) return `simple-icons has no "${c.key ?? c.id}"`;
  return null;
};

const cmdPool = async (topicId: string, file: string) => {
  const t = topic(topicId);
  if (!file || !fs.existsSync(file)) fail('usage: qp pool <topic> <candidates file>; one item per line: Answer | Wikipedia title | source key | year');
  if (hasPool(t.id) && !has('force')) fail(`${poolFile(t.id)} exists. Pass --force to rebuild it (that drops any tier edits).`);
  const {cands, dropped} = readCandidates(file);
  console.log(`${cands.length} candidates for ${t.id}. Finding their Wikipedia pages...`);

  const unnamed = cands.filter((c) => !c.wiki);
  if (unnamed.length) {
    const found = await lookupAll(t.id, unnamed.map((c) => lookupItem(t, c)));
    unnamed.forEach((c, k) => found[k] && (c.wiki = found[k]!.title));
  }
  const byTitle = await pages([...new Set(cands.filter((c) => c.wiki).map((c) => c.wiki!))]);
  const kept: {c: Candidate; page: Page}[] = [];
  const seen = new Set<string>();
  for (const c of cands) {
    const page = c.wiki ? byTitle.get(c.wiki) : undefined;
    if (!page) {
      dropped.push(`${c.answer}: no Wikipedia page${c.wiki ? ` called "${c.wiki}"` : ' found'}`);
      continue;
    }
    if (seen.has(page.title)) {
      dropped.push(`${c.answer}: same page as another item (${page.title})`);
      continue;
    }
    // A topic's accept pattern must match the start of the intro, so a list
    // page's producers and networks don't slip into a TV show topic.
    const lead = page.extract.slice(0, 250);
    if ((t.wiki?.accept && !new RegExp(t.wiki.accept, 'i').test(lead)) || (t.wiki?.reject && new RegExp(t.wiki.reject, 'i').test(lead))) {
      dropped.push(`${c.answer}: its Wikipedia intro doesn't look like one of this topic's items (${page.title})`);
      continue;
    }
    const why = await probe(t, c, page);
    if (why) {
      dropped.push(`${c.answer}: ${why}`);
      continue;
    }
    seen.add(page.title);
    setCached(t.id, c.id, {title: page.title, url: page.url, extract: page.extract});
    kept.push({c, page});
  }

  // Trivia comes with its tiers: how often a page is read says nothing about a question.
  const asked = t.source === 'trivia';
  console.log(`${kept.length} have a page.${asked ? '' : ' Reading 60 days of pageviews...'}`);
  const pv = asked ? new Map<string, number>() : await pageviews(kept.map((k) => k.page.title));
  const views = new Map(kept.map((k) => [k.c.id, pv.get(k.page.title) ?? 0]));

  const total = t.levels.reduce((n, l) => n + l.count, 0);
  const max = Number(flag('max') ?? total * 4);
  const ranked = [...kept].sort((a, b) => views.get(b.c.id)! - views.get(a.c.id)!);
  if (ranked.length > max) {
    dropped.push(`${ranked.length - max} more below the top ${max} by pageviews (the most viewed of them: ${ranked.slice(max, max + 8).map((k) => k.c.answer).join(', ')})`);
    ranked.length = max;
  }
  const credits = t.source === 'wiki-image' ? await fileCredits(ranked.map((k) => k.page.image!.file)) : new Map<string, string | null>();
  // Tiers in proportion to the level counts, most viewed easiest.
  const n = ranked.length;
  const sizes = t.levels.map((l) => Math.round((n * l.count) / total));
  sizes[sizes.length - 1] = n - sizes.slice(0, -1).reduce((a, b) => a + b, 0);
  const items: PoolItem[] = [];
  let at = 0;
  t.levels.forEach((l, li) => {
    for (const {c, page} of ranked.slice(at, at + sizes[li])) {
      const credit = page.image ? credits.get(page.image.file) : null;
      items.push({
        id: c.id,
        answer: c.answer,
        tier: c.tier ?? LEVEL_TIER[l.key],
        wiki: page.title,
        ...(asked ? {} : {views: views.get(c.id)}),
        ...(c.key ? {key: c.key} : {}),
        ...(c.year ? {year: c.year} : {}),
        ...(c.artist ? {artist: c.artist} : {}),
        ...(c.clue ? {clue: [c.clue]} : {}),
        ...(c.wrong ? {wrong: c.wrong} : {}),
        ...(t.source === 'wiki-image' && page.image ? {image: page.image.src, aspect: Math.round((page.image.width / page.image.height) * 1000) / 1000} : {}),
        ...(credit ? {credit} : {}),
      });
    }
    at += sizes[li];
  });
  const enough = n >= 60;
  if (enough) {
    writeJson(poolFile(t.id), {
      source: t.source,
      from: t.from ?? [],
      built: localDate(),
      note: 'Built by qp pool. Tiers are cut by Wikipedia pageviews over 60 days, most viewed easiest. Fix a tier that is clearly off with qp pool-edit.',
      items,
    });
  }

  const fmtViews = (v = 0) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : `${Math.round(v / 1e3)}k`);
  t.levels.forEach((l) => {
    const tier = items.filter((i) => i.tier === LEVEL_TIER[l.key]);
    const want = l.count + Math.ceil(l.count * 0.5);
    console.log(`\n${l.key} (tier ${LEVEL_TIER[l.key]}): ${tier.length} items${tier.length < want ? `, fewer than the ${want} an episode wants` : ''}`);
    console.log(tier.map((i) => (i.views === undefined ? i.answer : `${i.answer} ${fmtViews(i.views)}`)).join(', '));
  });
  if (dropped.length) console.log(`\nDropped:\n${dropped.map((d) => `  ${d}`).join('\n')}`);
  console.log(enough ? `\nWrote ${poolFile(t.id)}` : `\nNOT WRITTEN: only ${n} items, and a topic needs at least 60. Add candidates from other list pages and run it again, or drop the topic with qp queue drop ${t.id}.`);
};

// Which days have an episode, from today to the end of the buffer and any
// later ones already scheduled. Also finishes episodes that have gone public
// since the last run (the comment YouTube wouldn't take on a private video).
const cmdSchedule = async () => {
  const today = localDate();
  const {buffer: configured, publishAt, minimum: floor = 3} = scheduleConfig();
  const buffer = Number(flag('buffer') ?? configured);
  const minimum = Math.min(floor, buffer);
  // The buffer is worth showing even when YouTube can't be reached.
  try {
    for (const e of entries().filter((x) => x.state === 'scheduled' || (x.state === 'live' && x.date >= addDays(today, -7)))) await finishUploaded(e.ep);
    await yt.token();
    const age = yt.loginAge();
    if (age.days >= 5) console.log(`LOGIN is ${Math.floor(age.days)} days old. If the Cloud app is still in Testing, it stops working on ${fmtLocal(age.expires)}.\n`);
  } catch (e) {
    console.log(`YOUTUBE ${(e as Error).message}${yt.hint(e) ? `\n${yt.hint(e)}` : ''}\n`);
  }
  const list = entries();
  const dated = list.filter((e) => e.state !== 'held');
  const last = [addDays(today, buffer), ...dated.map((e) => e.date)].sort().pop()!;
  console.log(`Buffer: today and the next ${buffer} days (never fewer than ${minimum} on YouTube), each going public at ${publishAt}.\n`);
  for (let d = today; d <= last; d = addDays(d, 1)) {
    const day = new Date(`${d}T12:00`).toLocaleDateString('en-GB', {weekday: 'short'});
    const here = dated.filter((e) => e.date === d);
    if (!here.length) console.log(`${d} ${day}  -`);
    for (const e of here) {
      const pub = e.state === 'live' || e.state === 'scheduled' ? loadPublished(e.ep.id) : {};
      const what =
        e.state === 'live'
          ? `live since ${fmtLocal(e.at!)}  ${pub.long?.url ?? ''}`
          : e.state === 'scheduled'
            ? `scheduled for ${fmtLocal(e.at!)}  ${pub.long?.url ?? ''}${pub.shorts ? `, ${Object.keys(pub.shorts).length} Shorts` : ''}`
            : e.state === 'packaged'
              ? 'packaged, not uploaded yet'
              : e.state === 'failed'
                ? `failed at ${e.ep.status} (FAILED.md)`
                : `unfinished (${e.ep.status})`;
      console.log(`${d} ${day}  ${e.ep.id}  ${what}`);
    }
  }
  // Held episodes take no day: the buffer fills around them.
  for (const e of list.filter((x) => x.state === 'held'))
    console.log(`\nHELD ${e.ep.id}: private with no date, waiting for someone to watch it (${loadPublished(e.ep.id).long?.url ?? ''}). Its day gets another episode. qp release ${e.ep.id} puts it on the first free day.`);
  const up = onYouTubeThrough(list, today);
  const ahead = up ? daysBetween(today, up) : -1;
  console.log(`\nON YOUTUBE ${up ? `through ${up}, ${ahead} day${ahead === 1 ? '' : 's'} ahead` : `nothing scheduled for today`}`);
  if (ahead < minimum) console.log(`LOW only ${Math.max(0, ahead)} days ahead are scheduled on YouTube; keep at least ${minimum}. Upload what's packaged, then make the missing days.`);
  const missing = gaps(list, buffer, today);
  console.log(missing.length ? `NEED ${missing.length}: ${missing.join(', ')}` : `FULL through ${addDays(today, buffer)}`);
};

// These run for minutes, and the Mac falling asleep kills the browser that
// draws the frames and cuts off uploads. It stays awake until this command is
// done, no longer.
const LONG_JOBS = ['voice-key', 'music', 'new', 'pool', 'fetch', 'voice', 'render', 'master', 'qa', 'upload', 'report'];
const stayAwake = () => {
  if (process.platform !== 'darwin') return;
  const c = spawn('caffeinate', ['-is', '-w', String(process.pid)], {stdio: 'ignore', detached: true});
  c.on('error', () => undefined);
  c.unref();
};

// Typed or pasted without showing on screen.
const askSecret = (question: string) =>
  new Promise<string>((resolve) => {
    const input = process.stdin;
    process.stdout.write(question);
    let text = '';
    if (input.isTTY) input.setRawMode(true);
    input.setEncoding('utf8');
    const finish = () => {
      if (input.isTTY) input.setRawMode(false);
      input.off('data', read);
      input.pause();
      process.stdout.write('\n');
      resolve(text.trim());
    };
    const read = (d: string) => {
      for (const ch of d) {
        if (ch === '\u0003') process.exit(130);
        if (ch === '\r' || ch === '\n') return finish();
        if (ch === '\u007f') text = text.slice(0, -1);
        else text += ch;
      }
    };
    input.on('data', read);
    input.on('end', finish);
    input.resume();
  });

const cmdVoiceKey = async () => {
  const key = await askSecret('Paste the ElevenLabs API key and press Enter (it stays hidden): ');
  if (!key) fail('no key given');
  const p = await plan(key);
  if (p.tier === 'free') fail("that account is on the free plan, which doesn't allow commercial use or library voices through the API. Subscribe to Starter at https://elevenlabs.io/pricing, then run this again with the same key. Nothing was saved.");
  saveKey(key);
  console.log(`Saved. Plan: ${p.tier}, ${p.left} of ${p.limit} credits left${p.resets ? ` until ${p.resets.toLocaleDateString('en-CA')}` : ''}.`);
  console.log('Recording the same passage in four voices...');
  const {list, plan: now} = await audition(key);
  cmdVoicePick(undefined, list);
  const n = episodesAMonth(now);
  console.log(n >= 31 ? `\nThe plan covers an episode every day (about ${n} a month).` : `\nTHE PLAN IS TOO SMALL for an episode every day: it covers about ${n} a month, and the rest would have the free voice. Tell Claude before relying on it.`);
};

const cmdVoicePick = (n: string | undefined, list = auditions()) => {
  if (!list.length) fail('no auditions yet; run qp voice-key first');
  if (n) {
    const a = list.find((x) => x.n === Number(n)) ?? fail(`there are ${list.length} auditions`);
    pickVoice(a);
    console.log(`The host is now ${a.name}. New episodes use it.`);
    return;
  }
  const now = readJson<{paid: {voice: string}}>(path.join(DATA, 'voice.json')).paid.voice;
  list.forEach((a) => console.log(`${a.id === now ? '>' : ' '} ${a.n}  ${a.name} (${a.about})\n     ${a.file}`));
  console.log('\nListen to them, and choose with: npx tsx scripts/qp.ts voice-pick <number>');
};

const main = async () => {
  if (cmd && LONG_JOBS.includes(cmd)) stayAwake();
  switch (cmd) {
    case 'new':
      return cmdNew();
    case 'schedule':
      return cmdSchedule();
    case 'topics':
      return cmdTopics();
    case 'queue':
      return cmdQueue(id, rest[0]);
    case 'pool-edit':
      return cmdPoolEdit(id);
    case 'styles':
      return cmdStyles();
    case 'voice-key':
      return cmdVoiceKey();
    case 'voice-pick':
      return cmdVoicePick(id);
    case 'music': {
      if (id === 'make') await makeSoundtrack(narrationAhead, rest[0]);
      for (const t of soundtrack().tracks) console.log(t.made ? `${t.name.padEnd(10)} ${t.made.seconds} s loop (${t.made.bars} bars), recorded at ${t.made.bpm} bpm, join ${t.made.join}, levels ${t.made.levels.join(' ')}, ${t.made.key}${t.made.moved ? ` moved ${t.made.moved} semitones to ${t.made.now}` : ''}\n           ${bedFile(t.name)}` : `${t.name.padEnd(10)} not made yet`);
      return;
    }
    case 'song-clips':
      return cmdSongClips();
    case 'report': {
      if (has('if-due') && !reportDue()) return console.log('The last report is less than a week old.');
      // --dry-run: what it would say and change, without writing anything.
      const r = await report(undefined, {dryRun: has('dry-run') || has('saved'), saved: has('saved')}).catch((e) => {
        // With --if-due it's a side task: an expired login mustn't stop the run.
        if (!has('if-due') || !(e instanceof yt.YtError)) throw e;
        console.log(`No report this time: ${e.message}`);
      });
      if (!r) return;
      console.log(`${r.text}\n${has('dry-run') || has('saved') ? 'Dry run: nothing was written.' : r.file}`);
      return;
    }
    case 'list':
      return cmdList([id, ...rest].filter(Boolean).join(' '));
    case 'pool':
      return cmdPool(id, rest[0]);
    case 'auth': {
      if (has('check')) {
        const c = await yt.myChannel();
        console.log(`Connected to ${c.title} (https://www.youtube.com/channel/${c.id})`);
        return;
      }
      const c = await yt.signIn();
      console.log(`Connected to ${c.title} (https://www.youtube.com/channel/${c.id}). Login saved in ${yt.CONFIG}/token.json`);
      console.log(`If the Cloud app is still in Testing, this login stops working on ${yt.loginAge().expires.toLocaleString()}. Run auth again before then.`);
      return;
    }
    case 'stats':
      return stats(id);
    case 'status': {
      if (id) {
        const ep = loadEpisode(id);
        const c = check(ep);
        console.log(`${ep.id}: ${ep.status}, ${ep.questions.length} questions, ${c.facts} facts, long ${c.long}, Shorts ${c.shorts}`);
        c.problems.forEach((p) => console.log(`  - ${p}`));
        return;
      }
      const dirs = fs.existsSync(EPISODES) ? fs.readdirSync(EPISODES).filter((d) => fs.existsSync(path.join(EPISODES, d, 'episode.json'))) : [];
      dirs.sort().forEach((d) => console.log(`${d}  ${loadEpisode(d).status}`));
      return;
    }
  }
  if (!id) fail(`usage: qp ${cmd ?? '<command>'} <episode id>`);
  const ep = loadEpisode(id);
  switch (cmd) {
    case 'fetch':
      return cmdFetch(ep);
    case 'swap':
      return cmdSwap(ep, Number(rest[0]));
    case 'shots':
      return cmdShots(ep, Number(rest[0]), rest[1]);
    case 'sources': {
      await writeSources(ep);
      const rows = readJson<SourceRow[]>(sourcesFile(ep.id));
      rows.forEach((r) => console.log(`${r.n} ${r.answer} => ${r.title ?? 'NONE'}`));
      return;
    }
    case 'source': {
      // Point question n at a specific Wikipedia page (fixes the cache too).
      const n = Number(rest[0]);
      const title = rest.slice(1).join(' ');
      const q = ep.questions[n - 1] ?? fail(`no question ${n}`);
      const src = title ? await fetchTitle(title) : null;
      if (title && !src) fail(`no usable Wikipedia page called "${title}"`);
      setCached(ep.format, q.id, src);
      const rows = readJson<SourceRow[]>(sourcesFile(ep.id));
      rows[n - 1] = {n, id: q.id, answer: q.answer, ...(src ?? {})};
      writeJson(sourcesFile(ep.id), rows);
      console.log(src ? `Q${n} ${q.answer}: ${src.title} ${src.url}` : `Q${n} ${q.answer}: source cleared`);
      return;
    }
    case 'frames': {
      const files = await renderFrames(ep, (rest[0] ?? 'long') as 'long' | 'thumbs' | ShortKind, (rest[1] ?? '0').split(',').map(Number));
      files.forEach((f) => console.log(f));
      return;
    }
    case 'flip': {
      const i = Number(rest[0]) - 1;
      const q = ep.questions[i] ?? fail(`no question ${rest[0]}`);
      redress(ep, i, `:${ep.log.length}`);
      note(ep, `flip Q${i + 1}`);
      saveEpisode(ep);
      console.log(`Q${i + 1} ${q.answer}: ${q.options?.join(', ') ?? (q.claim ? `claims ${q.claim}` : 'only its Shorts changed')}`);
      return;
    }
    case 'voice': {
      await speak(ep, {silent: has('silent'), free: has('free')});
      const c = check(ep);
      note(ep, `voice: long ${c.long}`);
      saveEpisode(ep);
      console.log(`long ${c.long} (aiming for ${targetOf(ep) / 60}:00), Shorts ${c.shorts}`);
      return;
    }
    case 'sheet': {
      const files = await renderSheet(ep);
      files.forEach((f) => console.log(f));
      return;
    }
    case 'check': {
      const c = check(ep);
      console.log(`long ${c.long}, Shorts ${c.shorts}, ${c.facts} facts`);
      c.warn.forEach((w) => console.log(`warning: ${w}`));
      if (c.problems.length) {
        c.problems.forEach((p) => console.log(`- ${p}`));
        process.exit(1);
      }
      ep.status = 'checked';
      saveEpisode(ep);
      console.log('OK');
      return;
    }
    case 'render': {
      const c = check(ep);
      if (c.problems.length) fail(`run qp check first:\n${c.problems.join('\n')}`);
      const only = flag('only') as Only | undefined;
      await renderEpisode(ep, only);
      // New thumbnails don't touch the videos, so a packaged or uploaded
      // episode keeps its place (run qp package again to pick them up).
      const keep = only === 'thumbs' && (ep.status === 'packaged' || ep.status === 'uploaded');
      if (!keep) ep.status = 'rendered';
      note(ep, 'rendered');
      saveEpisode(ep);
      return;
    }
    case 'master': {
      masterKept(ep);
      note(ep, 'mastered from the kept render');
      saveEpisode(ep);
      console.log('Next: qp render <id> --only thumbs if out/thumb.png is missing, then qp qa.');
      return;
    }
    case 'qa': {
      const r = qa(ep);
      r.report.forEach((l) => console.log(l));
      if (r.problems.length) {
        r.problems.forEach((p) => console.log(`- ${p}`));
        process.exit(1);
      }
      ep.status = 'qa-passed';
      saveEpisode(ep);
      console.log('OK');
      return;
    }
    case 'package': {
      if (!['qa-passed', 'packaged', 'uploaded'].includes(ep.status ?? '')) fail(`status is ${ep.status}; run qp qa first`);
      const file = pkg(ep);
      if (ep.status !== 'uploaded') ep.status = 'packaged';
      note(ep, 'packaged');
      saveEpisode(ep);
      console.log(file);
      return;
    }
    case 'replace': {
      const one = flag('only') as ShortKind | undefined;
      if (one && !ep.shorts?.some((s) => s.kind === one)) fail(`it has no ${one} Short`);
      // --by: that episode takes this one's day for good. It never aired, so it
      // doesn't count as a time its topic ran.
      const by = flag('by');
      if (by && loadEpisode(by).date !== ep.date) fail(`${by} isn't for ${ep.date}`);
      if (by && !loadPublished(by).long?.publishAt) fail(`${by} isn't scheduled yet, so ${ep.id} keeps its dates`);
      await retireUploads(ep, one);
      if (by) {
        ep.supersededBy = by;
        const h = loadHistory();
        h.episodes = h.episodes.filter((e) => e.id !== ep.id);
        // Nobody saw its answers either, unless the new one asks them too.
        const asked = new Set(loadEpisode(by).questions.map((q) => `${ep.format}:${q.id}`));
        for (const q of ep.questions) if (h.used[`${ep.format}:${q.id}`] === ep.date && !asked.has(`${ep.format}:${q.id}`)) delete h.used[`${ep.format}:${q.id}`];
        saveHistory(h);
        note(ep, `replaced by ${by}, uploads off the schedule`);
        saveEpisode(ep);
        return;
      }
      if (ep.status === 'uploaded') ep.status = 'qa-passed';
      note(ep, 'old uploads taken off the schedule');
      saveEpisode(ep);
      return;
    }
    case 'rethumb': {
      await refreshThumbs(ep, flag('only'));
      note(ep, 'new thumbnails on YouTube');
      saveEpisode(ep);
      return;
    }
    case 'release': {
      if (!ep.held) fail(`${ep.id} isn't held`);
      // A held episode has no day of its own, since other episodes fill the
      // buffer around it. It goes on the day asked for, or the first one with
      // no episode (its own, if that's still ahead and free).
      const others = entries().filter((e) => e.ep.id !== ep.id);
      const tomorrow = addDays(localDate(), 1);
      const date = flag('date') ?? firstFree(others, ep.date > tomorrow ? ep.date : tomorrow);
      const clash = others.find((e) => e.date === date && e.state !== 'failed' && e.state !== 'held');
      if (clash) fail(`${date} already has ${clash.ep.id}. Leave out --date for the first free day.`);
      const soon = [slotFor(date), ...shortSlots(date, ep.shorts?.length ?? 0)];
      if (soon.some((t) => t.getTime() < Date.now() + 30 * 60_000)) fail(`its times on ${date} are past or under 30 minutes away. Pick a later --date.`);
      await release(ep, {long: soon[0].toISOString(), shorts: soon.slice(1).map((t) => t.toISOString())});
      if (date !== ep.date) {
        // Its topic and answers ran on the new day, as far as the next picks go.
        const h = loadHistory();
        const rec = h.episodes.find((x) => x.id === ep.id);
        if (rec) rec.date = date;
        for (const q of ep.questions) if (h.used[`${ep.format}:${q.id}`] === ep.date) h.used[`${ep.format}:${q.id}`] = date;
        saveHistory(h);
        note(ep, `moved from ${ep.date} to ${date}`);
        ep.date = date;
      }
      delete ep.held;
      note(ep, 'released');
      saveEpisode(ep);
      console.log(`${ep.id} goes public on ${date}.`);
      return;
    }
    case 'upload': {
      if (has('hold')) ep.held = true;
      if (ep.status !== 'packaged' && ep.status !== 'uploaded') fail(`status is ${ep.status}; run qp package first`);
      // Each video is scheduled for its time on the episode's day. A time
      // that's past or under 30 minutes away can't be, so that one goes public now.
      const timed = (at: Date) => (!has('now') && !has('private') && !ep.held && at.getTime() > Date.now() + 30 * 60_000 ? at.toISOString() : undefined);
      const slot = slotFor(ep.date);
      if (!has('now') && !has('private') && !ep.held && !timed(slot) && !loadPublished(ep.id).long?.id)
        console.log(`Its slot (${fmtLocal(slot)}) is ${slot.getTime() < Date.now() ? 'past' : 'less than 30 minutes away'}, so it goes public now.`);
      const publishAt = {long: timed(slot), shorts: shortSlots(ep.date, ep.shorts?.length ?? 0).map(timed)};
      const r = await upload(ep, {privacy: has('private') || ep.held ? 'private' : 'public', publishAt, dryRun: has('dry-run'), force: has('force')});
      if (!r) return;
      tagSongs();
      const line = (name: string, v?: {url?: string; publishAt?: string}) => v && console.log(`${name.padEnd(16)} ${v.url}  ${v.publishAt ? `goes public ${fmtLocal(v.publishAt)}` : ep.held || has('private') ? 'private, no date' : 'public now'}`);
      console.log('');
      line('long', r.pub.long);
      Object.entries(r.pub.shorts ?? {}).forEach(([k, v]) => line(k, v));
      return;
    }
    default:
      fail(`unknown command ${cmd}`);
  }
};

main().catch((e) => {
  const h = yt.hint(e);
  if (e instanceof ElevenError) fail(e.message);
  if (e instanceof yt.YtError || h) fail(`${e.message}${h ? `\n${h}` : ''}`);
  fail(e?.stack ?? String(e));
});
