import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as si from 'simple-icons';
import type {Media, Question} from '../../src/episode/types';
import type {Kind, PoolItem, Topic} from './data';
import {pages} from './wiki';
import {execFileSync} from 'node:child_process';
import type {LevelKey} from '../../src/brand/tokens';
import {CACHE, DATA, download, http, normalize, readJson, ROOT, slugify, UA} from './util';

// Each fetcher turns a pool item into Media, writing files into the
// episode's assets/ folder. Paths in Media start with "ep/", which the
// render step maps to that folder.

type Icon = {slug: string; title: string; hex: string; path: string};
const icons = new Map<string, Icon>(
  Object.values(si as unknown as Record<string, Icon>)
    .filter((i) => i && typeof i === 'object' && 'slug' in i)
    .map((i) => [i.slug, i]),
);

export const iconExists = (slug: string) => icons.has(slug);

const luminance = (hex: string) => {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const logo = (item: PoolItem): Media => {
  const icon = icons.get(item.key ?? item.id);
  if (!icon) throw new Error(`simple-icons has no "${item.key ?? item.id}"`);
  // Very light logos (Snapchat yellow) vanish on the cream card; those get an ink card.
  return {kind: 'logo', path: icon.path, hex: `#${icon.hex}`, ...(luminance(icon.hex) > 0.75 ? {bg: '#1C1525'} : {})} as Media;
};

const flag = (item: PoolItem, assets: string): Media => {
  const src = path.join(ROOT, 'node_modules', 'flag-icons', 'flags', '4x3', `${item.id}.svg`);
  if (!fs.existsSync(src)) throw new Error(`flag-icons has no ${item.id}`);
  fs.mkdirSync(path.join(assets, 'flags'), {recursive: true});
  fs.copyFileSync(src, path.join(assets, 'flags', `${item.id}.svg`));
  return {kind: 'image', src: `ep/flags/${item.id}.svg`, aspect: 4 / 3};
};

// ---------- Fluent emoji ----------

let fluentIndex: Record<string, string> | null = null;
export const fluent = () => (fluentIndex ??= readJson<Record<string, string>>(path.join(DATA, 'fluent-emoji.json')));

export const fetchEmoji = async (names: string[], assets: string) => {
  const idx = fluent();
  const srcs: string[] = [];
  for (const name of names) {
    const rel = idx[name];
    if (!rel) throw new Error(`"${name}" is not in data/fluent-emoji-names.txt`);
    const file = `${slugify(name)}.svg`;
    const cached = path.join(CACHE, 'fluent', file);
    if (!fs.existsSync(cached)) {
      await download(`https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/${rel.split('/').map(encodeURIComponent).join('/')}`, cached);
    }
    fs.mkdirSync(path.join(assets, 'emoji'), {recursive: true});
    fs.copyFileSync(cached, path.join(assets, 'emoji', file));
    srcs.push(`ep/emoji/${file}`);
  }
  return srcs;
};

// ---------- Steam ----------

type SteamSearch = {items: {type: string; name: string; id: number}[]};

export const steamApp = async (title: string) => {
  const res: SteamSearch = await http(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(title)}&l=english&cc=US`);
  const apps = res.items.filter((i) => i.type === 'app');
  const want = normalize(title);
  const hit = apps.find((a) => normalize(a.name) === want) ?? apps.find((a) => normalize(a.name).startsWith(want)) ?? apps.find((a) => want.startsWith(normalize(a.name)));
  if (!hit) throw new Error(`Steam search found no match for "${title}" (got: ${apps.map((a) => a.name).slice(0, 3).join(', ') || 'nothing'})`);
  return hit;
};

export const steamShots = async (appid: number): Promise<string[]> => {
  const res = await http(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=english`);
  const data = res?.[appid]?.data;
  if (!data?.screenshots?.length) throw new Error(`Steam app ${appid} has no screenshots`);
  return data.screenshots.map((s: {path_full: string}) => s.path_full.split('?')[0]);
};

