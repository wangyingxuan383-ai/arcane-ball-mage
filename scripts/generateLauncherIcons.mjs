import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const SRC_ICON =
  'C:\\Users\\Windows11\\.t3\\userdata\\providers\\antigravity\\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32\\antigravity-acp\\brain\\6c0cb551-2e27-4098-bfcf-470e4a6c93d3\\wizard_app_icon_v3_1796493288292.jpg';
const PUBLIC_ICON = 'D:\\new game\\public\\assets\\app_icon.jpg';
const RES_DIR = 'D:\\new game\\android\\app\\src\\main\\res';

const DENSITIES = [
  { folder: 'mipmap-mdpi', legacy: 48, fg: 108 },
  { folder: 'mipmap-hdpi', legacy: 72, fg: 162 },
  { folder: 'mipmap-xhdpi', legacy: 96, fg: 216 },
  { folder: 'mipmap-xxhdpi', legacy: 144, fg: 324 },
  { folder: 'mipmap-xxxhdpi', legacy: 192, fg: 432 },
];

async function main() {
  fs.copyFileSync(SRC_ICON, PUBLIC_ICON);

  const b64 = fs.readFileSync(SRC_ICON).toString('base64');
  const dataUrl = `data:image/jpeg;base64,${b64}`;

  const browser = await chromium.launch({ channel: 'chromium' });
  const page = await browser.newPage();

  const rendered = await page.evaluate(
    async ({ src, specs }) => {
      const img = new Image();
      img.src = src;
      await img.decode();

      const out = [];
      for (const d of specs) {
        // 1. Square Legacy Icon
        const cSq = document.createElement('canvas');
        cSq.width = d.legacy;
        cSq.height = d.legacy;
        const ctxSq = cSq.getContext('2d');
        ctxSq.imageSmoothingEnabled = true;
        ctxSq.imageSmoothingQuality = 'high';
        ctxSq.drawImage(img, 0, 0, d.legacy, d.legacy);

        // 2. Circular Legacy Icon
        const cRd = document.createElement('canvas');
        cRd.width = d.legacy;
        cRd.height = d.legacy;
        const ctxRd = cRd.getContext('2d');
        ctxRd.imageSmoothingEnabled = true;
        ctxRd.imageSmoothingQuality = 'high';
        ctxRd.beginPath();
        ctxRd.arc(d.legacy / 2, d.legacy / 2, d.legacy / 2, 0, Math.PI * 2);
        ctxRd.closePath();
        ctxRd.clip();
        ctxRd.drawImage(img, 0, 0, d.legacy, d.legacy);

        // 3. Adaptive Foreground (108dp canvas with safe 76% inset over #0E1542)
        const cFg = document.createElement('canvas');
        cFg.width = d.fg;
        cFg.height = d.fg;
        const ctxFg = cFg.getContext('2d');
        ctxFg.imageSmoothingEnabled = true;
        ctxFg.imageSmoothingQuality = 'high';
        ctxFg.fillStyle = '#0E1542';
        ctxFg.fillRect(0, 0, d.fg, d.fg);
        const pad = Math.round(d.fg * 0.11);
        const drawSize = d.fg - pad * 2;
        ctxFg.drawImage(img, pad, pad, drawSize, drawSize);

        out.push({
          folder: d.folder,
          sq: cSq.toDataURL('image/png').split(',')[1],
          rd: cRd.toDataURL('image/png').split(',')[1],
          fg: cFg.toDataURL('image/png').split(',')[1],
        });
      }
      return out;
    },
    { src: dataUrl, specs: DENSITIES },
  );

  for (const item of rendered) {
    const dir = path.join(RES_DIR, item.folder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), Buffer.from(item.sq, 'base64'));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), Buffer.from(item.rd, 'base64'));
    fs.writeFileSync(
      path.join(dir, 'ic_launcher_foreground.png'),
      Buffer.from(item.fg, 'base64'),
    );
  }

  await browser.close();
  console.log('Generated all 15 Android mipmap launcher PNGs + public/assets/app_icon.jpg!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
