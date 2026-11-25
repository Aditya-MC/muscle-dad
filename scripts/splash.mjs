#!/usr/bin/env node
/**
 * Generates iOS apple-touch-startup-image splash screens (light and dark) for common iPhones
 * from assets/mascot.svg, and rewrites the <link> tags between the splash markers in
 * apps/web/index.html. Output: apps/web/public/splash.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

// [css width, css height, device pixel ratio]
const DEVICES = [
  [375, 667, 2], // SE 2nd/3rd gen, 8
  [414, 736, 3], // 8 Plus
  [375, 812, 3], // X, XS, 11 Pro, 12/13 mini (scaled)
  [360, 780, 3], // 12/13 mini
  [414, 896, 2], // XR, 11
  [414, 896, 3], // XS Max, 11 Pro Max
  [390, 844, 3], // 12, 13, 14
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [393, 852, 3], // 14 Pro, 15, 16
  [430, 932, 3], // 14 Pro Max, 15 Plus, 16 Plus
  [402, 874, 3], // 16 Pro
  [440, 956, 3], // 16 Pro Max
];
const THEMES = {
  light: { bg: '#e8ebee', text: '#14181c', media: 'light' },
  dark: { bg: '#101316', text: '#e8ecef', media: 'dark' },
};

const OUT = resolve('apps/web/public/splash');
mkdirSync(OUT, { recursive: true });
const mascot = readFileSync(resolve('assets/mascot.svg'), 'utf8');
const inner = mascot.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

function splashSvg(w, h, theme) {
  const m = Math.round(Math.min(w, h) * 0.42);
  const x = (w - m) / 2;
  const y = h * 0.4 - m / 2;
  const font = Math.round(m * 0.2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${theme.bg}"/>
  <g transform="translate(${x} ${y}) scale(${m / 512})">${inner}</g>
  <text x="${w / 2}" y="${y + m + font * 1.6}" text-anchor="middle" fill="${theme.text}"
    font-family="Barlow Condensed, Arial Narrow, Arial, sans-serif" font-weight="700" font-size="${font}">Muscle Dad</text>
</svg>`;
}

const links = [];
for (const [cw, ch, dpr] of DEVICES) {
  const w = cw * dpr;
  const h = ch * dpr;
  for (const [name, theme] of Object.entries(THEMES)) {
    const file = `splash-${w}x${h}-${name}.png`;
    await sharp(Buffer.from(splashSvg(w, h, theme)))
      .png({ compressionLevel: 9, palette: true })
      .toFile(resolve(OUT, file));
    links.push(
      `<link rel="apple-touch-startup-image" href="/splash/${file}" media="(device-width: ${cw}px) and (device-height: ${ch}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait) and (prefers-color-scheme: ${theme.media})" />`,
    );
  }
}

const indexPath = resolve('apps/web/index.html');
const html = readFileSync(indexPath, 'utf8');
const block = `<!--splash-->\n    ${links.join('\n    ')}\n    <!--/splash-->`;
const next = html.includes('<!--/splash-->')
  ? html.replace(/<!--splash-->[\s\S]*?<!--\/splash-->/, block)
  : html.replace('<!--splash-->', block);
writeFileSync(indexPath, next);
console.log(`${links.length} splash screens written to ${OUT}`);