// Default clue order: a late screenshot first (usually less iconic), the
// first store screenshot last (usually the most recognizable).
export const defaultClues = (n: number) => (n >= 6 ? [5, 3, 0] : n >= 3 ? [n - 1, Math.floor(n / 2), 0] : [...Array(n).keys()].reverse());

// ref is a Steam appid (files in games/, as episodes before topics have
// them) or a slug for movie and TV frames (files in frames/).
export const fetchShots = async (ref: number | string, alts: string[], picks: number[], assets: string) => {
  const dir = typeof ref === 'number' ? 'games' : 'frames';
  const srcs: string[] = [];
  for (const i of picks) {
    if (!alts[i]) throw new Error(`screenshot ${i} does not exist (there are ${alts.length})`);
    const file = `${ref}-${i}.jpg`;
    const dest = path.join(assets, dir, file);
    if (!fs.existsSync(dest)) await download(alts[i], dest);
    srcs.push(`ep/${dir}/${file}`);
  }
  return srcs;
};

const games = async (item: PoolItem, assets: string): Promise<Media> => {
  const app = await steamApp(item.steam ?? item.answer);
  const alts = await steamShots(app.id);
  const srcs = await fetchShots(app.id, alts, defaultClues(alts.length), assets);
  return {kind: 'screens', srcs, appid: app.id, alts};
};

// ---------- Wikipedia lead images ----------

// Last request time per host, for polite spacing.
const lastHit = new Map<string, number>();

const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;

// Photos (and crests, characters, paintings): the lead image of the item's
// Wikipedia page, stored on the pool item when the pool was built. If the
// page has a new image since, look it up again.
const wikiImage = async (item: PoolItem, assets: string): Promise<Media> => {
  const ext = (u: string) => (IMAGE_EXT.exec(new URL(u).pathname)?.[0] ?? '.jpg').toLowerCase();
  const use = async (url: string, aspect: number): Promise<Media> => {
    // Kept for good, named by its URL: topics come back in other games, and a
    // new lead image gets a new file.
    const key = `${item.id}-${crypto.createHash('sha1').update(url.split('?')[0]).digest('hex').slice(0, 8)}${ext(url)}`;
    const kept = path.join(CACHE, 'photos', key);
    if (!fs.existsSync(kept)) await politeDownload(scaled(url), kept);
    const file = `${item.id}${ext(url)}`;
    fs.mkdirSync(path.join(assets, 'photos'), {recursive: true});
    fs.copyFileSync(kept, path.join(assets, 'photos', file));
    return {kind: 'image', src: `ep/photos/${file}`, aspect};
  };
  if (item.image) {
    try {
      return await use(item.image, item.aspect ?? 1);
    } catch {
      // fall through to a fresh lookup
    }
  }
  const page = (await pages([item.wiki ?? item.answer])).get(item.wiki ?? item.answer);
  if (!page?.image) throw new Error(`Wikipedia page ${item.wiki ?? item.answer} has no lead image`);
  return use(page.image.src, page.image.width / page.image.height);
};

// The URLs to try for a photo, best first. A full-size original can be many
// megabytes, so it's asked for at 960 px, which fails when it's smaller than
// that, and then as it is.
const scaled = (url: string) => {
  const clean = url.split('?')[0];
  const m = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/\w+)\/(\w\/\w\w)\/([^/]+)$/.exec(clean);
  return m ? [`${m[1]}/thumb/${m[2]}/${m[3]}/960px-${m[3]}`, clean] : [clean];
};

