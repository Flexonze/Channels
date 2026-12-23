// What gets uploaded (out/upload.json, written by `qp package`), the notes
// for a person (out/upload.md), and the upload itself (`qp upload`).
import fs from 'node:fs';
import path from 'node:path';
import {chapters, FPS, longTimeline, shortTimeline} from '../../src/episode/timeline';
import type {Question, ShortKind} from '../../src/episode/types';
import {episodeDir, EpisodeFile, loadHistory, note, saveEpisode, saveHistory, topic} from './data';
import {longHasSongs, shortHasSongs} from './modes';
import {playlistsFor, playlistUrl} from './playlists';
import {DATA, fmtLocal, readJson, writeJson} from './util';
import * as yt from './youtube';

const CREDITS: Record<string, string> = {
  logos: 'Logos are trademarks of their owners and appear here for quiz purposes only. Quickplay is not affiliated with or endorsed by any of them. Logo artwork: Simple Icons (CC0).',
  flags: 'Flag artwork: flag-icons (MIT).',
  movies: 'Emoji: Microsoft Fluent Emoji (MIT). Movie titles belong to their owners.',
  games: "Screenshots come from each game's Steam store page and are shown for quiz purposes. Games and screenshots belong to their publishers.",
};

// Topics made after the four above get their rights line from their source,
// unless the topic sets its own credit.
const SOURCE_CREDITS: Record<string, string> = {
  'simple-icons': CREDITS.logos,
  'flag-icons': CREDITS.flags,
  fluent: 'Emoji: Microsoft Fluent Emoji (MIT). Titles belong to their owners.',
  steam: CREDITS.games,
  'wiki-image': 'Images come from Wikipedia and Wikimedia Commons and belong to their authors and rights holders. They are shown for quiz purposes.',
  filmgrab: 'Stills via FILMGRAB and official trailers. Films and stills belong to their studios and are shown for quiz purposes.',
  tvmaze: 'Episode stills via TVmaze. Shows and stills belong to their networks and studios and are shown for quiz purposes.',
  deezer: 'Song previews via Deezer. Songs belong to their artists and labels and are played for quiz purposes.',
  lrclib: 'Lyrics via LRCLIB. Lyrics belong to their writers and are quoted for quiz purposes.',
};

const rightsLine = (ep: EpisodeFile) => {
  if (CREDITS[ep.format]) return CREDITS[ep.format];
  const t = topic(ep.format);
  return t.credit ?? SOURCE_CREDITS[t.source] ?? '';
};

// Free-licensed images need their author and license named. Grouped by
// credit so 50 photos by a handful of photographers stay short. Question
// numbers, not answers, so the description doesn't spoil the quiz.
const imageCredits = (qs: {q: Question; n: number}[]) => {
  const by = new Map<string, number[]>();
  for (const {q, n} of qs) if (q.credit) by.set(q.credit, [...(by.get(q.credit) ?? []), n]);
  if (!by.size) return [];
  return ['Image credits, by question:', ...[...by].map(([c, ns]) => `${ns.map((n) => `Q${n}`).join(', ')}: ${c}`)];
};

const CATEGORY = {id: '24', name: 'Entertainment'};

// songs: it plays song clips, so it has to go private before a Partner
// Program application (see songs.ts).
// ai: its music is AI generated, which YouTube asks to be told
// (support.google.com/youtube/answer/14328491).
export type VideoPlan = {file: string; duration: string; title: string; description: string; tags: string[]; thumbnail?: string; songs?: boolean; ai?: boolean};
export type ShortPlan = VideoPlan & {kind: ShortKind};
export type UploadPlan = {
  id: string;
  category: {id: string; name: string};
  long: VideoPlan & {titleOptions: string[]; thumbnail: string; comment?: string};
  shorts?: ShortPlan[];
  short?: VideoPlan; // episodes before modes
};

