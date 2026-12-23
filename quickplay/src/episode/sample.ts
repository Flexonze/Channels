import {siMcdonalds, siNike, siRedbull, siShell, siSpotify, siToyota, siTwitch} from 'simple-icons';
import type {Episode, Question} from './types';

type Icon = {title: string; hex: string; path: string; slug: string};

const q = (icon: Icon, level: Question['level'], answer?: string, fact?: string): Question => ({
  id: icon.slug,
  answer: answer ?? icon.title,
  level,
  media: {kind: 'logo', path: icon.path, hex: `#${icon.hex}`},
  fact,
});

// Small hand-written episode for Remotion Studio. Real episodes come from
// episodes/<id>/episode.json.
export const SAMPLE_EPISODE: Episode = {
  id: 'sample',
  date: '2026-11-23',
  format: 'logos',
  title: {lead: 'guess the', highlight: 'logo'},
  noun: 'logos',
  prompt: ['what', 'logo*', '|', 'is', 'this?'],
  levels: [
    {key: 'easy', count: 3, seconds: 5},
    {key: 'medium', count: 2, seconds: 6},
    {key: 'hard', count: 1, seconds: 7},
    {key: 'impossible', count: 1, seconds: 8},
  ],
  questions: [
    q(siMcdonalds, 'easy', "McDonald's", 'The golden arches were part of the restaurant buildings before they became the logo.'),
    q(siNike, 'easy'),
    q(siShell, 'easy'),
    q(siSpotify, 'medium'),
    q(siToyota, 'medium', 'Toyota', 'The three ovals hide every letter of the word TOYOTA.'),
    q(siRedbull, 'hard', 'Red Bull'),
    q(siTwitch, 'impossible'),
  ],
  mode: 'zoom',
  style: 'sticker', // try photo, neon, minimal or retro
  handle: '@quickplay-daily',
  shorts: [
    {kind: 'mini', seconds: 5, items: [{q: 1}, {q: 3}, {q: 5}]},
    {kind: 'real-or-fake', seconds: 4, items: [{q: 2, claim: 'Shell'}, {q: 4, claim: 'Nissan'}]},
    {kind: 'missing-letters', seconds: 5, items: [{q: 3}, {q: 5}]},
  ],
  teaser: [3, 5, 6],
};
