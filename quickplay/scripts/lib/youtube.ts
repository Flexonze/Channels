// YouTube Data API v3 over plain fetch: OAuth for a desktop client, resumable
// uploads, thumbnails, comments. No SDK, so nothing to keep in sync.
//
// Credentials live outside the repo, in ~/.config/quickplay/ (or
// $QUICKPLAY_CONFIG): client_secret.json is the OAuth client downloaded from
// Google Cloud, token.json is written by `qp auth`.
import {execFile} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

export const CONFIG = process.env.QUICKPLAY_CONFIG ?? path.join(os.homedir(), '.config', 'quickplay');
const TOKEN = path.join(CONFIG, 'token.json');
const API = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/yt-analytics.readonly', // qp stats
];

type Client = {client_id: string; client_secret: string};
type Saved = {refresh_token: string; scope: string; channel?: {id: string; title: string}; savedAt: string};
export type Channel = {id: string; title: string; handle?: string};

export class YtError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string,
  ) {
    super(message);
  }
}

// What to do about the errors a person can fix.
const HINTS: Record<string, string> = {
  accessNotConfigured: 'Enable "YouTube Data API v3" for the Cloud project: https://console.cloud.google.com/apis/library/youtube.googleapis.com',
  SERVICE_DISABLED: 'Enable "YouTube Data API v3" for the Cloud project: https://console.cloud.google.com/apis/library/youtube.googleapis.com',
  quotaExceeded: 'Daily API quota used up. It resets at midnight Pacific time.',
  uploadLimitExceeded: 'Daily upload limit reached. It resets at midnight Pacific time.',
  rateLimitExceeded: 'Too many requests in a short time. Wait a few minutes and run it again.',
  youtubeSignupRequired: 'The Google account you signed in with has no YouTube channel. Run qp auth again and pick the channel.',
  invalid_grant: 'The saved login expired or was revoked. Run `npx tsx scripts/qp.ts auth` again. If the app is still in Testing, publish it (Google Auth Platform > Audience > Publish app), or the login expires every 7 days.',
  insufficientPermissions: 'The login is missing a permission. Run `npx tsx scripts/qp.ts auth` again and tick every box on the consent screen.',
  forbidden: 'YouTube refused this request.',
};
export const hint = (e: unknown) => (e instanceof YtError ? HINTS[e.reason] : undefined);

const ytError = async (res: Response, what: string) => {
  const text = await res.text();
  let reason = `http${res.status}`;
  let message = text.slice(0, 500);
  try {
    const j = JSON.parse(text);
    if (typeof j.error === 'string') {
      reason = j.error; // OAuth endpoint: {error, error_description}
      message = j.error_description ?? j.error;
    } else if (j.error) {
      reason = j.error.errors?.[0]?.reason ?? j.error.details?.find((d: {reason?: string}) => d.reason)?.reason ?? j.error.status ?? reason;
      message = j.error.message ?? message;
    }
  } catch {
    // not JSON, keep the raw text
  }
  return new YtError(res.status, reason, `${what}: ${res.status} ${reason}: ${message}`);
};

// ---------- credentials ----------

const loadClient = (): Client => {
  const named = path.join(CONFIG, 'client_secret.json');
  const file = fs.existsSync(named)
    ? named
    : fs.existsSync(CONFIG)
      ? fs
          .readdirSync(CONFIG)
          .filter((f) => /^client_secret.*\.json$/.test(f))
          .map((f) => path.join(CONFIG, f))[0]
      : undefined;
  if (!file) {
    throw new YtError(
      0,
      'noClient',
      `No OAuth client file. In Google Cloud, open Google Auth Platform > Clients, create a "Desktop app" client, download its JSON and save it as ${named}`,
    );
  }
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  const c = j.installed ?? j.web;
  if (!c?.client_id || !c?.client_secret) throw new YtError(0, 'noClient', `${file} doesn't look like an OAuth client file (no client_id/client_secret)`);
  if (j.web) console.log('Note: this is a "Web application" client. A "Desktop app" client is the one that works with qp auth.');
  return {client_id: c.client_id, client_secret: c.client_secret};
};

const loadSaved = (): Saved => {
  if (!fs.existsSync(TOKEN)) throw new YtError(401, 'notSignedIn', 'Not signed in to YouTube yet. Run `npx tsx scripts/qp.ts auth` once.');
  return JSON.parse(fs.readFileSync(TOKEN, 'utf8')) as Saved;
};