// upload.wikimedia.org limits how fast a script may fetch images it hasn't
// cached. The gap between requests doubles when it says to slow down and
// shrinks again while things go well, so a photo episode can take up to 20
// minutes but always gets there.
let photoGap = 700;
const politeDownload = async (urls: string[], file: string) => {
  const host = 'upload.wikimedia.org';
  let last = 'no URL';
  for (const url of urls) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const wait = (lastHit.get(host) ?? 0) + photoGap - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastHit.set(host, Date.now());
      const res = await fetch(url, {headers: {'User-Agent': UA}, signal: AbortSignal.timeout(60_000)}).catch(() => null);
      if (res?.ok) {
        photoGap = Math.max(700, photoGap * 0.7);
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        return;
      }
      last = res ? `HTTP ${res.status}` : 'network error';
      await res?.body?.cancel();
      if (res && res.status !== 429 && res.status < 500) break; // this size doesn't exist
      photoGap = Math.min(15_000, Math.max(photoGap * 2, 3000));
    }
  }
  throw new Error(`Wikimedia: ${last}`);
};

// ---------- movie and TV frames ----------

// Polite spacing per host, and a small JSON cache so a pool build and the
// episode that follows don't ask twice.
const spaced = async (url: string, gapMs: number) => {
  const host = new URL(url).host;
  const wait = (lastHit.get(host) ?? 0) + gapMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHit.set(host, Date.now());
  return http(url);
};
const cached = async <T>(name: string, key: string, get: () => Promise<T>): Promise<T> => {
  const file = path.join(CACHE, `${name}.json`);
  const all: Record<string, T> = fs.existsSync(file) ? readJson(file) : {};
  if (key in all) return all[key];
  const value = await get();
  all[key] = value;
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(file, JSON.stringify(all, null, 1) + '\n');
  return value;
};
const bare = (s: string) => normalize(s.replace(/\s*\((19|20)\d\d\)\s*$/, ''));

// Three frames spread through the film or show, hardest first: late, middle,
// early. The first and last few are usually titles and credits.
export const defaultFrames = (n: number) => (n >= 9 ? [Math.floor(n * 0.75), Math.floor(n * 0.5), Math.floor(n * 0.25)] : defaultClues(n));

// FILMGRAB: a site of textless film stills, about 65 per film, in film
// order. Its WordPress API needs no key.
type FilmGrabPost = {id: number; title: {rendered: string}; link: string; content: {rendered: string}};
export const filmgrabFrames = (answer: string, year?: number) =>
  cached<{link: string; alts: string[]} | null>('filmgrab', `${answer}|${year ?? ''}`, async () => {
    const posts: FilmGrabPost[] = await spaced(`https://film-grab.com/wp-json/wp/v2/posts?search=${encodeURIComponent(answer)}&per_page=8&_fields=id,title,link,content`, 1000);
    const title = (p: FilmGrabPost) => p.title.rendered.replace(/&#8217;/g, "'").replace(/&#038;|&amp;/g, '&').replace(/&#8211;/g, '-');
    const hits = posts.filter((p) => bare(title(p)) === bare(answer));
    const post = hits.find((p) => year && new RegExp(`\\b${year}\\b`).test(p.content.rendered)) ?? hits[0];
    if (!post) return null;
    const alts = [...new Set([...post.content.rendered.matchAll(/href="(https:\/\/film-grab\.com\/wp-content\/uploads\/photo-gallery\/[^"?]+\.(?:jpe?g|png))/gi)].map((m) => encodeURI(m[1])))];
    return alts.length >= 3 ? {link: post.link, alts} : null;
  });

// Official trailers listed on Wikidata (P1651). YouTube publishes three
// frames of every video at maxres1 to maxres3 (1280x720), no key needed.
export const trailerFrames = (wikiTitle: string) =>
  cached<string[]>('trailers', wikiTitle, async () => {
    const pp = await spaced(`https://en.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&titles=${encodeURIComponent(wikiTitle)}`, 1100);
    const qid = pp?.query?.pages?.[0]?.pageprops?.wikibase_item;
    if (!qid) return [];
    const claims = await spaced(`https://www.wikidata.org/w/api.php?format=json&action=wbgetclaims&property=P1651&entity=${qid}`, 500);
    const ids: string[] = (claims?.claims?.P1651 ?? []).map((c: any) => c.mainsnak?.datavalue?.value).filter(Boolean);
    const alts: string[] = [];
    for (const id of ids.slice(0, 3)) {
      for (const k of [1, 2, 3]) {
        const url = `https://i.ytimg.com/vi/${id}/maxres${k}.jpg`;
        const ok = await fetch(url, {method: 'HEAD', signal: AbortSignal.timeout(15000)}).then((r) => r.ok).catch(() => false);
        if (ok) alts.push(url);
      }
    }
    return alts;
  });

