import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

/**
 * 高精度游戏精灵透明去底管线：
 * 1. 四周边界 BFS 泛洪去除外部纯白底；
 * 2. 连通域检测自动挖空弓弦夹角/戒指内孔等大面积纯白封闭空洞（>=180px），同时100%保留眼白/高光点；
 * 3. 双遍抗锯齿羽化 + 去白边颜色净化（Color Decontamination）；
 * 4. 自动裁切空白并底部对齐（方便脚底锚点 (0.5, 1.0) 做落地挤压呼吸动画！）。
 */
const rawDir = process.argv[2];
const outDir = process.argv[3];

if (!rawDir || !outDir) {
  console.error('Usage: node cutoutSprites.mjs <rawPngDir> <outPngDir>');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

for (const file of fs.readdirSync(rawDir)) {
  if (!file.endsWith('.png')) continue;
  const inPath = path.join(rawDir, file);
  const png = PNG.sync.read(fs.readFileSync(inPath));
  const { width: w, height: h, data } = png;

  const isExteriorWhite = (idx) => {
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum >= 224 && maxC - minC <= 38;
  };

  const isPurePocketWhite = (idx) => {
    return data[idx] >= 245 && data[idx + 1] >= 245 && data[idx + 2] >= 245;
  };

  const bgMask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushIfExt = (x, y) => {
    const p = y * w + x;
    if (bgMask[p]) return;
    if (isExteriorWhite(p * 4)) {
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfExt(x, 0);
    pushIfExt(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushIfExt(0, y);
    pushIfExt(w - 1, y);
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    if (cx > 0) pushIfExt(cx - 1, cy);
    if (cx + 1 < w) pushIfExt(cx + 1, cy);
    if (cy > 0) pushIfExt(cx, cy - 1);
    if (cy + 1 < h) pushIfExt(cx, cy + 1);
  }

  // 检测内部大面积纯白镂空洞（如弓弦与手臂之间、戒指中心圆孔），面积>=220像素才抠除，保护小高光点与眼睛
  const seenPocket = new Uint8Array(w * h);
  const compBuf = new Int32Array(w * h);
  for (let startP = 0; startP < w * h; startP++) {
    if (bgMask[startP] || seenPocket[startP] || !isPurePocketWhite(startP * 4)) continue;
    let cHead = 0;
    let cTail = 0;
    seenPocket[startP] = 1;
    compBuf[cTail++] = startP;

    while (cHead < cTail) {
      const cur = compBuf[cHead++];
      const cx = cur % w;
      const cy = (cur / w) | 0;
      const neighbors = [];
      if (cx > 0) neighbors.push(cur - 1);
      if (cx + 1 < w) neighbors.push(cur + 1);
      if (cy > 0) neighbors.push(cur - w);
      if (cy + 1 < h) neighbors.push(cur + w);

      for (const np of neighbors) {
        if (!bgMask[np] && !seenPocket[np] && isPurePocketWhite(np * 4)) {
          seenPocket[np] = 1;
          compBuf[cTail++] = np;
        }
      }
    }

    if (cTail >= 220 && cTail <= w * h * 0.25) {
      for (let i = 0; i < cTail; i++) {
        bgMask[compBuf[i]] = 1;
      }
    }
  }

  for (let p = 0; p < w * h; p++) {
    if (bgMask[p]) data[p * 4 + 3] = 0;
  }

  // 双遍边缘去白边净化
  for (let pass = 0; pass < 2; pass++) {
    const alphaSnap = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) alphaSnap[p] = data[p * 4 + 3];

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (alphaSnap[p] === 0) continue;
        const nearZero =
          alphaSnap[p - 1] === 0 ||
          alphaSnap[p + 1] === 0 ||
          alphaSnap[p - w] === 0 ||
          alphaSnap[p + w] === 0;
        if (!nearZero) continue;

        const idx = p * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (lum > 180) {
          const newA = Math.max(0, Math.min(255, Math.round(((245 - lum) / 68) * 255)));
          data[idx + 3] = newA;
          data[idx] = Math.round(data[idx] * 0.42);
          data[idx + 1] = Math.round(data[idx + 1] * 0.42);
          data[idx + 2] = Math.round(data[idx + 2] * 0.42);
        }
      }
    }
  }

  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const isIcon = file.startsWith('icon_') || file.startsWith('relic_');
  const isPet = file.startsWith('pet_');
  const outSize = file.includes('boss_') ? 448 : isIcon || isPet ? 256 : 320;
  const outPng = new PNG({ width: outSize, height: outSize });

  if (maxX > minX && maxY > minY) {
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const padRatio = 0.92;
    const scale = Math.min((outSize * padRatio) / bw, (outSize * padRatio) / bh);
    const dw = Math.round(bw * scale);
    const dh = Math.round(bh * scale);
    const offX = Math.round((outSize - dw) * 0.5);
    // 角色与怪物贴近底部对齐（留4%底边距），使 PixiJS 脚底锚点 (0.5, 0.96) 精准踩在石砖上！
    const offY =
      isIcon || isPet ? Math.round((outSize - dh) * 0.5) : Math.round(outSize * 0.96 - dh);

    for (let dy = 0; dy < dh; dy++) {
      const sy = Math.min(maxY, minY + Math.floor(dy / scale));
      for (let dx = 0; dx < dw; dx++) {
        const sx = Math.min(maxX, minX + Math.floor(dx / scale));
        const sIdx = (sy * w + sx) * 4;
        const ty = offY + dy;
        const tx = offX + dx;
        if (ty < 0 || ty >= outSize || tx < 0 || tx >= outSize) continue;
        const dIdx = (ty * outSize + tx) * 4;
        outPng.data[dIdx] = data[sIdx];
        outPng.data[dIdx + 1] = data[sIdx + 1];
        outPng.data[dIdx + 2] = data[sIdx + 2];
        outPng.data[dIdx + 3] = data[sIdx + 3];
      }
    }
  }

  fs.writeFileSync(path.join(outDir, file), PNG.sync.write(outPng));
  console.log(`Cutout complete: ${file} (${outSize}x${outSize})`);
}
