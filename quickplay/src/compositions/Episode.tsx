import React from 'react';
import {AbsoluteFill, Html5Audio, Sequence, staticFile} from 'remotion';
import {Bg} from '../brand/primitives';
import {Caption} from '../brand/Caption';
import {ThemeProvider, useTheme} from '../brand/theme';
import {LEAD, longTimeline, Segment, shortMode, shortTimeline} from '../episode/timeline';
import {openingOf} from '../episode/shorts';
import type {Episode, ShortKind, ShortSpec} from '../episode/types';
import {Intro} from '../scenes/Intro';
import {LevelCard} from '../scenes/LevelCard';
import {Outro, Subscribe} from '../scenes/Outro';
import {QuestionScene} from '../scenes/QuestionScene';
import {captionSpot} from '../scenes/layouts';
import {MissingLetters} from '../scenes/ShortScenes';

// short: which of the episode's Shorts to render.
export type EpisodeProps = {ep: Episode; short?: ShortKind};

const VOICE = 1;

// The music written for this video (scripts/score.py): already as long as the
// video, already quieter under the host and the song clips. A track from the
// library stands in when there's no score, as in Studio.
const Score: React.FC<{ep: Episode; name: string}> = ({ep, name}) =>
  ep.score?.includes(name) ? <Html5Audio src={staticFile(`ep/music/${name}.wav`)} volume={1} /> : <Html5Audio src={staticFile('audio/music/pixel-peeker-polka-faster.mp3')} volume={0.1} />;

// Each segment's narration, at the frames the timeline worked out.
const Voice: React.FC<{segments: Segment[]}> = ({segments}) => (
  <>
    {segments.flatMap((s, i) =>
      (s.cues ?? []).map((c, k) => (
        <Sequence key={`${i}-${k}`} from={s.from + c.at} durationInFrames={c.line.frames + 4} layout="none" name={`voice: ${c.line.text.slice(0, 30)}`}>
          <Html5Audio src={staticFile(c.line.src)} volume={VOICE} />
        </Sequence>
      )),
    )}
  </>
);

// The same words on screen, where each scene leaves room for them.
const Captions: React.FC<{segments: Segment[]; ep: Episode; short?: ShortSpec}> = ({segments, ep, short}) => {
  const t = useTheme();
  return (
    <>
      {segments.flatMap((s, i) =>
        (s.cues ?? []).map((c, k) => (
          <Sequence key={`${i}-${k}`} from={s.from + c.at} durationInFrames={c.line.frames + 4} layout="none" name={`caption: ${c.line.text.slice(0, 30)}`}>
            <Caption line={c.line} spot={captionSpot(t, ep, s, c.at, short)} />
          </Sequence>
        )),
      )}
    </>
  );
};

const renderSegment = (s: Segment, ep: Episode, short?: ShortSpec) => {
  switch (s.kind) {
    case 'intro':
      return <Intro ep={ep} />;
    case 'level':
      return <LevelCard ep={ep} level={s.level} index={s.index} from={s.from} />;
    case 'question':
      if (short?.kind === 'missing-letters') return <MissingLetters s={s} total={short.items.length} opening={openingOf(ep, short)} />;
      if (short) return <QuestionScene ep={ep} s={s} mode={shortMode(ep, short)} orientation="short" total={short.items.length} opening={s.n === 1 ? openingOf(ep, short) : undefined} />;
      return <QuestionScene ep={ep} s={s} mode={ep.mode ?? 'classic'} orientation="long" total={ep.questions.length} />;
    case 'outro':
      return <Outro ep={ep} />;
    case 'subscribe':
      return <Subscribe ep={ep} />;
    default:
      return null; // hook, short-end and end-screen only exist in episodes from before modes
  }
};

const Parts: React.FC<{segments: Segment[]; ep: Episode; short?: ShortSpec}> = ({segments, ep, short}) => (
  <>
    {segments.map((s, i) => (
      <Sequence key={i} from={s.from} durationInFrames={s.dur} name={`${s.kind} ${i}`}>
        {renderSegment(s, ep, short)}
      </Sequence>
    ))}
    <Voice segments={segments} />
    <Captions segments={segments} ep={ep} short={short} />
  </>
);

const Timeline: React.FC<{ep: Episode; short?: ShortSpec}> = ({ep, short}) => {
  const {segments, duration} = short ? shortTimeline(ep, short) : longTimeline(ep);
  return (
    <ThemeProvider style={ep.style}>
      <AbsoluteFill>
        <Bg loop={short ? duration : undefined} />
        {short ? (
          // The circle, cut LEAD frames in: what came before the cut plays at the end.
          <>
            <Sequence from={-LEAD} name="from the first question">
              <Parts segments={segments} ep={ep} short={short} />
            </Sequence>
            <Sequence from={duration - LEAD} durationInFrames={LEAD} name="back to the first question">
              <Parts segments={segments.slice(0, 1)} ep={ep} short={short} />
            </Sequence>
          </>
        ) : (
          <Parts segments={segments} ep={ep} />
        )}
        <Score ep={ep} name={short ? `short-${short.kind}` : 'long'} />
      </AbsoluteFill>
    </ThemeProvider>
  );
};

export const specOf = (p: EpisodeProps): ShortSpec | undefined => p.ep.shorts?.find((s) => s.kind === p.short) ?? p.ep.shorts?.[0];

export const LongVideo: React.FC<EpisodeProps> = ({ep}) => <Timeline ep={ep} />;
export const ShortVideo: React.FC<EpisodeProps> = (p) => <Timeline ep={p.ep} short={specOf(p)} />;