const save = (s: Saved) => {
  fs.mkdirSync(CONFIG, {recursive: true, mode: 0o700});
  fs.writeFileSync(TOKEN, JSON.stringify(s, null, 2) + '\n', {mode: 0o600});
};

// ---------- sign in (once) ----------

// Opens the browser on Google's consent screen and catches the redirect on a
// loopback port, as Google recommends for desktop apps.
export const signIn = async (): Promise<Channel> => {
  const client = loadClient();
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');

  const server = http.createServer();
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const port = (server.address() as {port: number}).port;
  const redirect = `http://127.0.0.1:${port}`;
  const url =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: redirect,
      response_type: 'code',
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
    });

  const code = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Gave up waiting for the sign-in after 10 minutes. Run qp auth again.')), 10 * 60_000);
    server.on('request', (req, res) => {
      const q = new URL(req.url ?? '/', redirect).searchParams;
      if (!q.has('code') && !q.has('error')) {
        res.writeHead(404).end();
        return;
      }
      const okay = q.get('state') === state && q.get('code');
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
      res.end(
        `<body style="font:18px system-ui;padding:3em">${okay ? 'Quickplay is connected to YouTube. You can close this tab.' : `Sign-in failed: ${q.get('error') ?? 'state mismatch'}. Run qp auth again.`}</body>`,
      );
      clearTimeout(timer);
      if (okay) resolve(q.get('code')!);
      else reject(new Error(`Sign-in failed: ${q.get('error') ?? 'state mismatch'}`));
    });
    console.log(`Opening the Google sign-in page. If no browser opens, visit:\n\n${url}\n`);
    console.log('Pick the account or Brand Account that owns the channel, then allow every permission.');
    execFile('open', [url], () => undefined);
  }).finally(() => server.close());

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({...client, code, code_verifier: verifier, redirect_uri: redirect, grant_type: 'authorization_code'}),
  });
  if (!res.ok) throw await ytError(res, 'token exchange');
  const tok = (await res.json()) as {access_token: string; expires_in: number; refresh_token?: string; scope: string};
  if (!tok.refresh_token) throw new YtError(0, 'noRefreshToken', 'Google returned no refresh token. Remove the app at https://myaccount.google.com/permissions and run qp auth again.');
  if (!tok.scope.includes('youtube.upload')) throw new YtError(0, 'insufficientPermissions', 'Upload permission was not granted. Run qp auth again and tick every box on the consent screen.');
  if (!tok.scope.includes('yt-analytics.readonly')) console.log('Note: YouTube Analytics permission was not granted, so qp stats will only show public counts. Run qp auth again to add it.');

  access = {token: tok.access_token, expires: Date.now() + tok.expires_in * 1000};
  const saved: Saved = {refresh_token: tok.refresh_token, scope: tok.scope, savedAt: new Date().toISOString()};
  save(saved);
  const channel = await myChannel();
  save({...saved, channel});
  return channel;
};

// ---------- access tokens ----------

let access: {token: string; expires: number} | undefined;

export const token = async (): Promise<string> => {
  if (access && access.expires - Date.now() > 120_000) return access.token;
  const saved = loadSaved();
  const client = loadClient();
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({...client, refresh_token: saved.refresh_token, grant_type: 'refresh_token'}),
  });
  if (!res.ok) throw await ytError(res, 'refreshing the login');
  const tok = (await res.json()) as {access_token: string; expires_in: number};
  access = {token: tok.access_token, expires: Date.now() + tok.expires_in * 1000};
  return access.token;
};

