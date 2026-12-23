// Renders thumbnail alternatives for episodes, for choosing a new look before
// the real thumbnails change. For each episode: every variant in
// src/scenes/ThumbnailLab.tsx as a PNG in episodes/<id>/review/thumb-lab/,
// and sheet.png with all of them side by side and at feed size. Photos get
// their subject cut out once (scripts/cutout.swift, macOS Vision), cached in
// assets/cutouts/.
//   npx tsx scripts/thumb-lab.ts <episode id> [...]
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {renderStill, selectComposition} from '@remotion/renderer';
import type {Box, LabCast, LabSubject} from '../src/episode/thumbs';
import {LAB_VARIANTS} from '../src/episode/thumbs';
import type {Question} from '../src/episode/types';
import {episodeDir, EpisodeFile, hasPool, loadEpisode, pool} from './lib/data';
import {bundleFor, cleanup} from './lib/render';
import {CACHE, readJson, ROOT} from './lib/util';

const SWIFT = path.join(ROOT, 'scripts', 'cutout.swift');
const BIN = path.join(CACHE, 'bin', 'cutout');
const VIEWER = path.join(os.homedir(), 'Documents', 'Claude viewer', 'Quickplay', 'thumb-lab');

const ensureBin = () => {
  if (fs.existsSync(BIN) && fs.statSync(BIN).mtimeMs > fs.statSync(SWIFT).mtimeMs) return;
  fs.mkdirSync(path.dirname(BIN), {recursive: true});
  console.log('compiling scripts/cutout.swift...');
  execFileSync('swiftc', ['-O', SWIFT, '-o', BIN], {stdio: 'inherit'});
};

type CutInfo = {w: number; h: number; face: Box | null; photo: {w: number; h: number; subject: Box; face: Box | null}};

