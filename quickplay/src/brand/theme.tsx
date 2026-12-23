import React, {createContext, useContext} from 'react';
import {loadFont as anton} from '@remotion/google-fonts/Anton';
import {loadFont as chakra} from '@remotion/google-fonts/ChakraPetch';
import {loadFont as instrument} from '@remotion/google-fonts/InstrumentSans';
import {loadFont as serif} from '@remotion/google-fonts/InstrumentSerif';
import {loadFont as shrikhand} from '@remotion/google-fonts/Shrikhand';
import type {StyleId} from '../episode/types';
import {C, FONT, fontReady, LevelKey} from './tokens';

// The five art directions the channel tests against each other (data/styles.json
// says which one an episode gets). A theme dresses every part of the video and
// the thumbnail: color, type, card shape, background and layout.

export type Theme = {
  id: StyleId;
  bg: string;
  pattern: string; // the moving texture over bg
  text: string; // type straight on the background
  ink: string; // lines, and type on cards
  card: string;
  cardInk: string;
  line: string; // borders
  lineW: number;
  radius: number;
  shadow: (d: number) => string;
  accent: string; // highlight behind a word, the burst
  accentInk: string;
  accent2: string;
  good: string;
  bad: string;
  goodInk: string;
  badInk: string;
  timer: {track: string; a: [string, string]; urgent: [string, string]};
  font: string; // headlines and answers
  weight: number;
  body: string; // facts and small type
  upper: boolean;
  tracking: number; // em
  leading: number;
  scale: number; // how big this typeface runs next to Bricolage
  textShadow: (size: number) => string;
  tilt: number; // how far cards and chips lean: 1 is the sticker look, 0 is straight
  layout: 'split' | 'mirror' | 'stage';
  levels: Record<LevelKey, {bg: string; ink: string; label: string}>;
};

const labels = {easy: 'easy', medium: 'medium', hard: 'hard', impossible: 'impossible'};
const levels = (c: Record<LevelKey, [string, string]>): Theme['levels'] =>
  Object.fromEntries(Object.entries(c).map(([k, [bg, ink]]) => [k, {bg, ink, label: labels[k as LevelKey]}])) as Theme['levels'];

// Fonts load only for the theme in use. latin-ext covers names like Dončić.
const subsets = ['latin', 'latin-ext'] as ('latin' | 'latin-ext')[];
const once = <T,>(make: () => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};
// Text is measured to fit its box, so measuring has to wait for these.
const loading: Promise<unknown>[] = [];
const family = (f: {fontFamily: string; waitUntilDone: () => Promise<undefined>}) => {
  loading.push(f.waitUntilDone());
  return f.fontFamily;
};
export const fontsReady = () => Promise.all([fontReady(), ...loading]);
const body = once(() => family(instrument('normal', {weights: ['500', '700'], subsets})));