const call = async <T>(method: string, endpoint: string, query: Record<string, string>, body?: unknown): Promise<T> => {
  const res = await fetch(`${API}/${endpoint}?${new URLSearchParams(query)}`, {
    method,
    headers: {authorization: `Bearer ${await token()}`, ...(body ? {'content-type': 'application/json'} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await ytError(res, `${method} ${endpoint}`);
  return (await res.json()) as T;
};

// ---------- channel ----------

export const myChannel = async (): Promise<Channel> => {
  const r = await call<{items?: {id: string; snippet: {title: string; customUrl?: string}}[]}>('GET', 'channels', {part: 'snippet', mine: 'true'});
  const c = r.items?.[0];
  if (!c) throw new YtError(403, 'youtubeSignupRequired', 'This Google account has no YouTube channel.');
  return {id: c.id, title: c.snippet.title, ...(c.snippet.customUrl ? {handle: c.snippet.customUrl} : {})};
};

export const subscriberCount = async () => {
  const r = await call<{items?: {statistics: {subscriberCount?: string}}[]}>('GET', 'channels', {part: 'statistics', mine: 'true'});
  return Number(r.items?.[0]?.statistics.subscriberCount ?? 0);
};

export const savedChannel = () => loadSaved().channel;

// Apps left in Testing on Google Auth Platform get logins that expire after 7
// days. There's no API to ask which mode the app is in, so warn by age.
export const loginAge = () => {
  const days = (Date.now() - Date.parse(loadSaved().savedAt)) / 86_400_000;
  const expires = new Date(Date.parse(loadSaved().savedAt) + 7 * 86_400_000);
  return {days, expires};
};

// The channel's latest uploads (private and scheduled ones included), newest first.
export const recentUploads = async (max = 50) => {
  const ch = await call<{items: {contentDetails: {relatedPlaylists: {uploads: string}}}[]}>('GET', 'channels', {part: 'contentDetails', mine: 'true'});
  const playlistId = ch.items[0].contentDetails.relatedPlaylists.uploads;
  try {
    const r = await call<{items: {snippet: {title: string; publishedAt: string; resourceId: {videoId: string}}}[]}>('GET', 'playlistItems', {
      part: 'snippet',
      playlistId,
      maxResults: String(max),
    });
    return r.items.map((i) => ({id: i.snippet.resourceId.videoId, title: i.snippet.title, uploadedAt: i.snippet.publishedAt}));
  } catch (e) {
    if (e instanceof YtError && e.status === 404) return []; // a channel with no uploads has no uploads playlist yet
    throw e;
  }
};

// ---------- uploads ----------

export type VideoMeta = {
  snippet: {title: string; description: string; tags: string[]; categoryId: string; defaultLanguage?: string; defaultAudioLanguage?: string};
  status: {privacyStatus: 'public' | 'unlisted' | 'private'; publishAt?: string; selfDeclaredMadeForKids: boolean; containsSyntheticMedia: boolean; embeddable: boolean; license: 'youtube'};
};
export type Video = {id: string; snippet?: {title: string}; status?: {uploadStatus?: string; privacyStatus?: string}};

// Starts a resumable upload session. The session URL stays valid for about a
// week, so callers save it and can pick the upload up after a crash.
export const startUpload = async (file: string, meta: VideoMeta): Promise<string> => {
  const size = fs.statSync(file).size;
  const res = await fetch(`${UPLOAD}/videos?${new URLSearchParams({uploadType: 'resumable', part: 'snippet,status', notifySubscribers: 'true'})}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${await token()}`,
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-length': String(size),
      'x-upload-content-type': 'video/mp4',
    },
    body: JSON.stringify(meta),
  });
  if (!res.ok) throw await ytError(res, 'starting the upload');
  const session = res.headers.get('location');
  if (!session) throw new Error('YouTube started an upload session but sent no session URL');
  return session;
};

const CHUNK = 16 * 1024 * 1024; // a multiple of 256 KiB, as the protocol requires
const RETRIES = 8;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const retriable = (status: number) => status >= 500 || status === 429;

// Sends the file to an upload session in chunks, resuming from whatever the
// server already has after any network error or 5xx. Resolves with the video
// resource. Rejects with status 404/410 when the session has expired.
export const sendFile = async (
  session: string,
  file: string,
  auth: () => Promise<string> = token,
  progress: (sent: number, total: number) => void = () => undefined,
): Promise<Video> => {
  const total = fs.statSync(file).size;
  const fd = await fs.promises.open(file, 'r');
  try {
    // Ask where the session is, so a rerun continues instead of starting over.
    let next = await committed(session, total, auth);
    if (typeof next !== 'number') return next;
    let failures = 0;
    while (true) {
      const end = Math.min(next + CHUNK, total);
      const buf = Buffer.alloc(end - next);
      await fd.read(buf, 0, buf.length, next);
      let res: Response | undefined;
      try {
        res = await fetch(session, {
          method: 'PUT',
          redirect: 'manual',
          headers: {authorization: `Bearer ${await auth()}`, 'content-length': String(buf.length), 'content-range': `bytes ${next}-${end - 1}/${total}`},
          body: buf,
        });
      } catch {
        res = undefined; // connection dropped mid-chunk
      }
      if (res && (res.status === 200 || res.status === 201)) return (await res.json()) as Video;
      if (res?.status === 308) {
        next = rangeEnd(res);
        failures = 0;
        progress(next, total);
        continue;
      }
      if (res && !retriable(res.status)) throw await ytError(res, 'uploading');
      if (res) await res.body?.cancel();
      if (++failures > RETRIES) throw new Error(`upload kept failing (${res ? `HTTP ${res.status}` : 'network error'}); run the same command again to resume`);
      await wait(Math.min(60_000, 1000 * 2 ** failures));
      const at = await committed(session, total, auth);
      if (typeof at !== 'number') return at;
      next = at;
    }
  } finally {
    await fd.close();
  }
};

// How many bytes the session holds, or the finished video if it's complete.
const committed = async (session: string, total: number, auth: () => Promise<string>): Promise<number | Video> => {
  for (let attempt = 0; ; attempt++) {
    let res: Response | undefined;
    try {
      res = await fetch(session, {
        method: 'PUT',
        redirect: 'manual',
        headers: {authorization: `Bearer ${await auth()}`, 'content-length': '0', 'content-range': `bytes */${total}`},
      });
    } catch {
      res = undefined;
    }
    if (res && (res.status === 200 || res.status === 201)) return (await res.json()) as Video;
    if (res?.status === 308) return rangeEnd(res);
    if (res && !retriable(res.status)) throw await ytError(res, 'checking the upload');
    if (res) await res.body?.cancel();
    if (attempt >= RETRIES) throw new Error('could not reach the upload session; run the same command again to resume');
    await wait(Math.min(60_000, 1000 * 2 ** (attempt + 1)));
  }
};

const rangeEnd = (res: Response) => {
  const m = /bytes=0-(\d+)/.exec(res.headers.get('range') ?? '');
  return m ? Number(m[1]) + 1 : 0;
};

export const setThumbnail = async (videoId: string, file: string) => {
  const res = await fetch(`${UPLOAD}/thumbnails/set?${new URLSearchParams({videoId, uploadType: 'media'})}`, {
    method: 'POST',
    headers: {authorization: `Bearer ${await token()}`, 'content-type': file.endsWith('.png') ? 'image/png' : 'image/jpeg'},
    body: fs.readFileSync(file),
  });
  if (!res.ok) {
    const e = await ytError(res, 'setting the thumbnail');
    if (e.status === 403) e.message += ' Custom thumbnails need a verified channel (https://www.youtube.com/verify).';
    throw e;
  }
};

export const postComment = async (videoId: string, text: string) => {
  const r = await call<{id: string}>('POST', 'commentThreads', {part: 'snippet'}, {snippet: {videoId, topLevelComment: {snippet: {textOriginal: text}}}});
  return r.id;
};

// ---------- playlists ----------

export const myPlaylists = async () => {
  const out: {id: string; title: string}[] = [];
  let pageToken = '';
  do {
    const r: {items: {id: string; snippet: {title: string}}[]; nextPageToken?: string} = await call('GET', 'playlists', {part: 'snippet', mine: 'true', maxResults: '50', ...(pageToken ? {pageToken} : {})});
    out.push(...r.items.map((p) => ({id: p.id, title: p.snippet.title})));
    pageToken = r.nextPageToken ?? '';
  } while (pageToken);
  return out;
};

export const createPlaylist = async (title: string, description: string) =>
  (await call<{id: string}>('POST', 'playlists', {part: 'snippet,status'}, {snippet: {title, description, defaultLanguage: 'en'}, status: {privacyStatus: 'public'}})).id;

const inPlaylist = async (playlistId: string, videoId: string) =>
  (await call<{items: unknown[]}>('GET', 'playlistItems', {part: 'id', playlistId, videoId})).items.length > 0;

// Safe to repeat: YouTube would list a video twice, so it looks first. A
// playlist made a moment ago can answer 404 or 409 until it settles.
export const addToPlaylist = async (playlistId: string, videoId: string) => {
  for (let attempt = 0; ; attempt++) {
    try {
      if (await inPlaylist(playlistId, videoId)) return;
      await call('POST', 'playlistItems', {part: 'snippet'}, {snippet: {playlistId, resourceId: {kind: 'youtube#video', videoId}}});
      return;
    } catch (e) {
      if (!(e instanceof YtError && (e.status === 404 || e.status === 409)) || attempt >= 3) throw e;
      await wait(4000 * (attempt + 1));
    }
  }
};

// ---------- privacy ----------

export type PrivacyRow = {id: string; title: string; status: {privacyStatus: string; publishAt?: string; embeddable?: boolean; license?: string; publicStatsViewable?: boolean; selfDeclaredMadeForKids?: boolean; containsSyntheticMedia?: boolean}};
export const privacyOf = async (ids: string[]): Promise<PrivacyRow[]> => {
  const out: PrivacyRow[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await call<{items: {id: string; snippet: {title: string}; status: PrivacyRow['status']}[]}>('GET', 'videos', {part: 'snippet,status', id: ids.slice(i, i + 50).join(',')});
    out.push(...r.items.map((v) => ({id: v.id, title: v.snippet.title, status: v.status})));
  }
  return out;
};

// Only qp song-clips --make-private calls this. An update replaces the whole
// status, so everything it already had is sent back with it.
export const makePrivate = async (v: PrivacyRow) => {
  const {embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, containsSyntheticMedia} = v.status;
  await call('PUT', 'videos', {part: 'status'}, {id: v.id, status: {privacyStatus: 'private', embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, containsSyntheticMedia}});
};

// Sets or clears when a private video goes public. Refuses anything that
// isn't private: a public video is never touched. ai: the AI disclosure. An
// update without it clears it, and YouTube never says in a read whether it's
// set, so the caller has to know. Returns what YouTube says it is now.
export const setPublishAt = async (id: string, publishAt?: string, ai = false) => {
  const [v] = await privacyOf([id]);
  if (!v) throw new Error(`no video ${id} on the channel`);
  if (v.status.privacyStatus !== 'private') throw new Error(`${id} is ${v.status.privacyStatus}, so it's left alone`);
  const {embeddable, license, publicStatsViewable, selfDeclaredMadeForKids} = v.status;
  return (await call<{status: PrivacyRow['status']}>('PUT', 'videos', {part: 'status'}, {id, status: {privacyStatus: 'private', ...(publishAt ? {publishAt} : {}), embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, containsSyntheticMedia: ai}})).status;
};

export type Processing = {id: string; uploadStatus: string; processing?: string; problem?: string};

export const processing = async (ids: string[]): Promise<Processing[]> => {
  const r = await call<{
    items: {
      id: string;
      status: {uploadStatus: string; failureReason?: string; rejectionReason?: string};
      processingDetails?: {processingStatus?: string; processingFailureReason?: string};
    }[];
  }>('GET', 'videos', {part: 'status,processingDetails', id: ids.join(',')});
  return r.items.map((v) => ({
    id: v.id,
    uploadStatus: v.status.uploadStatus,
    processing: v.processingDetails?.processingStatus,
    problem: v.status.rejectionReason ?? v.status.failureReason ?? v.processingDetails?.processingFailureReason,
  }));
};

// ---------- stats ----------

export type Counts = {title: string; views: number; likes: number; comments: number};

// Public counters, live. Up to 50 ids per call.
export const videoCounts = async (ids: string[]): Promise<Record<string, Counts>> => {
  const out: Record<string, Counts> = {};
  for (let i = 0; i < ids.length; i += 50) {
    const r = await call<{items: {id: string; snippet: {title: string}; statistics: {viewCount?: string; likeCount?: string; commentCount?: string}}[]}>('GET', 'videos', {
      part: 'snippet,statistics',
      id: ids.slice(i, i + 50).join(','),
    });
    for (const v of r.items) {
      const s = v.statistics;
      out[v.id] = {title: v.snippet.title, views: Number(s.viewCount ?? 0), likes: Number(s.likeCount ?? 0), comments: Number(s.commentCount ?? 0)};
    }
  }
  return out;
};

export const canReadAnalytics = () => loadSaved().scope.includes('yt-analytics.readonly');

export type ReportQuery = {start: string; end: string; metrics: string[]; dimensions?: string; filters?: string; sort?: string};

// One YouTube Analytics query on this channel, rows keyed by column name.
// Dates are YYYY-MM-DD in Pacific time.
export const report = async (q: ReportQuery): Promise<Record<string, number | string>[]> => {
  const query: Record<string, string> = {ids: 'channel==MINE', startDate: q.start, endDate: q.end, metrics: q.metrics.join(',')};
  if (q.dimensions) query.dimensions = q.dimensions;
  if (q.filters) query.filters = q.filters;
  if (q.sort) query.sort = q.sort;
  // It answers 500 now and then, and one of the report's 300 questions
  // failing mustn't cost the week's report.
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    res = await fetch(`${ANALYTICS}?${new URLSearchParams(query)}`, {headers: {authorization: `Bearer ${await token()}`}});
    if (res.ok || !retriable(res.status) || attempt >= 4) break;
    await res.body?.cancel();
    await wait(2000 * 2 ** attempt);
  }
  if (!res.ok) {
    const e = await ytError(res, 'analytics report');
    if (e.reason === 'accessNotConfigured' || e.reason === 'SERVICE_DISABLED') {
      throw new YtError(e.status, 'analyticsDisabled', `${e.message}\nEnable "YouTube Analytics API" for the Cloud project: https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com`);
    }
    throw e;
  }
  const j = (await res.json()) as {columnHeaders: {name: string}[]; rows?: (number | string)[][]};
  return (j.rows ?? []).map((r) => Object.fromEntries(r.map((v, i) => [j.columnHeaders[i].name, v])));
};

// ---------- bulk reports (YouTube Reporting API) ----------
// Impressions and click-through rate only come this way: a job asks YouTube
// to write one CSV per day for the whole channel, about two days late.

const REPORTING = 'https://youtubereporting.googleapis.com/v1';

const reporting = async <T>(method: string, endpoint: string, query: Record<string, string> = {}, body?: unknown): Promise<T> => {
  const res = await fetch(`${REPORTING}/${endpoint}?${new URLSearchParams(query)}`, {
    method,
    headers: {authorization: `Bearer ${await token()}`, ...(body ? {'content-type': 'application/json'} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const e = await ytError(res, `reporting ${endpoint}`);
    if (e.reason === 'accessNotConfigured' || e.reason === 'SERVICE_DISABLED') {
      throw new YtError(e.status, 'reportingDisabled', `${e.message}\nEnable "YouTube Reporting API" for the Cloud project: https://console.cloud.google.com/apis/library/youtubereporting.googleapis.com`);
    }
    throw e;
  }
  return (await res.json()) as T;
};

// The job for a report type, created the first time it's asked for.
export const reportJob = async (reportTypeId: string): Promise<{id: string; created: boolean}> => {
  const r = await reporting<{jobs?: {id: string; reportTypeId: string}[]}>('GET', 'jobs');
  const job = r.jobs?.find((j) => j.reportTypeId === reportTypeId);
  if (job) return {id: job.id, created: false};
  const made = await reporting<{id: string}>('POST', 'jobs', {}, {reportTypeId, name: `quickplay ${reportTypeId}`});
  return {id: made.id, created: true};
};

export type BulkReport = {id: string; startTime: string; endTime: string; createTime: string; downloadUrl: string};

// A job's reports created after a time (all of them without one).
export const bulkReports = async (jobId: string, createdAfter?: string): Promise<BulkReport[]> => {
  const out: BulkReport[] = [];
  let pageToken: string | undefined;
  do {
    const query: Record<string, string> = {};
    if (createdAfter) query.createdAfter = createdAfter;
    if (pageToken) query.pageToken = pageToken;
    const r = await reporting<{reports?: BulkReport[]; nextPageToken?: string}>('GET', `jobs/${jobId}/reports`, query);
    out.push(...(r.reports ?? []));
    pageToken = r.nextPageToken;
  } while (pageToken);
  return out;
};

// The Reporting API allows 60 requests a minute, and a first sync has more
// reports than that, so downloads are spaced and wait out a 429.
let lastReport = 0;
export const downloadReport = async (url: string) => {
  for (let attempt = 0; ; attempt++) {
    const gap = lastReport + 1200 - Date.now();
    if (gap > 0) await wait(gap);
    lastReport = Date.now();
    const res = await fetch(url, {headers: {authorization: `Bearer ${await token()}`}});
    if (res.ok) return res.text();
    if (res.status !== 429 || attempt >= 4) throw await ytError(res, 'report download');
    await res.body?.cancel();
    await wait(20_000 * (attempt + 1));
  }
};