// publishAt: when a scheduled upload goes public (it stays private until then).
type Done = {id: string; url: string; uploadedAt: string; privacy: string; publishAt?: string; adopted?: boolean};
export type PublishedVideo = Partial<Done> & {session?: string; thumbnail?: string; comment?: string; playlists?: string[]; processed?: boolean; songs?: boolean};
export type Published = {
  long?: PublishedVideo;
  short?: PublishedVideo; // episodes before modes
  shorts?: Partial<Record<ShortKind, PublishedVideo>>;
  processed?: boolean; // episodes before modes
  replaced?: string[]; // earlier private uploads of this episode, kept on the channel but never published
};

const out = (id: string, f: string) => path.join(episodeDir(id), 'out', f);
const publishedFile = (id: string) => out(id, 'published.json');
export const loadPublished = (id: string): Published => (fs.existsSync(publishedFile(id)) ? readJson<Published>(publishedFile(id)) : {});

// When an uploaded episode went, or goes, public.
export const liveAt = (pub: Published) => pub.long?.publishAt ?? pub.long?.uploadedAt ?? pub.short?.publishAt ?? pub.short?.uploadedAt;
// Still private, waiting for its time. A video that is public is never changed.
const waiting = (v?: PublishedVideo) => !!v?.publishAt && Date.parse(v.publishAt) > Date.now();

const fmt = (frames: number) => `${Math.floor(frames / FPS / 60)}:${String(Math.round((frames / FPS) % 60)).padStart(2, '0')}`;

// ---------- plan ----------

export const buildPlan = (ep: EpisodeFile): UploadPlan => {
  const c = ep.copy!;
  const lib = readJson<{tracks: {file: string; credit: string}[]}>(path.join(DATA, 'music.json')).tracks;
  const credit = (src?: string) => lib.find((t) => `audio/music/${t.file}` === src)?.credit;
  const long = longTimeline(ep).duration;
  const used: string[] = [];
  let at = 0;
  for (const t of ep.music ?? []) {
    if (at >= long) break;
    used.push(t.src);
    at += t.frames - 30;
  }
  const withRivals = (q: Question) => (q.rival?.credit ? [q, {...q, credit: q.rival.credit}] : [q]);
  const music = used.map(credit).filter(Boolean);
  const longCredits = imageCredits(ep.questions.flatMap((q, i) => withRivals(q).map((x) => ({q: x, n: i + 1}))));
  const handle = ep.handle ?? '';
  const ai = ep.scoreBy === 'eleven-music';
  const scored = ai ? 'Music: made with Eleven Music (AI generated)' : 'Music: original score by Quickplay';
  const description = [c.description.trim(), '', `A new quiz every day on ${handle}`, '', 'Chapters', ...chapters(ep), '', 'Credits', ...(ep.score?.length ? [scored] : music.map((m) => `Music: ${m}`)), rightsLine(ep), ...longCredits].join('\n');
  return {
    id: ep.id,
    category: CATEGORY,
    long: {
      file: 'out/long.mp4',
      duration: fmt(long),
      title: c.title ?? '',
      titleOptions: c.titles,
      description,
      tags: c.tags,
      thumbnail: 'out/thumb.png',
      ...(longHasSongs(ep) ? {songs: true} : {}),
      ...(ai ? {ai} : {}),
      ...(c.pinnedComment ? {comment: c.pinnedComment} : {}),
    },
    shorts: (ep.shorts ?? []).map((s, i) => {
      const own = c.shorts?.[s.kind];
      const asked = s.items.map((x) => ep.questions[x.q]);
      // The handle stays clickable in a Short's description, which links
      // don't, so it's the way to the full quiz.
      const text = [own?.description.trim() ?? '', '', `Full quiz: "${c.title}" on ${handle}`, '', ep.score?.length ? scored : `Music: ${credit(ep.music?.[i % ep.music.length]?.src) ?? ''}`, rightsLine(ep), ...imageCredits(asked.flatMap((q, n) => withRivals(q).map((x) => ({q: x, n: n + 1}))))].join('\n');
      return {
        kind: s.kind,
        file: `out/short-${s.kind}.mp4`,
        duration: fmt(shortTimeline(ep, s).duration),
        title: own?.title ?? '',
        description: text,
        tags: c.tags,
        thumbnail: `out/thumb-${s.kind}.png`,
        ...(shortHasSongs(ep, s) ? {songs: true} : {}),
        ...(ai ? {ai} : {}),
      };
    }),
  };
};