const THEMES: Record<StyleId, () => Theme> = {
  // Cartoon stickers: butter yellow, ink outlines, everything at an angle.
  sticker: once(() => ({
    id: 'sticker',
    bg: C.bg,
    pattern: C.dot,
    text: C.ink,
    ink: C.ink,
    card: C.cream,
    cardInk: C.ink,
    line: C.ink,
    lineW: 6,
    radius: 28,
    shadow: (d) => `${d}px ${d}px 0 ${C.ink}`,
    accent: C.pink,
    accentInk: C.ink,
    accent2: C.blue,
    good: C.mint,
    bad: C.red,
    goodInk: C.ink,
    badInk: C.cream,
    timer: {track: C.cream, a: [C.blue, C.blueLight], urgent: [C.red, C.redLight]},
    font: FONT,
    weight: 800,
    body: FONT,
    upper: false,
    tracking: -0.04,
    leading: 0.92,
    scale: 1,
    textShadow: () => 'none',
    tilt: 1,
    layout: 'split',
    levels: levels({easy: [C.mint, C.ink], medium: [C.blue, C.cream], hard: [C.red, C.cream], impossible: [C.ink, C.cream]}),
  })),
  // Tabloid front page: near-black, shouting condensed capitals, red and yellow bars.
  photo: once(() => ({
    id: 'photo',
    bg: '#15161A',
    pattern: '#1F2127',
    text: '#FFFFFF',
    ink: '#FFFFFF',
    card: '#FFFFFF',
    cardInk: '#15161A',
    line: '#FFFFFF',
    lineW: 8,
    radius: 4,
    shadow: (d) => `0 ${d * 1.4}px ${d * 3}px rgba(0,0,0,.55)`,
    accent: '#FFE600',
    accentInk: '#15161A',
    accent2: '#E3122B',
    good: '#19C15B',
    bad: '#E3122B',
    goodInk: '#FFFFFF',
    badInk: '#FFFFFF',
    timer: {track: '#33363F', a: ['#FFE600', '#FFE600'], urgent: ['#E3122B', '#E3122B']},
    font: family(anton('normal', {weights: ['400'], subsets})),
    weight: 400,
    body: body(),
    upper: true,
    tracking: 0,
    leading: 1.08,
    scale: 1.02,
    textShadow: () => 'none',
    tilt: 0,
    layout: 'stage',
    levels: levels({easy: ['#19C15B', '#FFFFFF'], medium: ['#FFE600', '#15161A'], hard: ['#FF7A00', '#15161A'], impossible: ['#E3122B', '#FFFFFF']}),
  })),
  // Arcade at night: deep violet, glowing outlines, squared type.
  neon: once(() => ({
    id: 'neon',
    bg: '#0B0620',
    pattern: '#2A1466',
    text: '#F4F0FF',
    ink: '#F4F0FF',
    card: '#160C38',
    cardInk: '#F4F0FF',
    line: '#24F0FF',
    lineW: 4,
    radius: 18,
    shadow: (d) => `0 0 ${d * 2.4}px rgba(36,240,255,.65), inset 0 0 ${d}px rgba(36,240,255,.25)`,
    accent: '#FF2BD6',
    accentInk: '#FFFFFF',
    accent2: '#24F0FF',
    good: '#2BFF9A',
    bad: '#FF2B6A',
    goodInk: '#0B0620',
    badInk: '#FFFFFF',
    timer: {track: '#160C38', a: ['#24F0FF', '#6BF6FF'], urgent: ['#FF2B6A', '#FF6A97']},
    font: family(chakra('normal', {weights: ['700'], subsets})),
    weight: 700,
    body: body(),
    upper: true,
    tracking: -0.01,
    leading: 1,
    scale: 0.9,
    textShadow: (s) => `0 0 ${s * 0.12}px rgba(255,43,214,.9), 0 0 ${s * 0.4}px rgba(255,43,214,.45)`,
    tilt: 0,
    layout: 'mirror',
    levels: levels({easy: ['#2BFF9A', '#0B0620'], medium: ['#24F0FF', '#0B0620'], hard: ['#FF9F1C', '#0B0620'], impossible: ['#FF2BD6', '#FFFFFF']}),
  })),
  // Gallery wall: white space, one serif, one red dot.
  minimal: once(() => ({
    id: 'minimal',
    bg: '#F6F4EF',
    pattern: '#F6F4EF',
    text: '#17171A',
    ink: '#17171A',
    card: '#FFFFFF',
    cardInk: '#17171A',
    line: '#DAD6CC',
    lineW: 2,
    radius: 2,
    shadow: (d) => `0 ${d * 0.6}px ${d * 2.4}px rgba(23,23,26,.10)`,
    accent: '#FF4B2B',
    accentInk: '#FFFFFF',
    accent2: '#17171A',
    good: '#1F8A5B',
    bad: '#FF4B2B',
    goodInk: '#FFFFFF',
    badInk: '#FFFFFF',
    timer: {track: '#E6E2D8', a: ['#17171A', '#17171A'], urgent: ['#FF4B2B', '#FF4B2B']},
    font: family(serif('normal', {weights: ['400'], subsets})),
    weight: 400,
    body: body(),
    upper: false,
    tracking: -0.02,
    leading: 0.98,
    scale: 1.1,
    textShadow: () => 'none',
    tilt: 0,
    layout: 'stage',
    levels: levels({easy: ['#E3EFE6', '#17171A'], medium: ['#E4EAF4', '#17171A'], hard: ['#FBE6DC', '#17171A'], impossible: ['#17171A', '#FFFFFF']}),
  })),
  // Seventies game show: striped sunrise, fat italic script, warm browns.
  retro: once(() => ({
    id: 'retro',
    bg: '#0F5F63',
    pattern: '#F2A33A',
    text: '#FFF1D6',
    ink: '#3A1D12',
    card: '#FFF1D6',
    cardInk: '#3A1D12',
    line: '#3A1D12',
    lineW: 5,
    radius: 46,
    shadow: (d) => `0 ${d * 0.8}px 0 #3A1D12`,
    accent: '#E8542F',
    accentInk: '#FFF1D6',
    accent2: '#F2A33A',
    good: '#F2A33A',
    bad: '#E8542F',
    goodInk: '#3A1D12',
    badInk: '#FFF1D6',
    timer: {track: '#FFF1D6', a: ['#F2A33A', '#F2A33A'], urgent: ['#E8542F', '#E8542F']},
    font: family(shrikhand('normal', {weights: ['400'], subsets})),
    weight: 400,
    body: body(),
    upper: false,
    tracking: 0,
    leading: 1.04,
    scale: 0.9,
    textShadow: (s) => `0 ${Math.round(s * 0.05)}px 0 #3A1D12`,
    tilt: 0.35,
    layout: 'mirror',
    levels: levels({easy: ['#F2A33A', '#3A1D12'], medium: ['#FFF1D6', '#3A1D12'], hard: ['#E8542F', '#FFF1D6'], impossible: ['#3A1D12', '#FFF1D6']}),
  })),
};

export const themeFor = (id: StyleId = 'sticker') => THEMES[id]();

const Ctx = createContext<Theme | null>(null);
export const ThemeProvider: React.FC<{style?: StyleId; children: React.ReactNode}> = ({style, children}) => <Ctx.Provider value={themeFor(style)}>{children}</Ctx.Provider>;

// Outside a provider (channel art, the thumbnail lab) everything is the sticker look.
export const useTheme = () => useContext(Ctx) ?? themeFor('sticker');

// A headline in the theme's typeface at a size given in Bricolage terms.
export const display = (t: Theme, size: number): React.CSSProperties => ({
  fontFamily: t.font,
  fontWeight: t.weight,
  fontSize: size * t.scale,
  letterSpacing: size * t.scale * t.tracking,
  lineHeight: t.leading,
  textTransform: t.upper ? 'uppercase' : 'none',
  textShadow: t.textShadow(size * t.scale),
});
