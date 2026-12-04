#!/usr/bin/env node
/**
 * Generates every app icon from the single source mascot (assets/mascot.svg):
 * PWA icons (192, 512), a maskable 512 (mascot inside the 80% safe zone), an SVG icon,
 * the 180px apple-touch-icon (opaque) and a 32px favicon. Output: apps/web/public/icons.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const BG = '#0a0b0d'; // dark brand background, matches manifest background_color
const OUT = resolve('apps/web/public/icons');
mkdirSync(OUT, { recursive: true });

const mascot = readFileSync(resolve('assets/mascot.svg'), 'utf8');
const inner = mascot.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

/** Square icon: background (rounded or full-bleed) with the mascot scaled to `scale` of the size. */
function iconSvg({ scale, radius, anchorBottom = false }) {
  const size = 512;
  const m = size * scale;
  const offset = (size - m) / 2;
  // Bust rises from the bottom edge for full tiles; centred (slightly low) inside safe zones.
  const y = anchorBottom ? size - m : offset + m * 0.04;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="${BG}"/>
  <g transform="translate(${offset} ${y}) scale(${m / 512})">${inner}</g>
</svg>`;
}

const standard = iconSvg({ scale: 0.9, radius: 96, anchorBottom: true });
const fullBleed = iconSvg({ scale: 0.9, radius: 0, anchorBottom: true });
// Maskable: platform masks may crop to a circle of 80% diameter; keep the mascot inside it.
const maskable = iconSvg({ scale: 0.7, radius: 0 });

const render = (svg, size, file) =>
  sharp(Buffer.from(svg), { density: 300 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(resolve(OUT, file));

writeFileSync(resolve(OUT, 'icon.svg'), standard);
await Promise.all([
  render(standard, 192, 'icon-192.png'),
  render(standard, 512, 'icon-512.png'),
  render(maskable, 512, 'maskable-512.png'),
  render(fullBleed, 180, 'apple-touch-icon.png'), // iOS rounds corners itself; must be opaque
  render(standard, 32, 'favicon-32.png'),
]);
console.log(`Icons written to ${OUT}`);