// The videos of an episode in upload order, whichever way it was planned.
type Job = {key: string; label: string; plan: VideoPlan; get: () => PublishedVideo | undefined; set: (v: PublishedVideo) => void};
const jobs = (plan: UploadPlan, pub: Published): Job[] => [
  {key: 'long', label: 'long', plan: plan.long, get: () => pub.long, set: (v) => (pub.long = v)},
  ...(plan.short ? [{key: 'short', label: 'short', plan: plan.short, get: () => pub.short, set: (v: PublishedVideo) => (pub.short = v)}] : []),
  ...(plan.shorts ?? []).map((s) => ({key: s.kind, label: `short ${s.kind}`, plan: s, get: () => pub.shorts?.[s.kind], set: (v: PublishedVideo) => ((pub.shorts ??= {})[s.kind] = v)})),
];

// YouTube's own limits, so a bad title fails at package time, not mid-upload.
export const planProblems = (p: UploadPlan) => {
  const problems: string[] = [];
  for (const {label: name, plan: v} of jobs(p, {})) {
    if (!v.title.trim()) problems.push(`${name}: no title${name === 'long' ? ' (set copy.title to one of copy.titles)' : ''}`);
    if (v.title.length > 100) problems.push(`${name}: title is ${v.title.length} characters, YouTube allows 100`);
    // Room for the playlist line the upload adds.
    const max = name === 'long' ? 4850 : 5000;
    if (Buffer.byteLength(v.description) > max) problems.push(`${name}: description is ${Buffer.byteLength(v.description)} bytes, keep it under ${max}`);
    if (/[<>]/.test(v.title + v.description)) problems.push(`${name}: YouTube rejects < and > in titles and descriptions`);
    const tagChars = v.tags.reduce((n, t) => n + t.length + (t.includes(' ') ? 2 : 0), 0) + Math.max(0, v.tags.length - 1);
    if (tagChars > 500) problems.push(`${name}: tags add up to ${tagChars} characters, YouTube allows 500`);
  }
  return problems;
};

// ---------- notes ----------

const block = (s: string) => '```\n' + s + '\n```';

export const notes = (p: UploadPlan, pub: Published = {}) => {
  const list = jobs(p, pub);
  const state = (v?: PublishedVideo) => (!v?.id ? 'not uploaded yet' : `${v.url} (${waiting(v) ? `goes public ${fmtLocal(v.publishAt!)}` : v.publishAt ? `public since ${fmtLocal(v.publishAt)}` : (v.privacy ?? 'public')})`);
  return `# ${p.id}

${list.map((j) => `- ${j.label}, ${j.plan.duration}: ${state(j.get())}${j.plan.songs ? ' [song clips]' : ''}`).join('\n')}

The upload sets everything, so there is nothing to do by hand.

${list
  .map(
    (j) => `## ${j.label[0].toUpperCase()}${j.label.slice(1)}

${block(j.plan.title)}

${block(j.plan.description)}`,
  )
  .join('\n\n')}

Tags: ${p.long.tags.join(', ')}
${p.long.comment ? `\nComment, posted once the video is public:\n\n${block(p.long.comment)}\n` : ''}`;
};

export const writePackage = (ep: EpisodeFile) => {
  const plan = buildPlan(ep);
  const problems = planProblems(plan);
  if (problems.length) throw new Error(`can't package:\n${problems.map((x) => `- ${x}`).join('\n')}`);
  writeJson(out(ep.id, 'upload.json'), plan);
  fs.writeFileSync(out(ep.id, 'upload.md'), notes(plan, loadPublished(ep.id)));
  return out(ep.id, 'upload.md');
};

