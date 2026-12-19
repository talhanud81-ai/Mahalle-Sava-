import { FighterConfig } from './types';

export interface ProcessedPose {
  canvas: HTMLCanvasElement;
  flashCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  // Normalized anchor X (0..1) representing horizontal foot/body center so poses never jitter
  anchorX: number;
  ready: boolean;
}

export interface FighterSpriteSet {
  idle: ProcessedPose;
  crouch: ProcessedPose;
  punch: ProcessedPose;
  kick: ProcessedPose;
  special: ProcessedPose;
  walkA: ProcessedPose;
  walkB: ProcessedPose;
  walkC: ProcessedPose;
  koHit: ProcessedPose;
  koFall: ProcessedPose;
  koDown: ProcessedPose;
}

const spriteSetCache = new Map<string, FighterSpriteSet>();

// Logical CPS-1 Street Fighter II arcade sprite height (~96px tall drawn at ~280px = ~2.9x crisp pixels)
export const ARCADE_PIXEL_HEIGHT = 96;

// Subtle 2x2 ordered Bayer matrix for classic 16-bit CPS-1 shadow transitions
const BAYER_2X2 = [
  [-8, 6],
  [8, -6],
];

function emptyPose(): ProcessedPose {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  return {
    canvas: c,
    flashCanvas: c,
    width: 1,
    height: 1,
    anchorX: 0.5,
    ready: false,
  };
}