// The photo's subject as a cutout, made once and cached next to the photo.
const cutInfo = (ep: EpisodeFile, q: Question): CutInfo | null => {
  if (q.media.kind !== 'image') return null;
  const assets = path.join(episodeDir(ep.id), 'assets');
  const png = path.join(assets, 'cutouts', `${q.id}.png`);
  const json = png.replace(/\.png$/, '.json');
  if (!fs.existsSync(json)) {
    fs.mkdirSync(path.dirname(png), {recursive: true});
    const r = spawnSync(BIN, [path.join(assets, q.media.src.replace(/^ep\//, '')), png], {encoding: 'utf8'});
    if (r.status !== 0) {
      console.log(`  ${q.answer}: no cutout (${r.stderr.trim()})`);
      fs.writeFileSync(json, 'null');
      return null;
    }
    fs.writeFileSync(json, r.stdout.trim());
  }
  return readJson<CutInfo | null>(json);
};

// Screenshots: where the eye goes first in the hardest one, cached likewise.
const focusOf = (ep: EpisodeFile, q: Question): Box | null => {
  if (q.media.kind !== 'screens') return null;
  const assets = path.join(episodeDir(ep.id), 'assets');
  const json = path.join(assets, 'cutouts', `${q.id}-focus.json`);
  if (!fs.existsSync(json)) {
    fs.mkdirSync(path.dirname(json), {recursive: true});
    const r = spawnSync(BIN, ['--salient', path.join(assets, q.media.srcs[0].replace(/^ep\//, ''))], {encoding: 'utf8'});
    fs.writeFileSync(json, r.status === 0 ? r.stdout.trim() : '{"box": null}');
  }
  return readJson<{box: Box | null}>(json).box;
};

const subject = (ep: EpisodeFile, q: Question): LabSubject => {
  const base: LabSubject = {id: q.id, answer: q.answer, level: q.level, media: q.media};
  if (q.media.kind === 'screens') return {...base, focus: focusOf(ep, q)};
  const info = cutInfo(ep, q);
  if (!info) return base;
  const bleeds = info.photo.subject.y + info.photo.subject.h > 0.97;
  return {...base, cut: {src: `ep/cutouts/${q.id}.png`, w: info.w, h: info.h, face: info.face, bleeds}, face: info.photo.face, photo: {w: info.photo.w, h: info.photo.h}};
};

// A head-and-shoulders cutout: the face near the top middle and big enough.
// Raised arms and props make odd silhouettes and crowded stickers.
const clean = (s: LabSubject) => {
  const f = s.cut?.face;
  return !!f && f.x + f.w / 2 > 0.25 && f.x + f.w / 2 < 0.75 && f.y < 0.35 && f.w > 0.15;
};

// Who goes on the thumbnail: the best-known items (most Wikipedia views) as
// the hook, and an impossible one as the mystery. Photos need a face Vision
// can find.
const castFor = (ep: EpisodeFile): LabCast => {
  const views = new Map((hasPool(ep.format) ? pool(ep.format) : []).map((p) => [p.id, p.views ?? 0]));
  const byViews = (qs: Question[]) => [...qs].sort((a, b) => (views.get(b.id) ?? 0) - (views.get(a.id) ?? 0));
  const known = byViews(ep.questions.filter((q) => q.level === 'easy' || q.level === 'medium'));
  const hard = byViews(ep.questions.filter((q) => q.level === 'impossible'));
  const kind = ep.questions[0].media.kind;

  if (kind === 'image') {
    // Stickers and silhouettes need clean cutouts; bubbles only need a face.
    const all = known.slice(0, 12).map((q) => subject(ep, q));
    const neat = all.filter(clean);
    const hero = neat[0] ?? all.find((s) => s.cut?.face) ?? all[0];
    const second = neat.find((s) => s !== hero);
    const extras = all
      .filter((s) => s !== hero && s !== second && s.cut?.face)
      .sort((a, b) => Number(clean(b)) - Number(clean(a)))
      .slice(0, 2);
    const mystery = hard.map((q) => subject(ep, q)).find(clean);
    return {hero, second, extras, mystery};
  }
  if (kind === 'emoji') {
    const three = (q: Question) => q.media.kind === 'emoji' && q.media.srcs.length >= 3;
    const pick = (qs: Question[]) => qs.find(three) ?? qs[0];
    const hero = pick(known.filter((q) => q.level === 'easy'));
    const rest = known.filter((q) => q.id !== hero.id);
    const second = pick(rest);
    const extras = rest.filter((q) => q.id !== second.id && three(q)).slice(0, 2);
    return {hero: subject(ep, hero), second: subject(ep, second), mystery: subject(ep, pick(hard)), extras: extras.map((q) => subject(ep, q))};
  }
  // Screenshots: no view counts, so the episode's own teaser order.
  const teaser = ep.teaser.map((i) => ep.questions[i]);
  const easy = ep.questions.filter((q) => q.level === 'easy');
  const order = [...easy.slice(0, 1), ...teaser, ...easy.slice(1)].filter((q, i, a) => a.findIndex((x) => x.id === q.id) === i);
  return {hero: subject(ep, order[0]), second: subject(ep, order[1]), extras: order.slice(2, 4).map((q) => subject(ep, q)), mystery: subject(ep, hard[hard.length - 1] ?? order[4])};
};

const ids = process.argv.slice(2);
if (!ids.length) {
  console.log('usage: npx tsx scripts/thumb-lab.ts <episode id> [...]');
  process.exit(2);
}
ensureBin();
for (const id of ids) {
  const ep = loadEpisode(id);
  const cast = castFor(ep);
  const kind = cast.hero.media.kind as keyof typeof LAB_VARIANTS;
  const variants = LAB_VARIANTS[kind] ?? LAB_VARIANTS.image;
  console.log(`${id}: hero ${cast.hero.answer}, second ${cast.second?.answer ?? '-'}, extras ${cast.extras.map((s) => s.answer).join(', ') || '-'}, mystery ${cast.mystery?.answer ?? '-'}`);
  const serveUrl = await bundleFor(ep);
  const out = path.join(episodeDir(id), 'review', 'thumb-lab');
  fs.rmSync(out, {recursive: true, force: true});
  fs.mkdirSync(out, {recursive: true});
  const files: string[] = [];
  for (const [i, variant] of variants.entries()) {
    const inputProps = {ep, cast, variant};
    const composition = await selectComposition({serveUrl, id: 'ThumbLab', inputProps});
    const file = path.join(out, `${String.fromCharCode(97 + i)}-${variant}.png`);
    await renderStill({composition, serveUrl, inputProps, output: file});
    files.push(file);
  }
  const sheetProps = {ep, cast, variants};
  const sheet = await selectComposition({serveUrl, id: 'ThumbLabSheet', inputProps: sheetProps});
  const sheetFile = path.join(out, 'sheet.png');
  await renderStill({composition: sheet, serveUrl, inputProps: sheetProps, output: sheetFile});
  files.push(sheetFile);
  cleanup(ep);
  const view = path.join(VIEWER, id);
  fs.rmSync(view, {recursive: true, force: true});
  fs.mkdirSync(view, {recursive: true});
  for (const f of files) fs.copyFileSync(f, path.join(view, path.basename(f)));
  console.log(`  ${out}/{${files.map((f) => path.basename(f, '.png')).join(',')}}.png`);
}