// ---------- upload ----------

// What a video still needs once it's up: its thumbnail and playlists while
// it's private, its comment once it's public. Each step is recorded when it
// works, so a later run only retries what's missing. A thumbnail that never
// took stays off: a public video isn't touched again.
const finishing = async (ep: EpisodeFile, plan: UploadPlan, pub: Published, keep: () => void, fresh: boolean) => {
  const dir = episodeDir(ep.id);
  for (const j of jobs(plan, pub)) {
    const v = j.get();
    if (!v?.id || v.adopted) continue;
    const open = fresh || waiting(v);
    if (j.plan.thumbnail && !v.thumbnail && open) {
      try {
        await yt.setThumbnail(v.id, path.join(dir, j.plan.thumbnail));
        v.thumbnail = j.plan.thumbnail;
        keep();
        console.log(`${j.label}: thumbnail set`);
      } catch (e) {
        console.log(`${j.label}: couldn't set the thumbnail, the next run tries again. ${(e as Error).message}`);
      }
    }
    if (ep.mode && !v.playlists && open) {
      try {
        const lists = await playlistsFor(ep, j.key === 'long' ? 'long' : 'short');
        for (const p of lists) await yt.addToPlaylist(p.id, v.id);
        v.playlists = lists.map((p) => p.title);
        keep();
        console.log(`${j.label}: added to ${v.playlists.join(' and ')}`);
      } catch (e) {
        console.log(`${j.label}: couldn't add it to its playlists, the next run tries again. ${(e as Error).message}`);
      }
    }
    if (j.key === 'long' && plan.long.comment && !v.comment && !ep.held) {
      if (waiting(v)) {
        if (fresh) console.log(`long: the comment waits until the video goes public (${fmtLocal(v.publishAt!)}); the first qp schedule after that posts it.`);
        continue;
      }
      try {
        v.comment = await yt.postComment(v.id, plan.long.comment);
        keep();
        console.log('long: comment posted');
      } catch (e) {
        console.log(`long: couldn't post the comment. ${(e as Error).message}`);
      }
    }
  }
  fs.writeFileSync(out(ep.id, 'upload.md'), notes(plan, pub));
};

// For an uploaded episode: retry what its waiting videos still miss, and post
// the comment once the long one is public. Returns false with nothing to do.
export const finishUploaded = async (ep: EpisodeFile) => {
  const planFile = out(ep.id, 'upload.json');
  const pub = loadPublished(ep.id);
  if (ep.held || !fs.existsSync(planFile) || !pub.long?.id) return false;
  const plan = readJson<UploadPlan>(planFile);
  const todo = jobs(plan, pub).some((j) => {
    const v = j.get();
    if (!v?.id || v.adopted) return false;
    return (waiting(v) && ((!!j.plan.thumbnail && !v.thumbnail) || (!!ep.mode && !v.playlists))) || (j.key === 'long' && !!plan.long.comment && !v.comment && !waiting(v));
  });
  if (!todo) return false;
  console.log(`${ep.id}:`);
  await finishing(ep, plan, pub, () => writeJson(publishedFile(ep.id), pub), false);
  return true;
};

