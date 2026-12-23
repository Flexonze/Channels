import React from 'react';
import {Composition, Still} from 'remotion';
import {EpisodeProps, LongVideo, ShortVideo, specOf} from './compositions/Episode';
import {Sheet, SHEET} from './compositions/Sheet';
import {SAMPLE_EPISODE} from './episode/sample';
import {FPS, longTimeline, shortTimeline} from './episode/timeline';
import {ShortThumbnail, Thumbnail} from './scenes/Thumbnail';
import {labSheetSize, ThumbLab, ThumbLabSheet} from './scenes/ThumbnailLab';
import type {LabCast, LabVariant} from './episode/thumbs';
import {Avatar, Banner, BannerVariant} from './channel/ChannelArt';

// Every composition takes the episode as input props. Studio shows the
// sample; scripts/qp.ts renders real episodes from episodes/<id>/episode.json.
const SAMPLE: EpisodeProps = {ep: SAMPLE_EPISODE};
const SAMPLE_CAST: LabCast = {hero: SAMPLE_EPISODE.questions[0], extras: []};

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="Long"
      component={LongVideo}
      defaultProps={SAMPLE}
      calculateMetadata={({props}) => ({durationInFrames: longTimeline(props.ep).duration})}
      durationInFrames={300}
      fps={FPS}
      width={1920}
      height={1080}
    />
    <Composition
      id="Short"
      component={ShortVideo}
      defaultProps={SAMPLE}
      calculateMetadata={({props}) => ({durationInFrames: shortTimeline(props.ep, specOf(props)).duration})}
      durationInFrames={300}
      fps={FPS}
      width={1080}
      height={1920}
    />
    <Still id="Thumbnail" component={Thumbnail} defaultProps={SAMPLE} width={1280} height={720} />
    <Still id="ShortThumbnail" component={ShortThumbnail} defaultProps={SAMPLE} width={1080} height={1920} />
    {/* Thumbnail alternatives, rendered by scripts/thumb-lab.ts. */}
    <Still id="ThumbLab" component={ThumbLab} defaultProps={{...SAMPLE, cast: SAMPLE_CAST, variant: 'versus' as LabVariant}} width={1280} height={720} />
    <Still
      id="ThumbLabSheet"
      component={ThumbLabSheet}
      defaultProps={{...SAMPLE, cast: SAMPLE_CAST, variants: ['versus'] as LabVariant[]}}
      calculateMetadata={({props}) => labSheetSize(props.variants.length)}
      width={1360}
      height={1000}
    />
    <Still id="Avatar" component={Avatar} width={800} height={800} />
    <Still id="Banner" component={Banner} defaultProps={{variant: 'center' as BannerVariant, guides: false}} width={2560} height={1440} />
    <Still id="Sheet" component={Sheet} defaultProps={{...SAMPLE, page: 0}} width={SHEET.width} height={1500} />
  </>
);
