// Playlists on the channel (data/playlists.json), created when first needed.
import path from 'node:path';
import {EpisodeFile, topic} from './data';
import {DATA, readJson, writeJson} from './util';
import * as yt from './youtube';

type P = {title: string; description: string; id?: string};
type File = {note: string; modes: Record<string, P>; categories: Record<string, P>; shorts: P};
const FILE = path.join(DATA, 'playlists.json');

let mine: {id: string; title: string}[] | undefined;
const ensure = async (get: (f: File) => P | undefined) => {
  const f = readJson<File>(FILE);
  const p = get(f);
  if (!p) return undefined;
  mine ??= await yt.myPlaylists();
  if (p.id && mine.some((m) => m.id === p.id)) return p;
  // One with the same title may exist already, made by hand or by an
  // interrupted run.
  const found = mine.find((m) => m.title === p.title);
  p.id = found?.id ?? (await yt.createPlaylist(p.title, p.description));
  if (!found) {
    mine.push({id: p.id, title: p.title});
    console.log(`Created the playlist "${p.title}"`);
  }
  writeJson(FILE, f);
  return p;
};

export const playlistsFor = async (ep: EpisodeFile, which: 'long' | 'short'): Promise<{id: string; title: string}[]> => {
  const got =
    which === 'short'
      ? [await ensure((f) => f.shorts)]
      : [await ensure((f) => f.modes[ep.mode ?? 'classic']), await ensure((f) => f.categories[topic(ep.format).category ?? ''])];
  return got.filter((p): p is P & {id: string} => !!p?.id).map((p) => ({id: p.id, title: p.title}));
};

export const playlistUrl = (id: string) => `https://www.youtube.com/playlist?list=${id}`;
