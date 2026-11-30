// The app icons for iPhone, iPad and Mac, drawn from PipReader's own logo (public/ghost.svg) on its cream background,
// with no transparency (the App Store refuses icons with it). Run from the repository: node apps/apple/tools/make-app-icons.mjs
import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const out = `${repo}apps/apple/Shared/Assets.xcassets/AppIcon.appiconset/`;
const svg = readFileSync(`${repo}public/ghost.svg`);
const images = [{ idiom: 'universal', platform: 'ios', size: '1024x1024', filename: 'ios-1024.png' }];
for (const s of [16, 32, 128, 256, 512]) {
  for (const scale of [1, 2]) images.push({ idiom: 'mac', size: `${s}x${s}`, scale: `${scale}x`, filename: `mac-${s}@${scale}x.png` });
}
for (const img of images) {
  const px = img.idiom === 'mac' ? Number(img.size.split('x')[0]) * Number(img.scale[0]) : 1024;
  await sharp(svg, { density: 600 }).resize(px, px).flatten({ background: '#F7F2E7' }).removeAlpha().png().toFile(out + img.filename);
}
writeFileSync(`${out}Contents.json`, JSON.stringify({ images, info: { author: 'xcode', version: 1 } }, null, 2) + '\n');
console.log(`${images.length} icons in ${out}`);
