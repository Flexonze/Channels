import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA = path.join(ROOT, 'data');
export const EPISODES = path.join(ROOT, 'episodes');
export const PUBLIC = path.join(ROOT, 'public');
export const CACHE = path.join(DATA, 'cache');

export const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;
export const writeJson = (file: string, data: unknown) => {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
};

export const fail = (msg: string): never => {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
};

export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// A moment in local time, for people: "Sat 28 Nov, 11:00".
export const fmtLocal = (t: string | Date) =>
  new Date(t).toLocaleString('en-GB', {weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false});

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// Deterministic randomness, seeded by a string (the episode id), so a rerun
// of the same day picks the same items.
export const rng = (seed: string) => {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
};

export const shuffle = <T>(arr: T[], rand: () => number) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

export const UA = 'QuickplayEpisodeBuilder/0.1 (local batch script)';

export async function http(url: string, opts: {as?: 'json' | 'text' | 'buffer'; tries?: number} = {}): Promise<any> {
  const tries = opts.tries ?? 4;
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {headers: {'User-Agent': UA}, signal: AbortSignal.timeout(30000)});
      if (res.status === 429) {
        // Wikimedia and others say how long to wait; honor it (up to a minute).
        const after = Math.min(60, Number(res.headers.get('retry-after')) || 5 * (i + 1));
        await new Promise((r) => setTimeout(r, after * 1000));
        throw new Error(`HTTP 429`);
      }
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} for ${url}`), {permanent: true});
      if (opts.as === 'buffer') return Buffer.from(await res.arrayBuffer());
      if (opts.as === 'text') return await res.text();
      return await res.json();
    } catch (e) {
      last = e;
      if ((e as {permanent?: boolean}).permanent) break;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw last;
}

export const download = async (url: string, file: string) => {
  const buf: Buffer = await http(url, {as: 'buffer'});
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, buf);
  return buf.length;
};
