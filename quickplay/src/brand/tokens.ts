import {loadFont} from '@remotion/google-fonts/BricolageGrotesque';

// latin-ext covers names like Dončić.
export const {fontFamily: FONT, waitUntilDone: fontReady} = loadFont('normal', {weights: ['500', '700', '800'], subsets: ['latin', 'latin-ext']});

export const C = {
  bg: '#FFD84A',
  dot: '#F2C22A',
  ink: '#1C1525',
  cream: '#FFF7E3',
  red: '#FF5240',
  redLight: '#FF7B6B',
  blue: '#3E7BFA',
  blueLight: '#6A9BFF',
  mint: '#3FD3A0',
  pink: '#FF8DC7',
};

export const LINE = 6;
export const shadow = (d = 12) => `${d}px ${d}px 0 ${C.ink}`;

export type LevelKey = 'easy' | 'medium' | 'hard' | 'impossible';

// Background, halftone dot color and text color for each level card.
export const LEVEL_STYLE: Record<LevelKey, {bg: string; dot: string; ink: string; label: string}> = {
  easy: {bg: C.mint, dot: '#35BE8F', ink: C.ink, label: 'easy'},
  medium: {bg: C.blue, dot: '#356DE3', ink: C.cream, label: 'medium'},
  hard: {bg: C.red, dot: '#E9473A', ink: C.cream, label: 'hard'},
  impossible: {bg: C.ink, dot: '#2B2236', ink: C.cream, label: 'impossible'},
};
