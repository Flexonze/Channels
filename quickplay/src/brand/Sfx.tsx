import React from 'react';
import {Html5Audio, Sequence, staticFile} from 'remotion';

export type SfxName = 'tick' | 'tick-last' | 'pop' | 'whoosh' | 'correct' | 'sting' | 'times-up' | 'coin' | 'buzz' | 'half' | 'level-2' | 'level-3' | 'level-4';

// Plays a sound effect at a frame relative to the enclosing Sequence.
export const Sfx: React.FC<{at: number; name: SfxName; volume?: number}> = ({at, name, volume = 0.8}) =>
  at < 0 ? null : (
    <Sequence from={Math.round(at)} durationInFrames={45} layout="none" name={`sfx ${name}`}>
      <Html5Audio src={staticFile(`audio/sfx/${name}.wav`)} volume={volume} />
    </Sequence>
  );
