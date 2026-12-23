// Every upload that plays a song clip, tagged so they can all be made private
// before the channel applies for the Partner Program. data/song-clips.json is
// rewritten after each upload; nothing changes on YouTube until a person runs
// qp song-clips --make-private.
import fs from 'node:fs';
import path from 'node:path';
import {loadEpisode} from './data';
import {longHasSongs, shortHasSongs} from './modes';
import {loadPublished} from './upload';
import {DATA, EPISODES, writeJson} from './util';

export type SongVideo = {id: string; url: string; episode: string; kind: string; live: string};

export const songVideos = (): SongVideo[] => {
  const out: SongVideo[] = [];
  const dirs = fs.existsSync(EPISODES) ? fs.readdirSync(EPISODES).filter((d) => fs.existsSync(path.join(EPISODES, d, 'episode.json'))).sort() : [];
  for (const d of dirs) {
    const ep = loadEpisode(d);
    const pub = loadPublished(d);
    const add = (kind: string, v?: {id?: string; url?: string; publishAt?: string; uploadedAt?: string}) => v?.id && out.push({id: v.id, url: v.url ?? '', episode: d, kind, live: v.publishAt ?? v.uploadedAt ?? ''});
    if (longHasSongs(ep)) add('long', pub.long);
    if (ep.short && shortHasSongs(ep)) add('short', pub.short);
    for (const s of ep.shorts ?? []) if (shortHasSongs(ep, s)) add(s.kind, pub.shorts?.[s.kind]);
  }
  return out;
};

export const tagSongs = () => {
  const videos = songVideos();
  writeJson(path.join(DATA, 'song-clips.json'), {
    note: 'Uploads that play song clips. Make them private before applying for the Partner Program: npx tsx scripts/qp.ts song-clips --make-private. Rewritten after every upload.',
    videos,
  });
  return videos;
};
