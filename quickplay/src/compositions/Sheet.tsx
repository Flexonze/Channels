import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {cardColor, MediaTile} from '../brand/Media';
import {C, FONT, LEVEL_STYLE} from '../brand/tokens';
import type {Episode, Question} from '../episode/types';

// Contact sheet for review before rendering: every question's media exactly
// as the renderer will load it, with its number, level, answer and fact.
export const SHEET = {width: 1920, perPage: 20, perPageScreens: 12};

export const sheetPages = (ep: Episode) => {
  const per = ep.questions[0]?.media.kind === 'screens' ? SHEET.perPageScreens : SHEET.perPage;
  return Math.ceil(ep.questions.length / per);
};

const Tile: React.FC<{q: Question; n: number; w: number; short: boolean; teaser: boolean}> = ({q, n, w, short, teaser}) => {
  const lvl = LEVEL_STYLE[q.level];
  const mediaH = 210;
  return (
    <div style={{width: w, height: 345, border: `3px solid ${C.ink}`, borderRadius: 14, background: C.cream, overflow: 'hidden', position: 'relative', fontFamily: FONT}}>
      <div style={{height: mediaH, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, position: 'relative', background: cardColor(q.media)}}>
        {q.rival ? (
          [q.media, q.rival.media].map((m, i) => (
            <div key={i} style={{width: (w - 24) / 2, height: 180, position: 'relative', overflow: 'hidden', display: 'grid', placeItems: 'center'}}>
              <MediaTile media={m} size={170} />
            </div>
          ))
        ) : q.media.kind === 'screens' ? (
          q.media.srcs.map((src, i) => <Img key={i} src={staticFile(src)} style={{width: (w - 24) / 3, height: ((w - 24) / 3) * 0.5625, objectFit: 'cover'}} />)
        ) : (
          <MediaTile media={q.media} size={q.media.kind === 'emoji' ? w - 40 : 170} />
        )}
      </div>
      <div style={{padding: '8px 14px', borderTop: `3px solid ${C.ink}`}}>
        <div style={{display: 'flex', gap: 8, alignItems: 'center'}}>
          <span style={{fontWeight: 800, fontSize: 26}}>{n}</span>
          <span style={{background: lvl.bg, color: lvl.ink, borderRadius: 99, padding: '2px 10px', fontWeight: 700, fontSize: 16}}>{lvl.label}</span>
          {short && <span style={{background: C.ink, color: C.cream, borderRadius: 99, padding: '2px 10px', fontWeight: 700, fontSize: 16}}>short</span>}
          {teaser && <span style={{background: C.pink, color: C.ink, borderRadius: 99, padding: '2px 10px', fontWeight: 700, fontSize: 16}}>thumb</span>}
        </div>
        <div style={{fontWeight: 800, fontSize: 24, lineHeight: 1.1, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
          {q.answer}
          {q.year ? ` (${q.year})` : ''}
          {q.rival ? ` over ${q.rival.answer}` : ''}
        </div>
        {(q.claim || q.options || q.rival) && (
          <div style={{fontWeight: 700, fontSize: 15, lineHeight: 1.2, color: q.claim && q.claim !== q.answer ? '#C22' : '#2A5', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
            {q.claim ? (q.claim === q.answer ? 'real' : `fake: ${q.claim}?`) : q.options ? `or ${q.options.filter((o) => o !== q.answer).join(', ')}` : `${Math.round(q.value! / 1000)}k views against ${Math.round(q.rival!.value / 1000)}k`}
          </div>
        )}
        <div style={{fontWeight: 500, fontSize: 15, lineHeight: 1.2, marginTop: 2, color: '#5b5160', height: 36, overflow: 'hidden'}}>{q.fact ? `fact: ${q.fact}` : ''}</div>
      </div>
    </div>
  );
};

export const Sheet: React.FC<{ep: Episode; page: number}> = ({ep, page}) => {
  const screens = ep.questions[0]?.media.kind === 'screens';
  const per = screens ? SHEET.perPageScreens : SHEET.perPage;
  const cols = screens ? 3 : 5;
  const w = (SHEET.width - 40 - (cols - 1) * 16) / cols;
  const items = ep.questions.map((q, i) => ({q, i})).slice(page * per, (page + 1) * per);
  return (
    <AbsoluteFill style={{background: '#F3EEDF', padding: 20}}>
      <div style={{fontFamily: FONT, fontWeight: 800, fontSize: 30, marginBottom: 14, color: C.ink}}>
        {ep.id} · page {page + 1} of {sheetPages(ep)}
      </div>
      <div style={{display: 'flex', flexWrap: 'wrap', gap: 16}}>
        {items.map(({q, i}) => (
          <Tile key={i} q={q} n={i + 1} w={w} short={ep.shorts ? ep.shorts.some((s) => s.items.some((x) => x.q === i)) : !!ep.short?.picks.includes(i)} teaser={ep.teaser.includes(i)} />
        ))}
      </div>
    </AbsoluteFill>
  );
};