// Makes way for a new version of an episode that isn't public yet. A file on
// YouTube can't be swapped, so the old uploads lose their date and stay on the
// channel as private videos, and the next qp upload sends new ones.
// only: just one of its Shorts.
export const retireUploads = async (ep: EpisodeFile, only?: ShortKind) => {
  const pub = loadPublished(ep.id);
  const old = (only ? [pub.shorts?.[only]] : [pub.long, pub.short, ...Object.values(pub.shorts ?? {})]).filter((v): v is PublishedVideo => !!v?.id);
  if (!old.length) throw new Error(`${ep.id} has no uploads to replace`);
  // All of them or none: check before changing any.
  const now = await yt.privacyOf(old.map((v) => v.id!));
  const publicNow = now.filter((v) => v.status.privacyStatus !== 'private');
  if (publicNow.length) throw new Error(`already public, so it can't be replaced: ${publicNow.map((v) => v.title).join(', ')}`);
  for (const v of now) {
    await yt.setPublishAt(v.id);
    console.log(`no longer scheduled, stays private: ${v.title}`);
  }
  const replaced = [...(pub.replaced ?? []), ...now.map((v) => v.id)];
  if (only) delete pub.shorts![only];
  writeJson(publishedFile(ep.id), only ? {...pub, replaced} : {replaced});
};

// Puts new thumbnails on an episode's videos that aren't public yet. One that
// is public, or not private for any other reason, is never touched.
export const refreshThumbs = async (ep: EpisodeFile, only?: string) => {
  const pub = loadPublished(ep.id);
  const plan = readJson<UploadPlan>(out(ep.id, 'upload.json'));
  const list = jobs(plan, pub).filter((j) => j.get()?.id && j.plan.thumbnail && (!only || j.key === only));
  const state = new Map((await yt.privacyOf(list.map((j) => j.get()!.id!))).map((v) => [v.id, v.status.privacyStatus]));
  for (const j of list) {
    const v = j.get()!;
    if (state.get(v.id!) !== 'private') {
      console.log(`${j.label}: ${state.get(v.id!) ?? 'not on the channel'}, left alone`);
      continue;
    }
    await yt.setThumbnail(v.id!, path.join(episodeDir(ep.id), j.plan.thumbnail!));
    v.thumbnail = j.plan.thumbnail;
    writeJson(publishedFile(ep.id), pub);
    console.log(`${j.label}: new thumbnail set`);
  }
};

// Gives a held episode its dates.
export const release = async (ep: EpisodeFile, times: {long: string; shorts: string[]}) => {
  const pub = loadPublished(ep.id);
  const set = async (label: string, v: PublishedVideo | undefined, at: string) => {
    if (!v?.id) return;
    await yt.setPublishAt(v.id, at, ep.scoreBy === 'eleven-music');
    v.publishAt = at;
    writeJson(publishedFile(ep.id), pub);
    console.log(`${label}: goes public ${fmtLocal(at)}  ${v.url}`);
  };
  await set('long', pub.long, times.long);
  for (const [i, s] of (ep.shorts ?? []).entries()) await set(s.kind, pub.shorts?.[s.kind], times.shorts[i]);
};

// A scheduled video is uploaded private with publishAt; YouTube makes it
// public at that moment.
const meta = (v: VideoPlan, category: string, privacy: 'public' | 'private', publishAt?: string): yt.VideoMeta => ({
  snippet: {title: v.title, description: v.description, tags: v.tags, categoryId: category, defaultLanguage: 'en', defaultAudioLanguage: 'en'},
  status: {
    privacyStatus: publishAt ? 'private' : privacy,
    ...(publishAt ? {publishAt} : {}),
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: !!v.ai,
    embeddable: true,
    license: 'youtube',
  },
});

const sameTitle = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' ');
const urlFor = (key: string, id: string) => (key === 'long' ? `https://youtu.be/${id}` : `https://youtube.com/shorts/${id}`);

// publishAt (ISO) per video: upload private and go public then. Without one,
// or when it's too close, the video goes public right away.
export type UploadOptions = {privacy: 'public' | 'private'; publishAt: {long?: string; shorts: (string | undefined)[]}; dryRun: boolean; force: boolean};

