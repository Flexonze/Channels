import type {LevelKey} from '../brand/tokens';

// episode.json is the contract between the scripts, the skill and the
// renderer. Asset paths are relative to the render's public dir: shared
// assets live at audio/ and brand/, the episode's own files at ep/.

export type Level = {key: LevelKey; count: number; seconds: number};

// The game an episode plays (data/formats.json gives each weekday one).
export type Mode = 'classic' | 'speed' | 'blur' | 'zoom' | 'real-or-fake' | 'higher-lower' | 'choices';

// The art direction, for the thumbnail and the video itself (src/brand/theme.tsx).
export type StyleId = 'sticker' | 'photo' | 'neon' | 'minimal' | 'retro';

// The kinds of Short. mini plays a few of the episode's questions in its own
// game; the others are their own game.
export type ShortKind = 'mini' | 'real-or-fake' | 'missing-letters' | 'choices';

export type Media =
  | {kind: 'logo'; path: string; hex: string; bg?: string} // simple-icons SVG path, inline; bg for very light logos
  | {kind: 'image'; src: string; aspect: number} // flags, photos, crests, paintings
  | {kind: 'emoji'; names: string[]; srcs: string[]} // Fluent flat SVGs
  | {kind: 'screens'; srcs: string[]; appid?: number; ref?: string; alts?: string[]} // clue order, hardest first. appid: Steam; ref: file prefix for movie and TV frames
  // A song preview: plays `seconds` from `start` (seconds into the file) when the timer starts.
  // art: the cover, shown on reveal. checked: a transcript confirmed the title isn't sung in the clip.
  | {kind: 'audio'; src: string; start: number; seconds: number; artist?: string; art?: string; checked?: boolean}
  // A quote, a lyric with a ___ blank, or a country name. sub: a smaller line under it (song and artist for a lyric).
  | {kind: 'text'; lines: string[]; sub?: string};

export type Question = {
  id: string; // pool id: a slug of the answer, unique within the topic
  answer: string;
  level: LevelKey;
  media: Media;
  year?: number;
  fact?: string;
  factSource?: string;
  credit?: string; // "Author (CC BY-SA 4.0)" for a free-licensed image that needs attribution
  byline?: string; // shown small under the answer on reveal: a song's artist, a lyric's song
  say?: string; // how the narrator says the answer, when the spelling misleads it
  line?: string; // what the host says on the reveal, in one breath: the name, then the fact told out loud
  aside?: string; // a short remark while the timer runs, on a few questions
  claim?: string; // real-or-fake: the name on screen. Real when it equals the answer.
  options?: string[]; // choices: four names, the answer among them
  rival?: Rival; // higher-lower: the other card
  value?: number; // higher-lower: this item's Wikipedia views over the last 60 days
};

export type Rival = {id: string; answer: string; say?: string; media: Media; value: number; credit?: string};

// One Short. items index into questions; claim is for real-or-fake, options
// for choices.
export type ShortSpec = {kind: ShortKind; seconds: number; items: {q: number; claim?: string; options?: string[]}[]};

// A spoken line: a WAV under ep/voice/ and its length. text is what was said,
// so qp check can tell when the script has changed since.
// turn: the frame in it where the name is done and the fact begins.
// words: each word as it's shown, and the frame it's said at (Caption.tsx).
export type VoiceLine = {src: string; frames: number; text: string; turn?: number; words?: [string, number][]};

export type Copy = {
  titles: string[];
  title?: string; // the one to upload with, picked from titles
  description: string;
  tags: string[];
  short?: {title: string; description: string}; // episodes before modes
  shorts?: Partial<Record<ShortKind, {title: string; description: string}>>;
  pinnedComment?: string;
};

export type Track = {src: string; frames: number};

export type Episode = {
  id: string;
  date: string;
  format: string; // the topic id (data/topics.json); called format before topics existed
  title: {lead: string; highlight: string};
  noun: string;
  thing?: [string, string]; // what the answers are, one and many, when the title names the picture: a logo's answer is a brand
  prompt: string[]; // words; "word*" is highlighted, "|" breaks the line
  levels: Level[];
  questions: Question[];
  // picks index into questions. loop: no hook card and no end card, the
  // last question runs straight into the first so the Short replays
  // seamlessly. Episodes made before 2026-11-25 don't have it and keep the
  // hook and end card they were rendered with.
  // Episodes with a mode use shorts instead.
  short?: {seconds: number; picks: number[]; loop?: boolean};
  shorts?: ShortSpec[];
  mode?: Mode; // set on every episode made from 2026-12-15 on
  style?: StyleId;
  handle?: string; // the channel's @handle, for the subscribe cards
  host?: Record<string, string>; // the host's other lines, by script key (intro, level:2, outro, mini:hook...), written for this episode
  voice?: {name: string; lines: Record<string, VoiceLine>};
  target?: number; // seconds the long video aims for, when it isn't the usual nine minutes (formats.json, editions)
  pace?: number; // extra half bars spread over the answers, set by qp voice so the video lands near its target
  score?: string[]; // the videos that have their own music, at ep/music/<name>.wav (scripts/score.py or scripts/bed.py)
  scoreBy?: 'eleven-music'; // whose music that is; without it, the project's own score
  teaser: number[]; // indexes into questions, shown on the intro and thumbnails
  copy?: Copy;
  music?: Track[];
  status?: string;
};