export function preloadFighterSprites(config: FighterConfig): FighterSpriteSet {
  const existing = spriteSetCache.get(config.id);
  if (existing) return existing;

  const set: FighterSpriteSet = {
    idle: emptyPose(),
    crouch: emptyPose(),
    punch: emptyPose(),
    kick: emptyPose(),
    special: emptyPose(),
    walkA: emptyPose(),
    walkB: emptyPose(),
    walkC: emptyPose(),
    koHit: emptyPose(),
    koFall: emptyPose(),
    koDown: emptyPose(),
  };
  spriteSetCache.set(config.id, set);

  // 1. Load upright narrow-stance idle sprite
  const swap = Boolean(config.beachPaletteSwap);
  const idleImg = new Image();
  idleImg.crossOrigin = 'anonymous';
  idleImg.onload = () => {
    try {
      const keyed = applyChromaKey(idleImg, config.chromaKey);
      set.idle = extractCrop(
        keyed.canvas,
        0,
        0,
        keyed.canvas.width - 1,
        keyed.canvas.height - 1,
        ARCADE_PIXEL_HEIGHT,
        swap,
      );
    } catch {
      // Keep graceful placeholder
    }
  };
  idleImg.src = config.sprite;

  // 1b. Load real crouching guard sprite at 72% standing arcade height for exact uniform pixel size!
  const crouchImg = new Image();
  crouchImg.crossOrigin = 'anonymous';
  crouchImg.onload = () => {
    try {
      const keyed = applyChromaKey(crouchImg, config.chromaKey);
      set.crouch = extractCrop(
        keyed.canvas,
        0,
        0,
        keyed.canvas.width - 1,
        keyed.canvas.height - 1,
        Math.round(ARCADE_PIXEL_HEIGHT * 0.72),
        swap,
      );
    } catch {
      // Fall back to idle if crouch fails
    }
  };
  crouchImg.src = config.crouchSprite;

  // 2. Load 3-pose action sprite sheet [punch | kick | special] via 2D connected components
  const sheetImg = new Image();
  sheetImg.crossOrigin = 'anonymous';
  sheetImg.onload = () => {
    try {
      const keyed = applyChromaKey(sheetImg, config.chromaKey);
      const boxes = detectConnectedPoseBoxes(keyed.canvas, 3).sort((a, b) => a.minX - b.minX);
      if (boxes.length === 3) {
        set.punch = extractMaskedPose(keyed.canvas, boxes[0], ARCADE_PIXEL_HEIGHT / Math.max(1, boxes[0].maxY - boxes[0].minY + 1), false, true, swap);
        set.kick = extractMaskedPose(keyed.canvas, boxes[1], ARCADE_PIXEL_HEIGHT / Math.max(1, boxes[1].maxY - boxes[1].minY + 1), false, true, swap);
        set.special = extractMaskedPose(keyed.canvas, boxes[2], ARCADE_PIXEL_HEIGHT / Math.max(1, boxes[2].maxY - boxes[2].minY + 1), false, true, swap);
      } else {
        const ranges = detectHorizontalPoseRanges(keyed.colOpaque, keyed.canvas.width);
        const h = keyed.canvas.height - 1;
        set.punch = extractCrop(keyed.canvas, ranges[0][0], 0, ranges[0][1], h, ARCADE_PIXEL_HEIGHT, swap);
        set.kick = extractCrop(keyed.canvas, ranges[1][0], 0, ranges[1][1], h, ARCADE_PIXEL_HEIGHT, swap);
        set.special = extractCrop(keyed.canvas, ranges[2][0], 0, ranges[2][1], h, ARCADE_PIXEL_HEIGHT, swap);
      }
    } catch {
      // Fall back to idle if sheet fails
    }
  };
  sheetImg.src = config.poseSheet;

  // 3. Load 3-frame walk-cycle sprite sheet [walkA | walkB (passing) | walkC] via 2D connected components
  const walkImg = new Image();
  walkImg.crossOrigin = 'anonymous';
  walkImg.onload = () => {
    try {
      const keyed = applyChromaKey(walkImg, config.chromaKey);
      const boxes = detectConnectedPoseBoxes(keyed.canvas, 3).sort((a, b) => a.minX - b.minX);
      if (boxes.length === 3) {
        set.walkA = extractMaskedPose(keyed.canvas, boxes[0], ARCADE_PIXEL_HEIGHT / Math.max(1, boxes[0].maxY - boxes[0].minY + 1), false, true, swap);
        set.walkB = extractMaskedPose(keyed.canvas, boxes[1], ARCADE_PIXEL_HEIGHT / Math.max(1, boxes[1].maxY - boxes[1].minY + 1), false, true, swap);
        set.walkC = extractMaskedPose(keyed.canvas, boxes[2], ARCADE_PIXEL_HEIGHT / Math.max(1, boxes[2].maxY - boxes[2].minY + 1), false, true, swap);
      } else {
        const ranges = detectHorizontalPoseRanges(keyed.colOpaque, keyed.canvas.width);
        const h = keyed.canvas.height - 1;
        set.walkA = extractCrop(keyed.canvas, ranges[0][0], 0, ranges[0][1], h, ARCADE_PIXEL_HEIGHT, swap);
        set.walkB = extractCrop(keyed.canvas, ranges[1][0], 0, ranges[1][1], h, ARCADE_PIXEL_HEIGHT, swap);
        set.walkC = extractCrop(keyed.canvas, ranges[2][0], 0, ranges[2][1], h, ARCADE_PIXEL_HEIGHT, swap);
      }
    } catch {
      // Fall back to idle if walk sheet fails
    }
  };
  walkImg.src = config.walkSheet;

  // 4. Load 3-pose KO/death sheet using 2D connected components (handles overlapping fall/lying X spans!)
  const koImg = new Image();
  koImg.crossOrigin = 'anonymous';
  koImg.onload = () => {
    try {
      const keyed = applyChromaKey(koImg, config.chromaKey);
      const boxes = detectConnectedPoseBoxes(keyed.canvas, 3);
      if (boxes.length === 3) {
        // Sort by leftmost X -> koHit is the upright staggering pose on the left
        const byX = [...boxes].sort((a, b) => a.minX - b.minX);
        const hitBox = byX[0];
        // Between remaining two, the one lower on the ground (higher maxY & flatter aspect) is koDown
        const rest = byX.slice(1).sort((a, b) => {
          const aFlat = (a.maxX - a.minX) / Math.max(1, a.maxY - a.minY);
          const bFlat = (b.maxX - b.minX) / Math.max(1, b.maxY - b.minY);
          return bFlat - aFlat;
        });
        const downBox = rest[0];
        const fallBox = rest[1];

        // Single uniform scale based on upright stagger height so falling/lying bodies keep exact proportions!
        const hitH = Math.max(1, hitBox.maxY - hitBox.minY + 1);
        const uniformScale = ARCADE_PIXEL_HEIGHT / hitH;

        set.koHit = extractMaskedPose(keyed.canvas, hitBox, uniformScale, false, true, swap);
        set.koFall = extractMaskedPose(keyed.canvas, fallBox, uniformScale, false, false, swap);
        set.koDown = extractMaskedPose(
          keyed.canvas,
          downBox,
          uniformScale,
          Boolean(config.flipKoDown),
          false,
          swap,
        );
      }
    } catch {
      // Fall back safely if KO sheet fails
    }
  };
  koImg.src = config.koSheet;

  return set;
}

