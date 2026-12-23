import type {Theme} from '../brand/theme';
import {Segment, shortMode} from '../episode/timeline';
import type {Episode, Mode, Question, ShortSpec} from '../episode/types';

// Where everything sits, for each theme layout, game and orientation. Boxes
// are in pixels of the 1920x1080 or 1080x1920 frame.

export type Box = {x: number; y: number; w: number; h: number};
// Where the host's words go. ink and paper: on a colored card, instead of the
// theme's own.
export type Spot = Box & {size: number; lines: number; align: 'left' | 'center'; ink?: string; paper?: string};
type Say = Omit<Spot, 'align'>;
export type Layout = {
  W: number;
  align: 'left' | 'center';
  prompt: Box & {size: number; lines: number};
  card: Box & {rot: number};
  card2?: Box & {rot: number}; // higher-lower
  opts?: Box; // the real/fake buttons or the four choices
  optCols: number;
  answer: Box & {size: number};
  fact?: Box; // long only
  timer: Box;
  burst: {x: number; y: number; size: number};
  say: {think: Say; reveal: Say}; // the host's words while the timer runs, and from the answer on
};

const longSide = (side: 'left' | 'right', mode: Mode, screens: boolean): Layout => {
  const cw = screens ? 1040 : 860;
  const ch = screens ? 585 : 690;
  const cardX = side === 'left' ? 100 : 1920 - 100 - cw;
  const textX = side === 'left' ? cardX + cw + 80 : 100;
  const textW = 1920 - 200 - cw - 80;
  const cardY = screens ? 250 : 210;
  const card = {x: cardX, y: cardY, w: cw, h: ch, rot: side === 'left' ? -3 : 2};
  const burst = {x: side === 'left' ? cardX + cw - 190 : cardX - 70, y: cardY + ch - 190, size: 230};
  const timer = {x: textX, y: 930, w: textW - 10, h: 60};
  const say = (y: number, h: number, lines: number, size = 42): Say => ({x: textX, y, w: textW, h, lines, size});
  const base = {W: 1920, align: 'left' as const, card, burst, timer, say: {think: say(680, 160, 2), reveal: say(660, 330, 4)}};
  if (mode === 'choices') {
    return {
      ...base,
      prompt: {x: textX, y: 200, w: textW, h: 220, size: 110, lines: 2},
      opts: {x: textX, y: 440, w: textW, h: 440},
      optCols: 1,
      answer: {x: textX, y: 200, w: textW, h: 200, size: 120},
      fact: {x: textX, y: 905, w: textW, h: 130},
      timer: {...timer, y: 894, h: 46},
      say: {think: say(978, 80, 1, 34), reveal: say(905, 130, 2, 40)},
    };
  }
  if (mode === 'real-or-fake') {
    return {
      ...base,
      prompt: {x: textX, y: 215, w: textW, h: 370, size: 130, lines: 4},
      opts: {x: textX, y: 625, w: textW, h: 160},
      optCols: 2,
      answer: {x: textX, y: 215, w: textW, h: 320, size: 130},
      fact: {x: textX, y: 825, w: textW, h: 200},
      say: {think: say(812, 100, 1, 40), reveal: say(825, 200, 3)},
    };
  }
  return {
    ...base,
    prompt: {x: textX, y: 220, w: textW, h: 440, size: 150, lines: 4},
    optCols: 1,
    answer: {x: textX, y: 220, w: textW, h: 390, size: 160},
    fact: {x: textX, y: 660, w: textW, h: 330},
  };
};

// aspect: a photo's shape, so the card hugs it instead of leaving bars.
const longStage = (mode: Mode, screens: boolean, aspect?: number): Layout => {
  const withOpts = mode === 'choices' || mode === 'real-or-fake';
  const ch = withOpts ? 460 : 580;
  const cw = screens ? Math.round((ch * 16) / 9) : aspect ? Math.round(ch * Math.min(2, Math.max(0.8, aspect))) : withOpts ? 780 : 1000;
  const card = {x: (1920 - cw) / 2, y: 250, w: cw, h: ch, rot: 0};
  const burst = {x: card.x + cw - 60, y: card.y + ch - 170, size: 200};
  const base = {W: 1920, align: 'center' as const, card, burst, prompt: {x: 160, y: 132, w: 1600, h: 104, size: 88, lines: 1}};
  const say = (y: number, h: number, size = 44): Say => ({x: 110, y, w: 1700, h, lines: 1, size});
  if (withOpts) {
    return {
      ...base,
      opts: mode === 'choices' ? {x: 260, y: 745, w: 1400, h: 190} : {x: 510, y: 745, w: 900, h: 130},
      optCols: 2,
      answer: {x: 160, y: 128, w: 1600, h: 108, size: 92},
      fact: {x: 110, y: 952, w: 1700, h: 96},
      timer: {x: 560, y: mode === 'choices' ? 950 : 905, w: 800, h: 46},
      say: {think: mode === 'choices' ? say(1006, 64, 38) : say(970, 80), reveal: say(952, 96)},
    };
  }
  return {
    ...base,
    optCols: 1,
    answer: {x: 160, y: 848, w: 1600, h: 112, size: 108},
    fact: {x: 110, y: 964, w: 1700, h: 90},
    timer: {x: 510, y: 890, w: 900, h: 58},
    say: {think: say(970, 86), reveal: say(970, 86)},
  };
};

