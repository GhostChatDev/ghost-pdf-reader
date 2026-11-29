// Renders the Pip mascot logo (public/ghost.svg) into the PNG app icons that
// Android and iOS use when PipReader is installed. Runs before every build.
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export async function makeIcons() {
  const svg = readFileSync(`${root}public/ghost.svg`);
  for (const size of [192, 512]) {
    await sharp(svg, { density: 400 }).resize(size, size).png().toFile(`${root}public/icon-${size}.png`);
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await makeIcons();
