// The channel's music: a few tracks made once with Eleven Music
// (data/soundtrack.json) and laid under every video by scripts/bed.py.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {composeMusic, loadKey, Plan, plan} from './eleven';
import {DATA, fail, PUBLIC, readJson, ROOT, rng, writeJson} from './util';

type Made = {bpm: number; bars: number; seconds: number; from: number; join: number; levels: number[]; key: string; moved: number; now: string};
export type SetTrack = {name: string; prompt: string; made?: Made & {at: string; credits: number}};
type Soundtrack = {note: string; model: string; seconds: number; tracks: SetTrack[]};

const A_MINUTE = 750; // credits, as charged on 2026-12-16
const FILE = path.join(DATA, 'soundtrack.json');
const BEDS = path.join(PUBLIC, 'audio', 'beds');
const PY = path.join(ROOT, '.venv', 'bin', 'python');
export const bedFile = (name: string) => path.join(BEDS, `${name}.wav`);
const rawFile = (name: string) => path.join(BEDS, 'source', `${name}.mp3`);

export const soundtrack = () => readJson<Soundtrack>(FILE);
const ready = () => (fs.existsSync(FILE) ? soundtrack().tracks.filter((t) => t.made && fs.existsSync(bedFile(t.name))) : []);
export const hasSoundtrack = () => ready().length > 0;

export const bed = <T>(job: Record<string, unknown>): T => {
  const r = spawnSync(PY, [path.join(ROOT, 'scripts', 'bed.py')], {input: JSON.stringify(job), encoding: 'utf8', maxBuffer: 1 << 24, timeout: 10 * 60_000});
  if (r.status !== 0) fail(`the music failed: ${r.stderr.trim().split('\n').slice(-5).join('\n')}`);
  return JSON.parse(r.stdout.trim().split('\n').pop()!) as T;
};

// Which track plays where. Each level of a long video gets the next one, and
// each of the day's Shorts its own, starting from another one every episode.
export const trackFor = (seed: string, i: number) => {
  const all = ready();
  return all[(Math.floor(rng(`${seed}:music`)() * all.length) + i) % all.length].name;
};

// Records the tracks that don't exist yet. One that does is never made again.
export const makeSoundtrack = async (narration: (p: Plan) => number, only?: string) => {
  const key = loadKey() ?? fail('no ElevenLabs key saved; run qp voice-key first');
  const set = soundtrack();
  for (const t of set.tracks.filter((x) => !only || x.name === only)) {
    if (!fs.existsSync(rawFile(t.name))) {
      const before = await plan(key);
      const cost = Math.ceil((set.seconds / 60) * A_MINUTE);
      const spare = before.left - narration(before);
      if (spare < cost) fail(`${t.name} would cost about ${cost} credits, and the host needs all but ${Math.max(0, spare)} of the ${before.left} left until ${before.resets?.toLocaleDateString('en-CA')}`);
      console.log(`Making ${t.name} (${set.seconds} s, about ${cost} credits)...`);
      const mp3 = await composeMusic(key, set.model, t.prompt, set.seconds);
      fs.mkdirSync(path.dirname(rawFile(t.name)), {recursive: true});
      fs.writeFileSync(rawFile(t.name), mp3);
    }
    if (!t.made || !fs.existsSync(bedFile(t.name))) {
      const made = bed<Made>({do: 'loop', in: rawFile(t.name), out: bedFile(t.name)});
      t.made = {...made, at: new Date().toISOString(), credits: Math.ceil((set.seconds / 60) * A_MINUTE)};
      writeJson(FILE, set);
    }
  }
};
