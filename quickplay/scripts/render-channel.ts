// Renders the channel art into out/channel/: avatar.png (800x800),
// banner.png (2560x1440) and banner-guides.png (same, with YouTube's safe
// areas drawn on for checking).
//   npx tsx scripts/render-channel.ts
import fs from 'node:fs';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import {ROOT} from './lib/util';

const out = path.join(ROOT, 'out', 'channel');
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});
const serveUrl = await bundle({entryPoint: path.join(ROOT, 'src', 'index.ts'), publicDir: path.join(ROOT, 'public')});
const jobs = [
  {id: 'Avatar', props: {}, file: 'avatar.png'},
  {id: 'Banner', props: {variant: 'center', guides: false}, file: 'banner.png'},
  {id: 'Banner', props: {variant: 'center', guides: true}, file: 'banner-guides.png'},
];
for (const j of jobs) {
  const composition = await selectComposition({serveUrl, id: j.id, inputProps: j.props});
  const file = path.join(out, j.file);
  await renderStill({composition, serveUrl, inputProps: j.props, output: file});
  console.log(file);
}