function applyChromaKey(
  img: HTMLImageElement,
  chromaKey: 'green' | 'magenta',
): { canvas: HTMLCanvasElement; colOpaque: Int32Array } {
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = srcW;
  tmpCanvas.height = srcH;
  const ctx = tmpCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not acquire 2D context for chroma keying');

  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, srcW, srcH);
  const data = imageData.data;

  const cornerR = data[0];
  const cornerG = data[1];
  const cornerB = data[2];
  const colOpaque = new Int32Array(srcW);

  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const idx = (y * srcW + x) * 4;
      let r = data[idx];
      let g = data[idx + 1];
      let b = data[idx + 2];

      let keyStrength = 0;
      if (chromaKey === 'green') {
        const gDominance = g - Math.max(r, b);
        const cornerDist = Math.hypot(r - cornerR, g - cornerG, b - cornerB);
        if (cornerDist < 95 || gDominance > 50) {
          keyStrength = 1;
        } else if (gDominance > 16) {
          keyStrength = Math.min(1, (gDominance - 16) / 34);
        }
        // Remove green edge fringe around hair, headbands, and boots
        if (gDominance > 6) {
          g = Math.min(g, Math.max(r, b) * 1.03);
          data[idx + 1] = g;
        }
      } else {
        const mDominance = Math.min(r, b) - g;
        const cornerDist = Math.hypot(r - cornerR, g - cornerG, b - cornerB);
        if (cornerDist < 102 || mDominance > 54) {
          keyStrength = 1;
        } else if (mDominance > 16) {
          keyStrength = Math.min(1, (mDominance - 16) / 38);
        }
        // Remove magenta fringe from white sneakers & teal jacket
        if (mDominance > 8 && keyStrength > 0) {
          const rbCap = Math.min(255, g + 18);
          r = Math.min(r, rbCap);
          b = Math.min(b, rbCap);
          data[idx] = r;
          data[idx + 2] = b;
        }
      }

      const alpha = Math.round((1 - keyStrength) * 255);
      data[idx + 3] = alpha;
      if (alpha > 110) {
        colOpaque[x]++;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return { canvas: tmpCanvas, colOpaque };
}

interface PoseComponentBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
  label: number;
  labels: Int32Array;
  gridW: number;
  gridH: number;
  step: number;
}

// Fast 2D connected-components detector (downsampled 4x for ~1ms execution)
// Cleanly isolates sprites even when two poses overlap horizontally (like airborne fall above lying KO!)
function detectConnectedPoseBoxes(srcCanvas: HTMLCanvasElement, targetCount: number): PoseComponentBox[] {
  const step = 4;
  const srcW = srcCanvas.width;
  const srcH = srcCanvas.height;
  const gridW = Math.ceil(srcW / step);
  const gridH = Math.ceil(srcH / step);

  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const data = ctx.getImageData(0, 0, srcW, srcH).data;

  const mask = new Uint8Array(gridW * gridH);
  for (let gy = 0; gy < gridH; gy++) {
    const sy = Math.min(srcH - 1, gy * step);
    for (let gx = 0; gx < gridW; gx++) {
      const sx = Math.min(srcW - 1, gx * step);
      if (data[(sy * srcW + sx) * 4 + 3] > 110) {
        mask[gy * gridW + gx] = 1;
      }
    }
  }

  const labels = new Int32Array(gridW * gridH);
  const comps: PoseComponentBox[] = [];
  const queue = new Int32Array(gridW * gridH);
  let currentLabel = 0;

  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      const startIdx = gy * gridW + gx;
      if (!mask[startIdx] || labels[startIdx]) continue;

      currentLabel++;
      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      labels[startIdx] = currentLabel;

      let minGX = gx;
      let maxGX = gx;
      let minGY = gy;
      let maxGY = gy;
      let area = 0;

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % gridW;
        const cy = (idx - cx) / gridW;
        area++;
        if (cx < minGX) minGX = cx;
        if (cx > maxGX) maxGX = cx;
        if (cy < minGY) minGY = cy;
        if (cy > maxGY) maxGY = cy;

        // 8-neighbor flood fill so thin headbands/laces stay attached to the body
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= gridH) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= gridW) continue;
            const nIdx = ny * gridW + nx;
            if (mask[nIdx] && !labels[nIdx]) {
              labels[nIdx] = currentLabel;
              queue[tail++] = nIdx;
            }
          }
        }
      }

      if (area > 40) {
        comps.push({
          minX: Math.max(0, minGX * step - step),
          minY: Math.max(0, minGY * step - step),
          maxX: Math.min(srcW - 1, maxGX * step + step),
          maxY: Math.min(srcH - 1, maxGY * step + step),
          area,
          label: currentLabel,
          labels,
          gridW,
          gridH,
          step,
        });
      }
    }
  }

  return comps.sort((a, b) => b.area - a.area).slice(0, targetCount);
}

