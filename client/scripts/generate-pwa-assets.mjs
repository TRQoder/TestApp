import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '../public');
const iconsDir = path.join(publicDir, 'icons');
const screenshotsDir = path.join(publicDir, 'screenshots');

fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(screenshotsDir, { recursive: true });

const createBrandSvg = ({ size = 512, maskable = false } = {}) => {
  const rx = maskable ? 0 : Math.round(size * 0.22);
  // Maskable icons require 80% safe circle (padding >= 20% all around), standard uses ~14% padding
  const pad = maskable ? size * 0.24 : size * 0.16;
  const inner = size - pad * 2;
  const s = inner / 24;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="ct-grad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#4338CA" />
      <stop offset="65%" stop-color="#4F46E5" />
      <stop offset="100%" stop-color="#7C3AED" />
    </linearGradient>
    <linearGradient id="ct-glow" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.18" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="${size}" height="${size}" rx="${rx}" fill="url(#ct-grad)" />
  <rect x="0" y="0" width="${size}" height="${Math.round(size * 0.55)}" rx="${rx}" fill="url(#ct-glow)" />
  <g transform="translate(${pad}, ${pad}) scale(${s})">
    <rect x="2.2" y="3.2" width="19.6" height="17.6" rx="3.4" fill="none" stroke="#FFFFFF" stroke-width="2" />
    <path d="M6.2 8.5h5.2M6.2 12h4.2M6.2 15.5h5.2" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" />
    <path d="M13.6 12.6l2.1 2.1 3.7-4.4" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
  </g>
</svg>`;
};

const createMobileScreenshotSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960">
  <rect width="540" height="960" fill="#F8FAFC" />
  <rect width="540" height="72" fill="#FFFFFF" />
  <line x1="0" y1="72" x2="540" y2="72" stroke="#E2E8F0" stroke-width="2" />
  <rect x="24" y="18" width="36" height="36" rx="8" fill="#4338CA" />
  <path d="M33 36l4 4 8-9" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
  <rect x="74" y="25" width="110" height="22" rx="6" fill="#0F172A" opacity="0.88" />
  <rect x="24" y="98" width="220" height="24" rx="6" fill="#0F172A" opacity="0.85" />
  <rect x="24" y="132" width="150" height="14" rx="4" fill="#64748B" opacity="0.55" />
  <rect x="24" y="172" width="492" height="156" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="44" y="194" width="120" height="22" rx="11" fill="#EEF2FF" />
  <rect x="44" y="232" width="310" height="22" rx="6" fill="#0F172A" opacity="0.85" />
  <rect x="44" y="268" width="190" height="16" rx="4" fill="#475569" opacity="0.55" />
  <rect x="372" y="256" width="124" height="44" rx="10" fill="#4338CA" />
  <rect x="24" y="348" width="492" height="156" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="44" y="370" width="140" height="22" rx="11" fill="#DCFCE7" />
  <rect x="44" y="408" width="290" height="22" rx="6" fill="#0F172A" opacity="0.85" />
  <rect x="44" y="444" width="210" height="16" rx="4" fill="#475569" opacity="0.55" />
  <rect x="24" y="524" width="236" height="124" rx="14" fill="#EEF2FF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="280" y="524" width="236" height="124" rx="14" fill="#F5F3FF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="0" y="886" width="540" height="74" fill="#FFFFFF" />
  <line x1="0" y1="886" x2="540" y2="886" stroke="#E2E8F0" stroke-width="2" />
  <rect x="64" y="904" width="84" height="38" rx="10" fill="#EEF2FF" />
  <rect x="228" y="904" width="84" height="38" rx="10" fill="#F1F5F9" />
  <rect x="392" y="904" width="84" height="38" rx="10" fill="#F1F5F9" />
</svg>`;

const createDesktopScreenshotSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <rect width="1280" height="720" fill="#F8FAFC" />
  <rect width="1280" height="68" fill="#FFFFFF" />
  <line x1="0" y1="68" x2="1280" y2="68" stroke="#E2E8F0" stroke-width="2" />
  <rect x="140" y="16" width="36" height="36" rx="8" fill="#4338CA" />
  <path d="M149 34l4 4 8-9" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
  <rect x="190" y="23" width="126" height="22" rx="6" fill="#0F172A" opacity="0.88" />
  <rect x="140" y="106" width="320" height="40" rx="10" fill="#0F172A" opacity="0.85" />
  <rect x="964" y="104" width="176" height="44" rx="10" fill="#4338CA" />
  <rect x="140" y="180" width="316" height="126" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="482" y="180" width="316" height="126" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="824" y="180" width="316" height="126" rx="14" fill="#EEF2FF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="140" y="336" width="486" height="180" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="654" y="336" width="486" height="180" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />
  <rect x="140" y="540" width="1000" height="120" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />
</svg>`;

const renderPng = (svgString, outPath) => {
  const resvg = new Resvg(svgString, { fitTo: { mode: 'original' } });
  const pngData = resvg.render().asPng();
  fs.writeFileSync(outPath, pngData);
  return pngData.length;
};

// Save scalable SVG favicon
fs.writeFileSync(path.join(publicDir, 'favicon.svg'), createBrandSvg({ size: 64, maskable: false }));

const targets = [
  { svg: createBrandSvg({ size: 32, maskable: false }), out: path.join(publicDir, 'favicon-32x32.png') },
  { svg: createBrandSvg({ size: 180, maskable: true }), out: path.join(iconsDir, 'apple-touch-icon.png') },
  { svg: createBrandSvg({ size: 192, maskable: false }), out: path.join(iconsDir, 'icon-192x192.png') },
  { svg: createBrandSvg({ size: 512, maskable: false }), out: path.join(iconsDir, 'icon-512x512.png') },
  { svg: createBrandSvg({ size: 192, maskable: true }), out: path.join(iconsDir, 'maskable-192x192.png') },
  { svg: createBrandSvg({ size: 512, maskable: true }), out: path.join(iconsDir, 'maskable-512x512.png') },
  { svg: createMobileScreenshotSvg(), out: path.join(screenshotsDir, 'mobile-home.png') },
  { svg: createDesktopScreenshotSvg(), out: path.join(screenshotsDir, 'desktop-home.png') },
];

for (const target of targets) {
  const bytes = renderPng(target.svg, target.out);
  console.log(`Generated ${path.relative(publicDir, target.out)} (${bytes} bytes)`);
}