const movieFrames = async (item: PoolItem, assets: string): Promise<Media> => {
  const fg = await filmgrabFrames(item.answer, item.year);
  const alts = fg?.alts ?? (await trailerFrames(item.wiki ?? item.answer));
  if (alts.length < 3) throw new Error(`no frames for ${item.answer} on FILMGRAB or in its trailers`);
  const ref = item.id;
  return {kind: 'screens', srcs: await fetchShots(ref, alts, defaultFrames(alts.length), assets), ref, alts};
};

// TVmaze: a still for nearly every episode, keyless. key is the TVmaze show
// id once a pool build has found it.
type TvShow = {id: number; name: string; weight: number; premiered?: string; _embedded?: {episodes: {image?: {original: string} | null}[]}};
export const tvmazeFrames = (answer: string, key?: string) =>
  cached<{id: number; alts: string[]} | null>('tvmaze', key ?? answer, async () => {
    let show: TvShow | null = null;
    if (key) show = await spaced(`https://api.tvmaze.com/shows/${key}?embed=episodes`, 600);
    else {
      const found: {show: TvShow}[] = await spaced(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(answer)}`, 600);
      const best = found.map((f) => f.show).filter((s) => bare(s.name) === bare(answer)).sort((a, b) => b.weight - a.weight)[0];
      if (best) show = await spaced(`https://api.tvmaze.com/shows/${best.id}?embed=episodes`, 600);
    }
    if (!show) return null;
    const alts = (show._embedded?.episodes ?? []).map((e) => e.image?.original).filter((u): u is string => !!u);
    return alts.length >= 3 ? {id: show.id, alts} : null;
  });

const tvFrames = async (item: PoolItem, assets: string): Promise<Media> => {
  const tv = await tvmazeFrames(item.answer, item.key);
  if (!tv) throw new Error(`TVmaze has no episode stills for ${item.answer}`);
  const ref = item.id;
  return {kind: 'screens', srcs: await fetchShots(ref, tv.alts, defaultFrames(tv.alts.length), assets), ref, alts: tv.alts};
};

// ---------- songs ----------