function extractMaskedPose(
  srcCanvas: HTMLCanvasElement,
  box: PoseComponentBox,
  uniformScale: number,
  flipX: boolean,
  isUprightAnchor: boolean,
  beachPaletteSwap = false,
): ProcessedPose {
  const cropW = Math.max(1, box.maxX - box.minX + 1);
  const cropH = Math.max(1, box.maxY - box.minY + 1);

  // Isolate strictly this connected component so overlapping neighbor corners never leak in!
  const isolated = document.createElement('canvas');
  isolated.width = cropW;
  isolated.height = cropH;
  const ictx = isolated.getContext('2d', { willReadFrequently: true });
  if (!ictx) return emptyPose();

  if (flipX) {
    ictx.translate(cropW, 0);
    ictx.scale(-1, 1);
  }
  ictx.drawImage(srcCanvas, box.minX, box.minY, cropW, cropH, 0, 0, cropW, cropH);

  const img = ictx.getImageData(0, 0, cropW, cropH);
  const data = img.data;
  const { labels, gridW, gridH, step, label } = box;

  for (let y = 0; y < cropH; y++) {
    const sy = box.minY + y;
    const gy = Math.min(gridH - 1, Math.floor(sy / step));
    for (let x = 0; x < cropW; x++) {
      const sx = flipX ? box.maxX - x : box.minX + x;
      const gx = Math.min(gridW - 1, Math.floor(sx / step));
      // Allow a 1-cell border around the component so anti-aliased edges survive intact
      const owned =
        labels[gy * gridW + gx] === label ||
        (gx > 0 && labels[gy * gridW + gx - 1] === label) ||
        (gx < gridW - 1 && labels[gy * gridW + gx + 1] === label) ||
        (gy > 0 && labels[(gy - 1) * gridW + gx] === label) ||
        (gy < gridH - 1 && labels[(gy + 1) * gridW + gx] === label);
      if (!owned) {
        data[(y * cropW + x) * 4 + 3] = 0;
      }
    }
  }
  ictx.putImageData(img, 0, 0);

  const targetW = Math.max(12, Math.round(cropW * uniformScale));
  const targetH = Math.max(12, Math.round(cropH * uniformScale));
  return pixelizeCanvas(
    isolated,
    0,
    0,
    cropW,
    cropH,
    targetW,
    targetH,
    isUprightAnchor,
    beachPaletteSwap,
  );
}

// Finds the 3 separate pose spans on a horizontal sprite sheet using empty column gaps.
function detectHorizontalPoseRanges(
  colOpaque: Int32Array,
  width: number,
): Array<[number, number]> {
  const rawSpans: Array<[number, number]> = [];
  let inSpan = false;
  let start = 0;
  let gap = 0;

  for (let x = 0; x < width; x++) {
    const active = colOpaque[x] > 6;
    if (active) {
      if (!inSpan) {
        inSpan = true;
        start = x;
      }
      gap = 0;
    } else if (inSpan) {
      gap++;
      if (gap > 10) {
        rawSpans.push([start, x - gap]);
        inSpan = false;
      }
    }
  }
  if (inSpan) {
    rawSpans.push([start, width - 1]);
  }

  const bodySpans = rawSpans.filter(([a, b]) => b - a > width * 0.08);
  if (bodySpans.length === 3) {
    return bodySpans;
  }

  if (bodySpans.length > 3) {
    return bodySpans
      .sort((u, v) => (v[1] - v[0]) - (u[1] - u[0]))
      .slice(0, 3)
      .sort((u, v) => u[0] - v[0]);
  }

  const t = Math.floor(width / 3);
  return [
    [0, t - 1],
    [t, t * 2 - 1],
    [t * 2, width - 1],
  ];
}

