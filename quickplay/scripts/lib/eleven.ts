// The paid host: ElevenLabs' v4 Turbo, over their dialogue websocket (the only
// way that model is served). Used when a key is saved, and only within the
// plan's included characters: this never runs up an extra charge.
//
// The key lives outside the repo, in ~/.config/quickplay/elevenlabs.key,
// written by qp voice-key.
import fs from 'node:fs';
import path from 'node:path';
import {CONFIG} from './youtube';

const API = process.env.QUICKPLAY_ELEVEN ?? 'https://api.elevenlabs.io';
const KEY = path.join(CONFIG, 'elevenlabs.key');

// rate: credits a character costs on this plan, measured (see measure).
export type Paid = {model: string; voice: string | null; name?: string; stability: number; similarity: number; rate?: number};
export class ElevenError extends Error {}

export const loadKey = () => (fs.existsSync(KEY) ? fs.readFileSync(KEY, 'utf8').trim() || null : null);
export const saveKey = (key: string) => {
  fs.mkdirSync(CONFIG, {recursive: true, mode: 0o700});
  fs.writeFileSync(KEY, key + '\n', {mode: 0o600});
  fs.chmodSync(KEY, 0o600);
};

const get = async <T>(key: string, what: string, endpoint: string): Promise<T> => {
  const res = await fetch(`${API}${endpoint}`, {headers: {'xi-api-key': key}, signal: AbortSignal.timeout(30_000)}).catch((e) => {
    throw new ElevenError(`can't reach ElevenLabs (${(e as Error).message})`);
  });
  if (res.ok) return (await res.json()) as T;
  const body = await res.text();
  const said = /"message"\s*:\s*"([^"]+)"/.exec(body)?.[1] ?? body.slice(0, 200);
  if (/missing_permissions/.test(body)) throw new ElevenError(`the key isn't allowed to ${what}. In ElevenLabs, edit the key and turn that on. (${said})`);
  if (res.status === 401) throw new ElevenError(`ElevenLabs doesn't accept the key (${said})`);
  throw new ElevenError(`ElevenLabs, ${what}: ${res.status} ${said}`);
};

// An instrumental track, as MP3. 128 kbps: the Starter plan doesn't include the
// higher quality downloads. Never retried by itself, since a request that
// failed on the way back may have been charged.
export const composeMusic = async (key: string, model: string, prompt: string, seconds: number): Promise<Buffer> => {
  const res = await fetch(`${API}/v1/music?output_format=mp3_48000_128`, {
    method: 'POST',
    headers: {'xi-api-key': key, 'content-type': 'application/json'},
    body: JSON.stringify({prompt, model_id: model, music_length_ms: seconds * 1000, force_instrumental: true}),
    signal: AbortSignal.timeout(5 * 60_000),
  }).catch((e) => {
    throw new ElevenError(`making the music failed (${(e as Error).message}). Check the credits before trying again.`);
  });
  if (!res.ok) {
    const body = await res.text();
    const said = /"message"\s*:\s*"([^"]+)"/.exec(body)?.[1] ?? body.slice(0, 300);
    if (/missing_permissions/.test(body)) throw new ElevenError(`the key isn't allowed to make music. In ElevenLabs, edit the key and turn on Music Generation. (${said})`);
    throw new ElevenError(`ElevenLabs, music: ${res.status} ${said}`);
  }
  return Buffer.from(await res.arrayBuffer());
};

// What the plan includes and what's left of it, in credits.
export type Plan = {tier: string; left: number; limit: number; resets?: Date};
export const plan = async (key: string): Promise<Plan> => {
  const s = await get<{tier: string; character_count: number; character_limit: number; next_character_count_reset_unix?: number}>(key, 'read the account (User: read)', '/v1/user/subscription');
  return {tier: s.tier, left: Math.max(0, s.character_limit - s.character_count), limit: s.character_limit, ...(s.next_character_count_reset_unix ? {resets: new Date(s.next_character_count_reset_unix * 1000)} : {})};
};

// ElevenLabs' pages disagree on what a character costs. The pricing page says
// half a credit on Turbo, so 60,000 characters on Starter's 30,000 credits. The
// API page says Starter includes 150,000, at a "plan-specific rate" it doesn't
// give. So the rate is measured from what the plan was really charged, and
// until there's a measurement it's the dearer of the two.
export const creditsFor = (p: Paid, characters: number) => Math.ceil(characters * (p.rate ?? (/turbo|flash|conversational/.test(p.model) ? 0.5 : 1)));