export const upload = async (ep: EpisodeFile, opt: UploadOptions) => {
  const dir = episodeDir(ep.id);
  const planFile = out(ep.id, 'upload.json');
  if (!fs.existsSync(planFile)) throw new Error(`no ${planFile}; run qp package ${ep.id} first`);
  const plan = readJson<UploadPlan>(planFile);
  const problems = planProblems(plan);
  if (problems.length) throw new Error(problems.join('\n'));
  const pub = loadPublished(ep.id);
  const list = jobs(plan, pub);
  for (const j of list) for (const f of [j.plan.file, j.plan.thumbnail]) if (f && !fs.existsSync(path.join(dir, f))) throw new Error(`missing ${f}; render first`);
  const timeOf = (key: string) => {
    const at = key === 'long' ? opt.publishAt.long : opt.publishAt.shorts[(plan.shorts ?? []).findIndex((s) => s.kind === key)];
    return at && Date.parse(at) > Date.now() + 5 * 60_000 ? at : undefined;
  };

  if (opt.dryRun) {
    for (const j of list) {
      const at = timeOf(j.key);
      console.log(`\n${j.label}: ${j.plan.file}, ${at ? `private, going public ${fmtLocal(at)}` : opt.privacy}${j.plan.songs ? ', tagged for song clips' : ''}`);
      console.log(JSON.stringify(meta(j.plan, plan.category.id, opt.privacy, at), null, 2));
    }
    return;
  }

  const keep = () => writeJson(publishedFile(ep.id), pub);
  const channel = await yt.myChannel();
  console.log(`Channel: ${channel.title} (${channel.id})`);
  const age = yt.loginAge();
  if (age.days >= 5) console.log(`Note: the YouTube login is ${Math.floor(age.days)} days old. If the Cloud app is still in Testing it stops working on ${age.expires.toLocaleString()}; run \`npx tsx scripts/qp.ts auth\` before then.`);
  const saved = yt.savedChannel();
  if (saved && saved.id !== channel.id) throw new Error(`signed in to ${channel.title}, but qp auth was run for ${saved.title}; run qp auth again`);

  // Never upload the same video twice: skip anything put on the channel under
  // one of this episode's titles since the episode was made (a manual upload,
  // or a lost response). Older videos may share a title; topics come back.
  const born = Date.parse(ep.log[0]?.slice(0, 24) ?? '') || 0;
  const existing = opt.force ? [] : (await yt.recentUploads()).filter((v) => Date.parse(v.uploadedAt) >= born && !pub.replaced?.includes(v.id));

  // The link to more of the same goes in the long video's description.
  let more = '';
  if (ep.mode && !pub.long?.id) {
    try {
      const [first] = await playlistsFor(ep, 'long');
      if (first) more = `More ${first.title}: ${playlistUrl(first.id)}`;
    } catch (e) {
      console.log(`No playlist link in the description: ${(e as Error).message}`);
    }
  }

  let sent = false;
  for (const j of list) {
    const done = j.get();
    if (done?.id) {
      console.log(`${j.label}: already uploaded, ${done.url}`);
      continue;
    }
    // A started session is this very upload, so it's finished below, never
    // mistaken for someone's own. On 2026-12-22 a killed upload was adopted
    // as a finished video that had no picture, no thumbnail and no date.
    const titles = j.key === 'long' ? [j.plan.title, ...plan.long.titleOptions] : [j.plan.title];
    const found = done?.session ? undefined : existing.find((e) => titles.some((t) => sameTitle(t, e.title)));
    if (found) {
      // Someone uploaded it by hand, so leave its thumbnail and comment alone.
      j.set({id: found.id, url: urlFor(j.key, found.id), adopted: true, uploadedAt: found.uploadedAt, privacy: 'existing', ...(j.plan.songs ? {songs: true} : {})});
      keep();
      console.log(`${j.label}: "${found.title}" is already on the channel (${j.get()!.url}), not uploading it again. Pass --force to upload anyway.`);
      continue;
    }

    const v = j.key === 'long' && more ? {...j.plan, description: j.plan.description.replace(/^Chapters$/m, `${more}\n\nChapters`)} : j.plan;
    const publishAt = timeOf(j.key);
    const file = path.join(dir, v.file);
    const mb = (n: number) => (n / 1024 / 1024).toFixed(0);
    const progress = (s: number, t: number) => console.log(`${j.label}: ${Math.round((100 * s) / t)}% (${mb(s)}/${mb(t)} MB)`);
    let video: yt.Video | undefined;
    let at = publishAt;
    if (done?.session) {
      try {
        console.log(`${j.label}: resuming the earlier upload`);
        video = await yt.sendFile(done.session, file, yt.token, progress);
        at = done.publishAt; // set when the session started
      } catch (e) {
        if (!(e instanceof yt.YtError && (e.status === 404 || e.status === 410))) throw e;
        // Its bytes may all have arrived before the session went away. If so
        // that video is ours. A shell that never finished stays private and
        // is remembered, so it isn't adopted later.
        const same = existing.filter((e) => titles.some((t) => sameTitle(t, e.title)));
        const state = same.length ? await yt.processing(same.map((e) => e.id)) : [];
        const whole = state.find((s) => s.uploadStatus === 'processed' || s.processing === 'succeeded');
        if (whole) {
          video = {id: whole.id};
          at = done.publishAt;
          console.log(`${j.label}: the earlier upload had finished`);
        } else {
          if (same.length) pub.replaced = [...(pub.replaced ?? []), ...same.map((e) => e.id)];
          console.log(`${j.label}: the earlier upload session expired, starting over`);
        }
      }
    }
    if (!video) {
      const session = await yt.startUpload(file, meta(v, plan.category.id, opt.privacy, publishAt));
      j.set({session, ...(publishAt ? {publishAt} : {})});
      keep();
      console.log(`${j.label}: uploading ${mb(fs.statSync(file).size)} MB, "${v.title}"`);
      video = await yt.sendFile(session, file, yt.token, progress);
    }
    j.set({id: video.id, url: urlFor(j.key, video.id), uploadedAt: new Date().toISOString(), privacy: at ? 'private' : opt.privacy, ...(at ? {publishAt: at} : {}), ...(j.plan.songs ? {songs: true} : {})});
    keep();
    sent = true;
    note(ep, `uploaded ${j.label}: ${j.get()!.url}`);
    saveEpisode(ep);
    console.log(`${j.label}: uploaded, ${j.get()!.url}`);
  }

  // Wait for YouTube to finish processing, so a rejection shows up here and
  // not days later. Short thumbnails only stick once that's done.
  const ids = list.map((j) => j.get()!.id!);
  const until = Date.now() + 15 * 60_000;
  while (!list.every((j) => j.get()!.processed)) {
    const st = await yt.processing(ids);
    const bad = st.find((s) => ['failed', 'rejected', 'deleted'].includes(s.uploadStatus) || s.processing === 'failed' || s.processing === 'terminated');
    if (bad) throw new Error(`YouTube ${bad.uploadStatus} ${list.find((j) => j.get()!.id === bad.id)?.label}: ${bad.problem ?? 'no reason given'}`);
    for (const s of st) if (s.uploadStatus === 'processed' || s.processing === 'succeeded') list.find((j) => j.get()!.id === s.id)!.get()!.processed = true;
    keep();
    if (list.every((j) => j.get()!.processed)) {
      console.log('YouTube finished processing the videos.');
      break;
    }
    if (Date.now() > until) {
      console.log('Still processing after 15 minutes. That is normal for HD versions; the videos are uploaded.');
      break;
    }
    await new Promise((r) => setTimeout(r, 20_000));
  }

  await finishing(ep, plan, pub, keep, sent);
  ep.status = 'uploaded';
  note(ep, 'uploaded');
  saveEpisode(ep);
  const h = loadHistory();
  const row = h.episodes.find((e) => e.id === ep.id);
  if (row) row.status = 'uploaded';
  saveHistory(h);
  return {pub, notes: out(ep.id, 'upload.md')};
};
