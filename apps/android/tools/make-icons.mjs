// The Android launcher icons, drawn from PipReader's own logo (public/ghost.svg) on its cream background, at every
// screen density. Run from the repository: node apps/android/tools/make-icons.mjs
import sharp from 'sharp';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const svg = readFileSync(`${repo}public/ghost.svg`);
const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [density, px] of Object.entries(sizes)) {
  const dir = `${repo}apps/android/app/src/main/res/mipmap-${density}`;
  mkdirSync(dir, { recursive: true });
  await sharp(svg, { density: 600 }).resize(px, px).flatten({ background: '#F7F2E7' }).png().toFile(`${dir}/ic_launcher.png`);
}
console.log('launcher icons made');