function extractCrop(
  srcCanvas: HTMLCanvasElement,
  rangeX0: number,
  rangeY0: number,
  rangeX1: number,
  rangeY1: number,
  targetPixelHeight: number,
  beachPaletteSwap = false,
): ProcessedPose {
  const spanW = Math.max(1, rangeX1 - rangeX0 + 1);
  const spanH = Math.max(1, rangeY1 - rangeY0 + 1);
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return emptyPose();

  const img = ctx.getImageData(rangeX0, rangeY0, spanW, spanH);
  const data = img.data;

  let minX = spanW;
  let maxX = 0;
  let minY = spanH;
  let maxY = 0;

  for (let y = 0; y < spanH; y++) {
    for (let x = 0; x < spanW; x++) {
      if (data[(y * spanW + x) * 4 + 3] > 110) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (minX >= maxX || minY >= maxY) {
    return emptyPose();
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const pixH = targetPixelHeight;
  const pixW = Math.max(12, Math.round((cropW / cropH) * pixH));

  return pixelizeCanvas(
    srcCanvas,
    rangeX0 + minX,
    rangeY0 + minY,
    cropW,
    cropH,
    pixW,
    pixH,
    true,
    beachPaletteSwap,
  );
}

// Shared CPS-1 arcade pixelizer: area-downsample -> hard alpha -> warm 16-bit palette quantization -> 1px dark espresso outline
function pixelizeCanvas(
  srcCanvas: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  pixW: number,
  pixH: number,
  useFootAnchor: boolean,
  beachPaletteSwap = false,
): ProcessedPose {
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = pixW;
  smallCanvas.height = pixH;
  const sctx = smallCanvas.getContext('2d', { willReadFrequently: true });
  if (!sctx) return emptyPose();
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, pixW, pixH);

  const outW = pixW + 2;
  const outH = pixH + 2;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!octx) return emptyPose();

  const srcData = sctx.getImageData(0, 0, pixW, pixH).data;

  // Optional CPS-1 palette swap for Deniz: transforms Ece's red jacket/blue jeans into
  // coral-red & white athletic swimwear with hip-hugging swim bottoms and sun-kissed tanned legs!
  let torsoDist: Int16Array | null = null;
  if (beachPaletteSwap) {
    torsoDist = new Int16Array(pixW * pixH).fill(999);
    const q = new Int32Array(pixW * pixH);
    let head = 0;
    let tail = 0;
    for (let y = 0; y < pixH; y++) {
      for (let x = 0; x < pixW; x++) {
        const si = (y * pixW + x) * 4;
        if (srcData[si + 3] < 118) continue;
        const r = srcData[si];
        const g = srcData[si + 1];
        const b = srcData[si + 2];
        // Bright white tank shirt & lower red jacket hem act as exact hip/waist seeds across ALL poses
        const isWhiteShirt = r > 195 && g > 195 && b > 195;
        const isRedTop = r > 110 && r - g > 42 && r - b > 38;
        if (isWhiteShirt || isRedTop) {
          const idx = y * pixW + x;
          torsoDist[idx] = 0;
          q[tail++] = idx;
        }
      }
    }
    const maxBottomDist = Math.max(9, Math.round(ARCADE_PIXEL_HEIGHT * 0.14));
    while (head < tail) {
      const idx = q[head++];
      const d = torsoDist[idx];
      if (d >= maxBottomDist + 2) continue;
      const cx = idx % pixW;
      const cy = (idx - cx) / pixW;
      const neighbors = [
        cx > 0 ? idx - 1 : -1,
        cx < pixW - 1 ? idx + 1 : -1,
        cy > 0 ? idx - pixW : -1,
        cy < pixH - 1 ? idx + pixW : -1,
      ];
      for (const n of neighbors) {
        if (n < 0 || torsoDist[n] <= d + 1) continue;
        if (srcData[n * 4 + 3] < 118) continue;
        const nr = srcData[n * 4];
        const ng = srcData[n * 4 + 1];
        const nb = srcData[n * 4 + 2];
        const nLum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        // Propagate strictly through blue denim pixels so red hand-wraps near hands never leak onto ankles
        if (nb >= nr + 4 && nLum >= 36 && nLum <= 148) {
          torsoDist[n] = d + 1;
          q[tail++] = n;
        }
      }
    }
  }

  const outImg = octx.createImageData(outW, outH);
  const out = outImg.data;
  const solid = new Uint8Array(outW * outH);

  let footSumX = 0;
  let footCount = 0;
  const anchorStartY = useFootAnchor ? Math.floor(pixH * 0.45) : 0;

  for (let y = 0; y < pixH; y++) {
    for (let x = 0; x < pixW; x++) {
      const si = (y * pixW + x) * 4;
      const a = srcData[si + 3];
      if (a < 118) continue;

      let r = srcData[si];
      let g = srcData[si + 1];
      let b = srcData[si + 2];

      if (beachPaletteSwap && torsoDist) {
        const lum0 = 0.299 * r + 0.587 * g + 0.114 * b;
        const isDenim = b >= r + 4 && b >= g - 4 && lum0 >= 36 && lum0 <= 148;
        const isRedCloth = r > 90 && r - g > 38 && r - b > 34;
        if (isDenim) {
          const dist = torsoDist[y * pixW + x];
          const swimCut = Math.max(9, Math.round(ARCADE_PIXEL_HEIGHT * 0.12));
          if (dist <= swimCut) {
            // Coral-red sporty athletic swim bottoms matching the top
            const shade = Math.max(0.55, Math.min(1.25, lum0 / 82));
            r = Math.min(255, Math.round(238 * shade));
            g = Math.min(255, Math.round(76 * shade));
            b = Math.min(255, Math.round(70 * shade));
          } else {
            // Sun-kissed golden-tan beach skin tones preserving shading & ink lines
            const shade = Math.max(0.58, Math.min(1.2, lum0 / 80));
            r = Math.min(255, Math.round(228 * shade));
            g = Math.min(255, Math.round(166 * shade));
            b = Math.min(255, Math.round(122 * shade));
          }
        } else if (isRedCloth) {
          // Bright sunny coral-red swimsuit top
          r = Math.min(255, Math.round(r * 1.12 + 24));
          g = Math.min(255, Math.round(g * 1.15 + 24));
          b = Math.min(255, Math.round(b * 1.08 + 20));
        }
      }

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = 1.18;
      r = lum + (r - lum) * sat;
      g = lum + (g - lum) * sat;
      b = lum + (b - lum) * sat;

      const contrast = 1.12;
      r = (r - 128) * contrast + 132;
      g = (g - 128) * contrast + 130;
      b = (b - 128) * contrast + 126;

      const bias = BAYER_2X2[y & 1][x & 1];
      const step = 34;
      r = Math.max(0, Math.min(255, Math.round((r + bias) / step) * step));
      g = Math.max(0, Math.min(255, Math.round((g + bias) / step) * step));
      b = Math.max(0, Math.min(255, Math.round((b + bias) / step) * step));

      if (r <= 34 && g <= 34 && b <= 34) {
        r = 28;
        g = 16;
        b = 12;
      }

      const ox = x + 1;
      const oy = y + 1;
      const oi = (oy * outW + ox) * 4;
      out[oi] = r;
      out[oi + 1] = g;
      out[oi + 2] = b;
      out[oi + 3] = 255;
      solid[oy * outW + ox] = 1;

      if (y >= anchorStartY) {
        footSumX += ox;
        footCount++;
      }
    }
  }

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const idx = y * outW + x;
      if (solid[idx]) continue;

      const hasNeighbor =
        (x > 0 && solid[idx - 1]) ||
        (x < outW - 1 && solid[idx + 1]) ||
        (y > 0 && solid[idx - outW]) ||
        (y < outH - 1 && solid[idx + outW]);

      if (hasNeighbor) {
        const oi = idx * 4;
        out[oi] = 26;
        out[oi + 1] = 15;
        out[oi + 2] = 11;
        out[oi + 3] = 255;
      }
    }
  }

  octx.putImageData(outImg, 0, 0);

  const anchorX = useFootAnchor
    ? footCount > 0
      ? Math.max(0.28, Math.min(0.72, footSumX / footCount / outW))
      : 0.48
    : 0.5;

  const flashCanvas = document.createElement('canvas');
  flashCanvas.width = outW;
  flashCanvas.height = outH;
  const fctx = flashCanvas.getContext('2d');
  if (!fctx) return emptyPose();
  fctx.imageSmoothingEnabled = false;
  fctx.drawImage(outCanvas, 0, 0);
  fctx.globalCompositeOperation = 'source-in';
  fctx.fillStyle = '#fff0c8';
  fctx.fillRect(0, 0, outW, outH);
  fctx.globalCompositeOperation = 'source-over';

  return {
    canvas: outCanvas,
    flashCanvas,
    width: outW,
    height: outH,
    anchorX,
    ready: true,
  };
}