// Deezer: 30 second previews, cover art and a popularity rank, keyless.
// Preview URLs are signed and expire, so only the track id is cached.
type DzTrack = {id: number; title_short: string; rank: number; preview: string; artist: {name: string}; album: {cover_xl?: string; cover_big?: string}};
export const deezerTrack = (answer: string, artist?: string) =>
  cached<{id: number; title: string; artist: string; rank: number} | null>('deezer', `${answer}|${artist ?? ''}`, async () => {
    const q = artist ? `artist:"${artist}" track:"${answer}"` : answer;
    const res = await spaced(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=15`, 250);
    const hits: DzTrack[] = (res?.data ?? []).filter((t: DzTrack) => t.preview && bare(t.title_short.replace(/\s*\((feat|with)\.?[^)]*\)/i, '')) === bare(answer));
    const best = hits.sort((a, b) => b.rank - a.rank)[0];
    return best ? {id: best.id, title: best.title_short, artist: best.artist.name, rank: best.rank} : null;
  });

// Words that don't give a title away when sung.
const STOP = new Set(['the', 'and', 'you', 'your', 'for', 'with', 'that', 'this', 'are', 'was', 'all', 'but', 'not', 'what', 'have', 'from', 'feat', 'one', 'out', 'get', 'got', 'its', 'off', 'like', 'can', 'just', 'dont', 'love', 'baby', 'yeah', 'girl', 'boy', 'way', 'now', 'let', 'say']);
const titleWords = (title: string) => [...new Set(title.toLowerCase().replace(/\(.*?\)/g, '').split(/[^a-z0-9']+/).map((w) => w.replace(/'/g, '')).filter((w) => w.length >= 3 && !STOP.has(w)))];

// Whisper, if it's installed in the project's .venv (see CLAUDE.md),
// transcribes the preview with word times. The clip is the window of
// `seconds` with the most sung words in which no title word is sung, and no
// slur or swearing. A song with no such window is passed over. Without
// Whisper the clip starts 6 s in and stays unchecked.
const WHISPER = path.join(ROOT, '.venv', 'bin', 'mlx_whisper');
const WHISPER_MODEL = 'mlx-community/whisper-small-mlx';
const FOUL = /^(nigg|fuck|motherf|shit|bullshit|bitch|cunt|fag|puss(y|ies)|dick|cock|whore|hoes?$|ass$|asses$|asshole)/;
export const pickClip = (file: string, title: string, seconds: number): {start: number; checked: boolean} => {
  if (!fs.existsSync(WHISPER)) return {start: 6, checked: false};
  const out = path.join(path.dirname(file), '.whisper');
  fs.mkdirSync(out, {recursive: true});
  try {
    execFileSync(WHISPER, [file, '--model', WHISPER_MODEL, '--word-timestamps', 'True', '--output-format', 'json', '--output-dir', out], {stdio: 'pipe', timeout: 180000});
  } catch {
    return {start: 6, checked: false};
  }
  // Whisper writes bare NaN for some scores, which isn't JSON.
  const raw = fs.readFileSync(path.join(out, `${path.basename(file, path.extname(file))}.json`), 'utf8').replace(/\bNaN\b/g, 'null');
  const json = JSON.parse(raw) as {segments: {words?: {word: string; start: number; end: number}[]}[]};
  const words = json.segments.flatMap((s) => s.words ?? []).map((w) => ({w: w.word.toLowerCase().replace(/[^a-z0-9]/g, ''), start: w.start, end: w.end}));
  const banned = titleWords(title);
  // Stems, so "blinded" counts for Blinding and "light" for Lights.
  const sang = (w: string) => banned.some((b) => w.startsWith(b.length >= 6 ? b.slice(0, 5) : b));
  let best: {start: number; n: number} | null = null;
  let foul = false;
  for (let s = 1; s + seconds <= 29; s += 0.5) {
    const inside = words.filter((w) => w.end > s && w.start < s + seconds);
    if (inside.some((w) => sang(w.w))) continue;
    // A little room on both sides, since word times are off by a bit.
    if (words.some((w) => w.end > s - 0.4 && w.start < s + seconds + 0.3 && FOUL.test(w.w))) {
      foul = true;
      continue;
    }
    if (!best || inside.length > best.n) best = {start: s, n: inside.length};
  }
  if (!best && foul) throw new Error(`no stretch of ${title} without swearing`);
  return best ? {start: best.start, checked: true} : {start: 6, checked: false};
};

const song = async (item: PoolItem, assets: string, level: LevelKey, seconds: number): Promise<Media> => {
  if (!item.key) throw new Error(`${item.answer} has no Deezer id in the pool`);
  const t: DzTrack = await spaced(`https://api.deezer.com/track/${item.key}`, 250);
  if (!t?.preview) throw new Error(`Deezer has no preview for ${item.answer}`);
  const file = path.join(assets, 'audio', `${item.id}.mp3`);
  await download(t.preview, file);
  const cover = t.album.cover_xl ?? t.album.cover_big;
  if (cover) await download(cover, path.join(assets, 'audio', `${item.id}.jpg`));
  const clip = pickClip(file, item.answer, seconds);
  return {kind: 'audio', src: `ep/audio/${item.id}.mp3`, start: clip.start, seconds, artist: item.artist ?? t.artist.name, ...(cover ? {art: `ep/audio/${item.id}.jpg`} : {}), checked: clip.checked};
};

// LRCLIB: lyrics, keyless. Claude picks the line and the blank from the
// saved file; `qp check` makes sure the line is really in it.
export const lrclibLyrics = (song: string, artist: string) =>
  cached<string | null>('lrclib', `${song}|${artist}`, async () => {
    const r = await spaced(`https://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(song)}`, 300).catch(() => null);
    return r?.plainLyrics && !r.instrumental ? (r.plainLyrics as string) : null;
  });

const lyric = async (item: PoolItem, assets: string): Promise<Media> => {
  const artist = item.artist ?? item.key ?? '';
  const text = await lrclibLyrics(item.answer, artist);
  if (!text) throw new Error(`LRCLIB has no lyrics for ${item.answer} by ${artist}`);
  fs.mkdirSync(path.join(assets, 'lyrics'), {recursive: true});
  fs.writeFileSync(path.join(assets, 'lyrics', `${item.id}.txt`), text);
  return {kind: 'text', lines: [], sub: `${item.answer} · ${artist}`};
};

// ---------- sources ----------

// Each source turns a pool item into Media. A topic can only run once its
// source is listed here.
type Source = {kind: Kind; build: (item: PoolItem, assets: string, level: LevelKey, t: Topic) => Promise<Media> | Media};
export const SOURCES: Record<string, Source> = {
  'simple-icons': {kind: 'logo', build: (item) => logo(item)},
  'flag-icons': {kind: 'image', build: (item, assets) => flag(item, assets)},
  fluent: {kind: 'emoji', build: () => ({kind: 'emoji', names: [], srcs: []})}, // Claude writes the puzzle, then `qp fetch`
  steam: {kind: 'screens', build: (item, assets) => games(item, assets)},
  'wiki-image': {kind: 'image', build: (item, assets) => wikiImage(item, assets)},
  filmgrab: {kind: 'screens', build: (item, assets) => movieFrames(item, assets)},
  tvmaze: {kind: 'screens', build: (item, assets) => tvFrames(item, assets)},
  deezer: {kind: 'audio', build: (item, assets, level, t) => song(item, assets, level, t.clip?.[level] ?? 5)},
  lrclib: {kind: 'text', build: (item, assets) => lyric(item, assets)},
  // General knowledge: Claude writes the question and three wrong answers, and
  // qp pool only takes it when the Wikipedia intro it names has the answer.
  trivia: {
    kind: 'text',
    build: (item) => {
      if (!item.clue?.length || (item.wrong?.length ?? 0) < 3) throw new Error(`${item.answer} needs a question and three wrong answers in the pool`);
      return {kind: 'text', lines: item.clue};
    },
  },
  list: {
    kind: 'text',
    build: (item) => {
      if (!item.clue?.length) throw new Error(`${item.answer} has no clue in the pool`);
      return {kind: 'text', lines: item.clue};
    },
  },
};

export const sourceReady = (t: Topic) => SOURCES[t.source]?.kind === t.kind;

export const buildMedia = async (t: Topic, item: PoolItem, assets: string, level: LevelKey): Promise<Media> => {
  const s = SOURCES[t.source];
  if (!s) throw new Error(`source ${t.source} is not built yet`);
  return s.build(item, assets, level, t);
};

export const mediaMissing = (q: Question, epDir: string) => {
  const m = q.media;
  const files = m.kind === 'image' ? [m.src] : m.kind === 'emoji' || m.kind === 'screens' ? m.srcs : m.kind === 'audio' ? [m.src, ...(m.art ? [m.art] : [])] : [];
  if (m.kind === 'emoji' && (m.names.length < 2 || m.srcs.length !== m.names.length)) return true;
  if (m.kind === 'text' && !m.lines.some((l) => l.trim())) return true;
  return files.some((f) => !fs.existsSync(path.join(epDir, 'assets', f.replace(/^ep\//, ''))));
};
