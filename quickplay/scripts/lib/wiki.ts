import fs from 'node:fs';
import path from 'node:path';
import {CACHE, normalize, readJson, writeJson} from './util';

// Wikipedia intro text for each item. Claude writes fun facts from this text
// only, and the page URL is kept as the fact's source.
//
// Wikipedia throttles anonymous scripts hard, so: likely exact titles are
// tried first, 20 per request; only the leftovers are searched one by one;
// requests are spaced out and 429s back off; and every resolved item is
// cached in data/cache/wiki/<format>.json for the next episode.

const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2';
const UA = 'QuickplayEpisodeBuilder/0.1 (local batch script)';
const GAP_MS = 1100;

export type Source = {title: string; url: string; extract: string};
export type LookupItem = {
  id: string;
  answer: string;
  exact: string[]; // titles to try in order
  accept?: RegExp; // an exact hit counts only if its intro matches this
  query: string; // search fallback
  prefer?: RegExp; // search results whose title matches rank higher
};

let last = 0;
const get = async (url: string): Promise<any> => {
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = last + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const res = await fetch(url, {headers: {'User-Agent': UA}, signal: AbortSignal.timeout(30000)}).catch(() => null);
    if (res?.ok) return res.json();
    const backoff = res?.status === 429 ? Number(res.headers.get('retry-after')) * 1000 || 5000 * 2 ** attempt : 2000;
    await new Promise((r) => setTimeout(r, Math.min(backoff, 60000)));
  }
  throw new Error(`Wikipedia kept failing for ${url}`);
};

// The lead image Wikipedia shows for a page (free or not), with its file name
// for looking up the credit.
export type LeadImage = {src: string; width: number; height: number; file: string};
export type Page = Source & {image?: LeadImage};

export const pages = async (titles: string[]) => {
  const out = new Map<string, Page>();
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20);
    const res = await get(
      `${API}&action=query&prop=extracts|info|pageprops|pageimages&inprop=url&exintro=1&explaintext=1&exlimit=20&piprop=thumbnail|name&pithumbsize=1200&pilicense=any&pilimit=20&redirects=1&titles=${encodeURIComponent(batch.join('|'))}`,
    );
    const hops = new Map<string, string>([...(res?.query?.normalized ?? []), ...(res?.query?.redirects ?? [])].map((r: {from: string; to: string}) => [r.from, r.to]));
    const resolve = (t: string) => {
      let cur = t;
      for (let k = 0; k < 4 && hops.has(cur); k++) cur = hops.get(cur)!;
      return cur;
    };
    const found = new Map<string, Page>();
    for (const page of res?.query?.pages ?? []) {
      if (page.missing || !page.extract || page.pageprops?.disambiguation !== undefined) continue;
      const th = page.thumbnail;
      found.set(page.title, {
        title: page.title,
        url: page.fullurl,
        extract: page.extract.replace(/\n+/g, ' ').slice(0, 1500),
        ...(th?.source && page.pageimage ? {image: {src: th.source, width: th.width, height: th.height, file: page.pageimage}} : {}),
      });
    }
    for (const t of batch) {
      const hit = found.get(resolve(t));
      if (hit) out.set(t, hit);
    }
  }
  return out;
};

const extracts = async (titles: string[]) => {
  const out = new Map<string, Source>();
  for (const [t, p] of await pages(titles)) out.set(t, {title: p.title, url: p.url, extract: p.extract});
  return out;
};

// Who made each lead image and under what license, from Commons metadata.
// Non-free files (posters, crests, logos hosted on Wikipedia) need no credit
// line and get none; public domain gets none either.
export const fileCredits = async (files: string[]) => {
  const out = new Map<string, string | null>();
  const strip = (h?: string) => (h ?? '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();
  for (let i = 0; i < files.length; i += 40) {
    const batch = files.slice(i, i + 40).map((f) => `File:${f}`);
    const res = await get(`${API}&action=query&prop=imageinfo&iiprop=extmetadata&iiextmetadatafilter=Artist|LicenseShortName|NonFree&titles=${encodeURIComponent(batch.join('|'))}`);
    const norm = new Map<string, string>((res?.query?.normalized ?? []).map((r: {from: string; to: string}) => [r.to, r.from]));
    for (const page of res?.query?.pages ?? []) {
      const m = page.imageinfo?.[0]?.extmetadata ?? {};
      const license = strip(m.LicenseShortName?.value);
      const artist = strip(m.Artist?.value).slice(0, 60);
      const free = m.NonFree?.value !== 'true' && license && !/public domain|^pd\b|cc0/i.test(license);
      const name = (norm.get(page.title) ?? page.title).replace(/^File:/, '');
      out.set(name, free ? `${artist || 'Unknown author'} (${license})` : null);
    }
  }
  return out;
};

// Pageviews over the last 60 days (the most the action API gives), summed: a
// popularity signal for tiers. Batched 50 titles a request through the same
// throttled get() as everything else; the REST pageviews endpoint rate-limits
// one-request-per-page scripts within a minute.
export const pageviews = async (titles: string[]) => {
  const out = new Map<string, number>();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    let cont = '';
    for (let round = 0; round < 10; round++) {
      const res = await get(`${API}&action=query&prop=pageviews&pvipdays=60&redirects=1&titles=${encodeURIComponent(batch.join('|'))}${cont}`);
      const hops = new Map<string, string>([...(res?.query?.normalized ?? []), ...(res?.query?.redirects ?? [])].map((r: {from: string; to: string}) => [r.to, r.from]));
      for (const page of res?.query?.pages ?? []) {
        if (!page.pageviews) continue;
        const total = Object.values(page.pageviews as Record<string, number | null>).reduce<number>((n, v) => n + (v ?? 0), 0);
        let name = page.title;
        out.set(name, total);
        for (let k = 0; k < 4 && hops.has(name); k++) {
          name = hops.get(name)!;
          out.set(name, total);
        }
      }
      if (!res?.continue?.pvipcontinue) break;
      cont = `&pvipcontinue=${encodeURIComponent(res.continue.pvipcontinue)}&continue=${encodeURIComponent(res.continue.continue ?? '')}`;
    }
  }
  return out;
};

