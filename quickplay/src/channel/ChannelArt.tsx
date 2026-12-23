import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {Bg, Burst, Card, Highlight, Sparkle, Sticker} from '../brand/primitives';
import {C, FONT, LINE} from '../brand/tokens';

// Channel avatar (800x800, shown as a circle) and banner (2560x1440).
// No third-party logos here: on the channel's own branding they'd read as
// a partnership. Flags, emoji and "?" cards stand in for the formats.

export type BannerVariant = 'center' | 'left';

const QCard: React.FC<{size: number; color?: string; rotate?: number; style?: React.CSSProperties; d?: number}> = ({size, color = C.blue, rotate = 0, style, d}) => (
  <Card w={size} h={size} color={color} d={d ?? size * 0.05} style={{transform: `rotate(${rotate}deg)`, borderWidth: Math.max(LINE, size * 0.03), borderRadius: size * 0.14, ...style}}>
    <div style={{fontFamily: FONT, fontWeight: 800, fontSize: size * 0.78, color: C.cream, lineHeight: 1, marginTop: -size * 0.04}}>?</div>
  </Card>
);

// Channel avatar, picked 2026-11-23: cream "qp" with the sticker outline and
// shadow, tilted, on butter yellow, with the pink marker highlight from the
// banner's wordmark.
export const Avatar: React.FC = () => (
  <AbsoluteFill style={{background: C.bg, display: 'grid', placeItems: 'center'}}>
    <div
      style={{
        fontFamily: FONT,
        fontWeight: 800,
        fontSize: 480,
        lineHeight: 1,
        letterSpacing: -24,
        color: C.cream,
        WebkitTextStroke: `28px ${C.ink}`,
        paintOrder: 'stroke fill',
        textShadow: `24px 24px 0 ${C.ink}`,
        transform: 'translateY(-70px) rotate(-6deg)',
      }}
    >
      <Highlight color={C.pink}>qp</Highlight>
    </div>
  </AbsoluteFill>
);

const Wordmark: React.FC<{size: number}> = ({size}) => (
  <div style={{fontFamily: FONT, fontWeight: 800, fontSize: size, lineHeight: 0.9, letterSpacing: -size * 0.045, color: C.ink, whiteSpace: 'nowrap'}}>
    quick<Highlight color={C.pink}>play</Highlight>
  </div>
);

const ImgCard: React.FC<{src: string; size: number; rotate: number; style: React.CSSProperties; fill?: boolean}> = ({src, size, rotate, style, fill}) => (
  <Card w={size} h={size} d={size * 0.05} style={{transform: `rotate(${rotate}deg)`, ...style}}>
    <Img
      src={staticFile(src)}
      style={
        fill
          ? {width: size * 0.78, height: size * 0.585, border: `5px solid ${C.ink}`, borderRadius: 10, objectFit: 'cover'}
          : {width: size * 0.72, height: size * 0.72}
      }
    />
  </Card>
);

// Safe areas, for checking: everything important inside the inner box.
export const BANNER_SAFE = {x: 507, y: 508, w: 1546, h: 423};

const SafeGuides: React.FC = () => (
  <>
    <div style={{position: 'absolute', left: 0, right: 0, top: BANNER_SAFE.y, height: BANNER_SAFE.h, border: '4px dashed rgba(28,21,37,0.5)'}} />
    <div style={{position: 'absolute', left: BANNER_SAFE.x, top: BANNER_SAFE.y, width: BANNER_SAFE.w, height: BANNER_SAFE.h, border: '6px dashed #FF5240'}} />
    <div style={{position: 'absolute', left: BANNER_SAFE.x + 12, top: BANNER_SAFE.y + BANNER_SAFE.h + 12, font: '700 34px Helvetica', color: '#FF5240'}}>visible everywhere</div>
    <div style={{position: 'absolute', left: 24, top: BANNER_SAFE.y + BANNER_SAFE.h + 12, font: '700 34px Helvetica', color: 'rgba(28,21,37,0.6)'}}>desktop</div>
    <div style={{position: 'absolute', left: 24, top: 24, font: '700 34px Helvetica', color: 'rgba(28,21,37,0.6)'}}>TV only above and below</div>
  </>
);

export const Banner: React.FC<{variant: BannerVariant; guides?: boolean}> = ({variant, guides}) => {
  const midY = BANNER_SAFE.y + BANNER_SAFE.h / 2;
  // Cards in the desktop strip on both sides, plus a few above and below for TV.
  const sides = (
    <>
      <ImgCard src="channel/br.svg" size={250} rotate={-8} fill style={{left: 110, top: midY - 190}} />
      <ImgCard src="channel/popcorn_3d.png" size={210} rotate={7} style={{left: 255, top: midY + 20}} />
      <QCard size={200} rotate={9} style={{left: 2120, top: midY - 200}} />
      <ImgCard src="channel/video_game_3d.png" size={240} rotate={-6} style={{left: 2260, top: midY - 20}} />
      <ImgCard src="channel/jp.svg" size={230} rotate={6} fill style={{left: 380, top: 150}} />
      <QCard size={210} rotate={-10} color={C.red} style={{left: 1950, top: 140}} />
      <ImgCard src="channel/clapper_board_3d.png" size={220} rotate={-5} style={{left: 820, top: 1090}} />
      <ImgCard src="channel/ca.svg" size={220} rotate={8} fill style={{left: 1600, top: 1100}} />
      <Sparkle size={110} style={{left: 640, top: 360}} />
      <Sparkle size={80} color={C.pink} style={{left: 1880, top: 1000}} />
      <Sparkle size={70} style={{left: 2440, top: 420}} />
      <Img src={staticFile('brand/thinking_face_3d.png')} style={{position: 'absolute', left: 2150, top: 1050, width: 220, height: 220, transform: 'rotate(10deg)'}} />
    </>
  );
  return (
    <AbsoluteFill>
      <Bg drift={false} />
      {sides}
      {variant === 'center' ? (
        <div style={{position: 'absolute', left: BANNER_SAFE.x, top: BANNER_SAFE.y, width: BANNER_SAFE.w, height: BANNER_SAFE.h, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 34}}>
          <Wordmark size={250} />
          <Sticker color={C.blue} ink={C.cream} size={52} rotate={-2}>
            a new quiz every day
          </Sticker>
        </div>
      ) : (
        <div style={{position: 'absolute', left: BANNER_SAFE.x + 40, top: BANNER_SAFE.y, width: BANNER_SAFE.w - 80, height: BANNER_SAFE.h, display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
          <div>
            <Wordmark size={230} />
            <div style={{marginTop: 30}}>
              <Sticker color={C.blue} ink={C.cream} size={48} rotate={-2}>
                a new quiz every day
              </Sticker>
            </div>
          </div>
          <div style={{position: 'relative', width: 440, height: 400}}>
            <QCard size={230} rotate={-8} style={{left: 0, top: 70}} />
            <ImgCard src="channel/popcorn_3d.png" size={210} rotate={8} style={{left: 200, top: 10}} />
            <Burst size={190} color={C.red} style={{left: 230, top: 210, transform: 'rotate(-10deg)'}}>
              <div style={{fontFamily: FONT, fontWeight: 800, color: C.cream, fontSize: 40, lineHeight: 0.9}}>
                keep
                <br />
                score!
              </div>
            </Burst>
          </div>
        </div>
      )}
      {guides && <SafeGuides />}
    </AbsoluteFill>
  );
};