const longDuel = (t: Theme): Layout => ({
  W: 1920,
  align: 'center',
  prompt: {x: 160, y: 140, w: 1600, h: 108, size: 88, lines: 1},
  card: {x: 130, y: 280, w: 740, h: 480, rot: -2 * t.tilt},
  card2: {x: 1050, y: 280, w: 740, h: 480, rot: 2 * t.tilt},
  optCols: 1,
  answer: {x: 160, y: 140, w: 1600, h: 108, size: 88},
  fact: {x: 110, y: 964, w: 1700, h: 90},
  timer: {x: 560, y: 925, w: 800, h: 50},
  burst: {x: 860, y: 420, size: 200},
  say: {think: {x: 110, y: 992, w: 1700, h: 76, lines: 1, size: 42}, reveal: {x: 110, y: 980, w: 1700, h: 80, lines: 1, size: 42}},
});

const short = (mode: Mode, screens: boolean, t: Theme): Layout => {
  const rot = -2 * t.tilt;
  const align = t.layout === 'stage' ? ('center' as const) : ('left' as const);
  const base = {W: 1080, align, answer: {x: 80, y: 215, w: 900, h: 330, size: 160}, timer: {x: 90, y: 1400, w: 850, h: 70}, burst: {x: 760, y: 1140, size: 230}};
  // One place for the whole Short, between the picture and the timer.
  const say = (y: number, h: number, size: number): Layout['say'] => ({think: {x: 90, y, w: 900, h, lines: 2, size}, reveal: {x: 90, y, w: 900, h, lines: 2, size}});
  if (mode === 'higher-lower') {
    return {
      ...base,
      align: 'center',
      prompt: {x: 80, y: 215, w: 900, h: 300, size: 130, lines: 3},
      card: {x: 60, y: 690, w: 455, h: 470, rot},
      card2: {x: 545, y: 690, w: 455, h: 470, rot: -rot},
      say: say(520, 155, 52),
      optCols: 1,
      burst: {x: 420, y: 830, size: 220},
    };
  }
  if (mode === 'choices') {
    return {
      ...base,
      prompt: {x: 80, y: 205, w: 900, h: 230, size: 120, lines: 2},
      answer: {...base.answer, y: 205, h: 230, size: 130},
      card: screens ? {x: 165, y: 455, w: 750, h: 422, rot} : {x: 220, y: 455, w: 640, h: 422, rot},
      say: say(886, 140, 46),
      opts: {x: 90, y: 1040, w: 870, h: 360},
      optCols: 1,
      timer: {x: 110, y: 1425, w: 820, h: 56},
    };
  }
  if (mode === 'real-or-fake') {
    return {
      ...base,
      prompt: {x: 80, y: 205, w: 900, h: 340, size: 140, lines: 4},
      card: screens ? {x: 110, y: 570, w: 860, h: 484, rot} : {x: 150, y: 570, w: 780, h: 490, rot},
      say: say(1070, 160, 54),
      opts: {x: 90, y: 1240, w: 870, h: 140},
      optCols: 2,
      timer: {x: 110, y: 1430, w: 820, h: 56},
      burst: {x: 780, y: 1040, size: 190},
    };
  }
  return {
    ...base,
    prompt: {x: 80, y: 215, w: 900, h: 330, size: 160, lines: 3},
    card: screens ? {x: 75, y: 620, w: 930, h: 523, rot} : {x: 120, y: 580, w: 840, h: 610, rot},
    say: say(1205, 165, 57),
    optCols: 1,
  };
};

export const layoutFor = (t: Theme, orientation: 'long' | 'short', mode: Mode, media: Question['media']): Layout => {
  const screens = media.kind === 'screens';
  if (orientation === 'short') return short(mode, screens, t);
  if (mode === 'higher-lower') return longDuel(t);
  if (t.layout === 'stage') return longStage(mode, screens, media.kind === 'image' ? media.aspect : undefined);
  return longSide(t.layout === 'split' ? 'left' : 'right', mode, screens);
};

// Where a line of the host goes: at is its frame in the segment.
export const captionSpot = (t: Theme, ep: Episode, s: Segment, at: number, short?: ShortSpec): Spot => {
  if (s.kind === 'question') {
    if (short?.kind === 'missing-letters') return {...LETTERS.say, align: t.layout === 'stage' ? 'center' : 'left'};
    const L = layoutFor(t, short ? 'short' : 'long', short ? shortMode(ep, short) : (ep.mode ?? 'classic'), s.q.media);
    return {...(at >= s.timing.enter + s.timing.think ? L.say.reveal : L.say.think), align: L.align};
  }
  const low: Spot = {x: 110, y: 955, w: 1700, h: 86, lines: 1, size: 46, align: t.layout === 'stage' || s.kind !== 'intro' ? 'center' : 'left'};
  // On a level card the colors come from the level.
  return s.kind === 'level' ? {...low, ink: t.levels[s.level.key].ink, paper: t.levels[s.level.key].bg} : low;
};

// The missing letters Short: rows of tiles, the host's words, then the timer
// and, with the answer, the picture.
export const LETTERS = {
  tiles: 560,
  say: {x: 90, y: 1010, w: 900, h: 150, lines: 2, size: 60},
  art: {y: 1200, size: 300},
  timer: 1400,
};