let sent = 0; // characters recorded by this process
// The cheapest rate their pages allow (150,000 characters on 30,000 credits).
// Anything lower means some of the charges hadn't arrived yet.
const FLOOR = 0.2;
export const measure = async <T>(key: string, record: () => Promise<T>): Promise<{result: T; before: Plan; after: Plan; rate?: number}> => {
  const before = await plan(key);
  const from = sent;
  const result = await record();
  const characters = sent - from;
  // Charges arrive in pieces, up to a minute behind the recording (the first
  // run read a sixth of them). Wait until the count has stood still a while.
  let after = await plan(key);
  for (let still = 0, i = 0; characters && still < 4 && i < 18; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const now = await plan(key);
    still = now.left === after.left && now.left < before.left ? still + 1 : 0;
    after = now;
  }
  const rate = characters ? Math.round(((before.left - after.left) / characters) * 1000) / 1000 : 0;
  // A few lines alone would measure the rounding.
  return {result, before, after, ...(characters >= 500 && rate >= FLOOR ? {rate} : {})};
};

// ---------- voices ----------

export type LibraryVoice = {voice_id: string; name: string; gender: string; age: string; accent: string; descriptive: string; use_case: string; notice_period?: number | null; rate?: number | null; fiat_rate?: number | null; live_moderation_enabled?: boolean; usage_character_count_1y: number};

// Voices that would suit a quiz host and won't be taken away: at least two
// years' notice, which ElevenLabs' own permanent voices have too. The default
// voices every tutorial uses stop working on 2026-12-31.
export const hostVoices = async (key: string, each = 2): Promise<LibraryVoice[]> => {
  const found = new Map<string, LibraryVoice>();
  for (const use of ['conversational', 'social_media', 'entertainment_tv']) {
    const q = new URLSearchParams({page_size: '60', language: 'en', accent: 'american', use_cases: use, min_notice_period_days: '730', sort: 'usage_character_count_1y'});
    const r = await get<{voices: LibraryVoice[]}>(key, 'read the voice library (Voices: read)', `/v1/shared-voices?${q}`);
    for (const v of r.voices) found.set(v.voice_id, v);
  }
  const fine = [...found.values()].filter((v) => (v.rate ?? 1) <= 1 && !v.fiat_rate && !v.live_moderation_enabled && v.age !== 'old').sort((a, b) => b.usage_character_count_1y - a.usage_character_count_1y);
  return ['male', 'female'].flatMap((g) => fine.filter((v) => v.gender === g).slice(0, each));
};

// ---------- speech ----------

const attempt = (key: string, p: Paid, text: string, seed: number) =>
  new Promise<Buffer>((resolve, reject) => {
    const q = new URLSearchParams({model_id: p.model, output_format: 'mp3_44100_128', language_code: 'en', seed: String(seed)});
    const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/v1/text-to-dialogue/stream-input?${q}`);
    const chunks: Buffer[] = [];
    let done = false;
    const end = (e?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      ws.close();
      if (e) reject(e);
      else if (!chunks.length) reject(new ElevenError('ElevenLabs sent no audio'));
      else resolve(Buffer.concat(chunks));
    };
    const timer = setTimeout(() => end(new Error('no answer for 60 seconds')), 60_000);
    ws.onopen = () => {
      ws.send(JSON.stringify({voices: [p.voice], xi_api_key: key, voice_settings: {stability: p.stability, similarity: p.similarity}}));
      ws.send(JSON.stringify({inputs: [{text, voice_id: p.voice, new_turn: false}]}));
      ws.send(JSON.stringify({close_socket: true}));
    };
    ws.onmessage = (m) => {
      const msg = JSON.parse(String(m.data)) as {audio?: string; is_final?: boolean; isFinal?: boolean; error?: unknown; message?: string; code?: unknown};
      if (msg.error) return end(new ElevenError(`ElevenLabs: ${msg.message ?? JSON.stringify(msg.error)}`));
      if (msg.audio) chunks.push(Buffer.from(msg.audio, 'base64'));
      if (msg.is_final ?? msg.isFinal) end();
    };
    ws.onerror = () => end(new Error('the connection failed'));
    // A refusal (bad key, no credits) arrives as a close with a reason.
    ws.onclose = (c) => end(c.reason && !chunks.length ? new ElevenError(`ElevenLabs: ${c.reason}`) : c.code === 1000 || chunks.length ? undefined : new Error(`the connection closed (${c.code})`));
  });

// One take of one line, as MP3. Network trouble gets two more tries; an
// answer from ElevenLabs (an ElevenError) is final.
export const say = async (key: string, p: Paid, text: string, seed: number): Promise<Buffer> => {
  for (let i = 0; ; i++) {
    try {
      const mp3 = await attempt(key, p, text, seed);
      sent += text.length;
      return mp3;
    } catch (e) {
      if (e instanceof ElevenError) throw e;
      if (i >= 2) throw new ElevenError(`ElevenLabs can't be reached: ${(e as Error).message}`);
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
};
