// The host (qp voice): records every line of the script and spreads the
// leftover time so the long video lands near nine minutes.
import {spawnSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {FPS, HALF_BAR, longTimeline} from '../../src/episode/timeline';
import {said, shown} from '../../src/episode/captions';
import type {VoiceLine} from '../../src/episode/types';
import {episodeDir, EpisodeFile} from './data';
import {creditsFor, ElevenError, hostVoices, LibraryVoice, loadKey, measure, Paid, Plan, plan, say} from './eleven';
import {script} from './narration';
import {spellNumbers} from './numbers';
import {CACHE, DATA, fail, readJson, ROOT, writeJson} from './util';

type VoiceConfig = {paid: Paid; model: string; voice: string; takes: number; say: Record<string, string>};
const config = () => readJson<VoiceConfig>(path.join(DATA, 'voice.json'));
const PY = path.join(ROOT, '.venv', 'bin', 'python');
const VCACHE = path.join(CACHE, 'voice');
export const voiceReady = () => fs.existsSync(PY) && spawnSync(PY, ['-c', 'import importlib.util as u,sys;sys.exit(0 if u.find_spec("mlx_audio") and u.find_spec("mlx_whisper") else 1)']).status === 0;
const freeLabel = (c: VoiceConfig) => `${c.model}:${c.voice}`;
const paidLabel = (c: VoiceConfig) => `${c.paid.model}:${c.paid.voice}`;

// As it's read out: respelled names (whole words, longest first), numbers in words.
const spoken = (text: string, c: VoiceConfig) =>
  spellNumbers(
    Object.entries(c.say)
      .sort((a, b) => b[0].length - a[0].length)
      .reduce((t, [from, to]) => t.replace(new RegExp(`(?<![\\p{L}])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'gu'), to), said(text)),
  );

export const TARGET = 540; // seconds: nine minutes, unless the episode says otherwise
export const targetOf = (ep: EpisodeFile) => ep.target ?? TARGET;

// Extra half bars that bring the long video up to the target, at most three
// for every two answers: more than that and the quiz drags.
export const fitPace = (ep: EpisodeFile) => {
  const base = longTimeline({...ep, pace: 0}).duration;
  const room = Math.floor((targetOf(ep) * FPS - base) / HALF_BAR);
  return Math.max(0, Math.min(Math.round(ep.questions.length * (ep.mode === 'speed' ? 0.5 : 1.5)), room));
};

export const stale = (ep: EpisodeFile) => {
  if (!ep.voice) return ['the narration is missing'];
  if (ep.voice.name === 'none') return [];
  if (![freeLabel(config()), paidLabel(config())].includes(ep.voice.name)) return ['the narration was recorded with another voice'];
  const want = script(ep);
  const lines = ep.voice.lines;
  const out = Object.keys(want).filter((k) => lines[k]?.text !== want[k]);
  return out.length ? [`${out.length} narration lines don't match the episode (${out.slice(0, 4).join(', ')})`] : [];
};

type Take = {seconds: number; turn: number | null; show?: string; words?: [string, number][]; heard: string; match: number; take: number; moves?: number};
type Line = {text: string; show?: string; out: string; files?: string[]};

// Runs scripts/narrate.py: records lines with the free voice, or levels,
// trims and checks takes that already exist.
const studio = (c: VoiceConfig, lines: Line[]) => {
  const job = JSON.stringify({model: c.model, voice: c.voice, takes: c.takes, lines});
  const r = spawnSync(PY, [path.join(ROOT, 'scripts', 'narrate.py')], {input: job, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 40 * 60_000});
  if (r.status !== 0) fail(`the host failed: ${r.stderr.trim().split('\n').slice(-4).join('\n')}`);
};

const side = (wav: string) => wav.replace(/\.wav$/, '.json');
const keyOf = (label: string, text: string) => crypto.createHash('sha1').update(`${label}|${text}`).digest('hex').slice(0, 16);

const savePaid = (change: Partial<Paid>) => {
  const file = path.join(DATA, 'voice.json');
  const c = readJson<VoiceConfig>(file);
  c.paid = {...c.paid, ...change};
  writeJson(file, c);
};

// An episode is about 3,800 characters, and some lines need a second take.
const RETAKES = 1.15;
export const episodesAMonth = (p: Plan) => Math.floor(p.limit / (creditsFor(config().paid, 3800) * RETAKES));

// What the host still needs before the plan refills: an episode a day.
export const narrationAhead = (p: Plan) => Math.ceil((p.resets ? Math.max(0, p.resets.getTime() - Date.now()) / 86_400_000 : 31) * creditsFor(config().paid, 3800) * RETAKES);

const rawTake = (label: string, l: Line, n: number) => path.join(VCACHE, 'raw', `${keyOf(label, l.text)}-${n}.mp3`);

// Records lines with the paid voice. Raw takes are kept, so nothing is ever
// paid for twice. A line that doesn't transcribe as written gets one more take.
const recordPaid = async (key: string, c: VoiceConfig, label: string, lines: Line[]) => {
  const raw = (l: Line, n: number) => rawTake(label, l, n);
  const take = async (l: Line, n: number) => {
    if (fs.existsSync(raw(l, n))) return;
    const mp3 = await say(key, c.paid, l.text, 11 + n * 17);
    fs.mkdirSync(path.dirname(raw(l, n)), {recursive: true});
    fs.writeFileSync(raw(l, n), mp3);
  };
  for (const l of lines) await take(l, 1);
  studio(c, lines.map((l) => ({...l, files: [raw(l, 1)]})));
  const again = lines.filter((l) => readJson<Take>(side(l.out)).match < 0.8);
  for (const l of again) await take(l, 2);
  if (again.length) studio(c, again.map((l) => ({...l, files: [raw(l, 1), raw(l, 2)]})));
};

export const speak = async (ep: EpisodeFile, opts: {silent?: boolean; free?: boolean} = {}) => {
  if (opts.silent) {
    ep.voice = {name: 'none', lines: {}};
    ep.pace = fitPace(ep);
    console.log('No host for this episode.');
    return;
  }
  if (!voiceReady()) fail('The voice model is not installed in .venv (see CLAUDE.md). Pass --silent to make the episode without a host.');
  const c = config();
  const want = script(ep);
  const texts = [...new Set(Object.values(want))];
  const wav = (label: string, text: string) => path.join(VCACHE, `${keyOf(label === freeLabel(c) ? `${label}|${c.takes}` : label, spoken(text, c))}.wav`);
  // A take from before captions has no word times: it's listened to again, not recorded again.
  const done = (file: string, t: string) => fs.existsSync(file) && readJson<Take>(file).show === shown(t);
  const missing = (label: string) => texts.filter((t) => !done(side(wav(label, t)), t));
  const linesFor = (label: string): Line[] => missing(label).map((t) => ({text: spoken(t, c), show: shown(t), out: wav(label, t)}));
  fs.mkdirSync(VCACHE, {recursive: true});

  // One voice for the whole episode: the paid one if all of it fits in what
  // the plan has left, otherwise the free one.
  let label = freeLabel(c);
  const key = opts.free ? null : loadKey();
  if (key) {
    try {
      if (!c.paid.voice) throw new ElevenError('no voice picked yet; run qp voice-key again');
      const todo = linesFor(paidLabel(c));
      if (todo.length) {
        const now = await plan(key);
        const buy = todo.filter((l) => !fs.existsSync(rawTake(paidLabel(c), l, 1)));
        const need = Math.ceil(creditsFor(c.paid, buy.reduce((n, l) => n + l.text.length, 0)) * RETAKES);
        if (now.left < need) throw new ElevenError(`the ${now.tier} plan has ${now.left} credits left and this episode needs about ${need}${now.resets ? `; it refills on ${now.resets.toLocaleDateString('en-CA')}` : ''}`);
        console.log(`Recording ${buy.length} new lines${todo.length > buy.length ? ` and timing ${todo.length - buy.length} more` : ''} with ${c.paid.name ?? c.paid.voice} (ElevenLabs)...`);
        const {before, after, rate} = await measure(key, () => recordPaid(key, c, paidLabel(c), todo));
        if (rate) savePaid({rate});
        console.log(`Used ${before.left - after.left} credits, ${after.left} of ${after.limit} left${after.resets ? ` until ${after.resets.toLocaleDateString('en-CA')}` : ''}.`);
      }
      label = paidLabel(c);
    } catch (e) {
      if (!(e instanceof ElevenError)) throw e;
      console.log(`PAID VOICE not used, so this episode has the free one: ${e.message}`);
    }
  }
  const fresh = missing(label);
  if (fresh.length) {
    console.log(`Recording ${fresh.length} new lines, ${c.takes} takes each...`);
    studio(c, linesFor(label));
  }

  const dir = path.join(episodeDir(ep.id), 'assets', 'voice');
  fs.rmSync(dir, {recursive: true, force: true});
  fs.mkdirSync(dir, {recursive: true});
  const lines: Record<string, VoiceLine> = {};
  for (const [k, text] of Object.entries(want)) {
    const file = wav(label, text);
    fs.copyFileSync(file, path.join(dir, path.basename(file)));
    const t = readJson<Take>(side(file));
    lines[k] = {src: `ep/voice/${path.basename(file)}`, frames: Math.ceil(t.seconds * FPS), text, ...(t.turn ? {turn: Math.round(t.turn * FPS)} : {}), words: (t.words ?? []).map(([w, s]) => [w, Math.round(s * FPS)])};
  }
  ep.voice = {name: label, lines};
  ep.pace = fitPace(ep);

  // The best take still didn't transcribe as written. Names are often only
  // spelled differently, so this is a list to look at, not a failure.
  const odd = texts.map((t) => ({t, i: readJson<Take>(side(wav(label, t)))})).filter((x) => x.i.match < 0.72);
  if (odd.length) {
    console.log(`\nThese came back different when listened to. Most are only spelled differently, but if one looks said wrong, set "say" on the question (a plain respelling) or reword the line, and run qp voice again:`);
    odd.forEach((o) => console.log(`  "${o.t}" heard as "${o.i.heard}"`));
  }
};

// ---------- choosing the paid voice ----------

const AUDITIONS = path.join(DATA, 'voice-auditions');
const PASSAGE =
  "Thirty-six logos. And I've zoomed in way too far on every single one. Puma. So, the founder had a brother. They fell out, and the brother went off and started Adidas. Google. Come on, that was a gift. Okay, it's a butterfly. But whose butterfly? So prove me wrong. What'd you get? Tell me in the comments.";
export type Audition = {n: number; id: string; name: string; about: string; file: string; match: number; moves: number};
export const auditions = () => (fs.existsSync(path.join(AUDITIONS, 'list.json')) ? readJson<Audition[]>(path.join(AUDITIONS, 'list.json')) : []);

export const pickVoice = (a: Audition) => savePaid({voice: a.id, name: a.name});

// The same passage in four voices, and the liveliest clear one picked to start
// with. About 1,300 characters, which is also enough to measure what the plan
// charges for one.
export const audition = async (key: string): Promise<{list: Audition[]; plan: Plan}> => {
  const c = config();
  const voices: LibraryVoice[] = await hostVoices(key);
  if (!voices.length) throw new ElevenError('the voice library returned no voices that fit');
  fs.mkdirSync(AUDITIONS, {recursive: true});
  const out: Audition[] = [];
  const {after, rate} = await measure(key, async () => {
    for (const [i, v] of voices.entries()) {
      const file = path.join(AUDITIONS, `${i + 1}-${v.name.split(/\s+[-–]\s+/)[0].replace(/[^A-Za-z0-9]+/g, '-')}.wav`);
      await recordPaid(key, {...c, paid: {...c.paid, voice: v.voice_id}}, `${c.paid.model}:${v.voice_id}`, [{text: PASSAGE, out: file}]);
      const t = readJson<Take>(side(file));
      out.push({n: i + 1, id: v.voice_id, name: v.name, about: [v.gender, v.age, v.descriptive].filter(Boolean).join(', ').replace(/_/g, ' '), file, match: t.match, moves: t.moves ?? 0});
    }
  });
  if (rate) savePaid({rate});
  writeJson(path.join(AUDITIONS, 'list.json'), out);
  pickVoice([...out].sort((a, b) => Number(b.match > 0.9) - Number(a.match > 0.9) || b.moves - a.moves)[0]);
  return {list: out, plan: after};
};
