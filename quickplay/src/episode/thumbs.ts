import type {LevelKey} from '../brand/tokens';
import type {Media} from './types';

// Data for the thumbnail lab (src/scenes/ThumbnailLab.tsx). Plain data with
// no font imports, so scripts/thumb-lab.ts can build it.

// A box as fractions of an image, origin top left.
export type Box = {x: number; y: number; w: number; h: number; eyes?: {x: number; y: number}[]};

// A subject lifted out of its photo by scripts/cutout.swift: a PNG with
// transparency, cropped to the subject, and where the face is in it. bleeds:
// the photo cut the person off at the bottom, so the cutout's bottom edge is
// a straight line that should never show.
export type Cutout = {src: string; w: number; h: number; face: Box | null; bleeds: boolean};

export type LabSubject = {
  id: string;
  answer: string;
  level: LevelKey;
  media: Media;
  cut?: Cutout;
  face?: Box | null; // the face in the original photo
  photo?: {w: number; h: number}; // the original photo's size in pixels
  focus?: Box | null; // screenshots: where the eye goes first in the hardest one
};

export type LabVariant = 'sticker' | 'versus' | 'lens' | 'zoom' | 'bubbles' | 'lineup' | 'scene-versus' | 'scene-lineup';

// Topic scenes: props that say what the quiz is about without words.
export type Scene = 'carpet' | 'player' | 'tv' | 'game';
const TOPIC_SCENES: Record<string, Scene> = {celebrities: 'carpet', youtubers: 'player', 'tv-emoji': 'tv', games: 'game'};
const KIND_SCENES: Record<string, Scene> = {image: 'carpet', emoji: 'tv', screens: 'game'};
export const sceneFor = (topic: string, kind: string): Scene => TOPIC_SCENES[topic] ?? KIND_SCENES[kind] ?? 'carpet';
export const SCENE_LABELS: Record<Scene, string> = {carpet: 'Red carpet', player: 'Video player', tv: 'TV sets', game: 'Console'};

// hero: the best-known item, the hook. second and extras: other well-known
// ones. mystery: an impossible one.
export type LabCast = {hero: LabSubject; second?: LabSubject; mystery?: LabSubject; extras: LabSubject[]};

export const LAB_VARIANTS: Record<'image' | 'emoji' | 'screens', LabVariant[]> = {
  image: ['scene-versus', 'scene-lineup', 'versus', 'lineup'],
  emoji: ['scene-versus', 'scene-lineup', 'versus', 'sticker'],
  screens: ['scene-versus', 'scene-lineup', 'versus', 'bubbles'],
};

export const LAB_LABELS: Record<LabVariant, string> = {
  sticker: 'Die-cut stickers',
  versus: 'Easy vs impossible',
  lens: 'Magnifier',
  zoom: 'Extreme zoom',
  bubbles: 'Face bubbles',
  lineup: 'Line-up',
  'scene-versus': 'Scene: easy vs impossible',
  'scene-lineup': 'Scene: line-up',
};