// A list page as lines Claude can read: one per table row or list item, the
// pages it links to, then its text. Pool answers come from lines like these,
// never from memory.
export const listPage = async (title: string) => {
  const res = await get(`${API}&action=parse&prop=text&redirects=1&disablelimitreport=1&page=${encodeURIComponent(title)}`);
  const html: string = res?.parse?.text ?? '';
  if (!html) throw new Error(`no Wikipedia page called "${title}"`);
  const lines: string[] = [];
  const text = (h: string) =>
    h
      .replace(/<sup[^>]*>.*?<\/sup>/gs, '')
      .replace(/<style[^>]*>.*?<\/style>/gs, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&#160;|&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&#39;|&#039;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  const body = html.replace(/<div[^>]*class="[^"]*navbox[^"]*"[\s\S]*$/, '');
  for (const chunk of body.split(/<tr[\s>]|<li[\s>]/).slice(1)) {
    const row = chunk.split(/<\/tr>|<\/li>/)[0];
    const links = [...row.matchAll(/<a href="\/wiki\/([^"#?]+)"[^>]*>/g)].map((m) => decodeURIComponent(m[1]).replace(/_/g, ' ')).filter((t) => !t.includes(':'));
    if (!links.length) continue;
    lines.push(`[${[...new Set(links)].slice(0, 4).join('] [')}] ${text(row).slice(0, 160)}`);
  }
  return {title: res.parse.title as string, lines};
};

const searchTitles = async (query: string, answer: string, prefer?: RegExp) => {
  const res = await get(`${API}&action=query&list=search&srlimit=6&srsearch=${encodeURIComponent(query)}`);
  const titles: string[] = (res?.query?.search ?? []).map((s: {title: string}) => s.title);
  const a = normalize(answer);
  const score = (t: string) => {
    const n = normalize(t.replace(/\s*\(.*\)$/, ''));
    return (n === a ? 4 : 0) + (n.startsWith(a) ? 2 : 0) + (prefer?.test(t) ? 2 : 0) - (n.length > a.length * 2.5 ? 1 : 0);
  };
  return [...titles].sort((x, y) => score(y) - score(x));
};

const cacheFile = (format: string) => path.join(CACHE, 'wiki', `${format}.json`);
const loadCache = (format: string): Record<string, Source | null> => (fs.existsSync(cacheFile(format)) ? readJson(cacheFile(format)) : {});

export const setCached = (format: string, id: string, src: Source | null) => {
  const c = loadCache(format);
  c[id] = src;
  writeJson(cacheFile(format), c);
};

export const fetchTitle = async (title: string) => (await extracts([title])).get(title) ?? null;

export const lookupAll = async (format: string, items: LookupItem[]): Promise<(Source | null)[]> => {
  const cache = loadCache(format);
  const result: (Source | null | undefined)[] = items.map((it) => (it.id in cache ? cache[it.id] : undefined));

  // Exact titles, round by round, batched.
  const depth = Math.max(0, ...items.map((i) => i.exact.length));
  for (let round = 0; round < depth; round++) {
    const todo = items.map((it, i) => ({it, i})).filter(({it, i}) => result[i] === undefined && it.exact[round]);
    if (!todo.length) continue;
    const pages = await extracts([...new Set(todo.map(({it}) => it.exact[round]))]);
    for (const {it, i} of todo) {
      const hit = pages.get(it.exact[round]);
      if (hit && (!it.accept || it.accept.test(hit.extract.slice(0, 400)))) result[i] = hit;
    }
  }

  // Search the rest, trying the top results until one is a real page.
  for (const [i, it] of items.entries()) {
    if (result[i] !== undefined) continue;
    const titles = await searchTitles(it.query, it.answer, it.prefer).catch(() => []);
    const pages = titles.length ? await extracts(titles.slice(0, 3)) : new Map();
    result[i] = titles.slice(0, 3).map((t) => pages.get(t)).find(Boolean) ?? null;
  }

  items.forEach((it, i) => (cache[it.id] = result[i] ?? null));
  writeJson(cacheFile(format), cache);
  return result.map((r) => r ?? null);
};
