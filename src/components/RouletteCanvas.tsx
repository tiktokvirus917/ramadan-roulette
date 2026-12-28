import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { PotBowlSlot, PotNumber, RouletteEntry, SpinPhase } from '../types';
import { containsArabic } from '../i18n';
import { soundEngine } from '../audio/soundEngine';

import palaceBackdropUrl from '../assets/images/lion_eyes_dark_arena_1798389736817.jpg';
import crystalBowlUrl from '../assets/images/crystal_draw_bowl_1798389118736.jpg';
import handStirUrl from '../assets/images/black_gloved_hand_stir_full_1798389738269.jpg';
import handPinchUrl from '../assets/images/black_gloved_hand_pinch_full_1798389737337.jpg';
import parchmentCardUrl from '../assets/images/parchment_draw_card_1798389118725.jpg';

export interface RouletteCanvasHandle {
  spin: (targetPot?: PotNumber, directEntries?: RouletteEntry[]) => boolean;
  resetToIdle: () => void;
}

interface RouletteCanvasProps {
  entries: RouletteEntry[];
  pots?: PotBowlSlot[];
  activePot?: PotNumber;
  onSelectPot?: (pot: PotNumber) => void;
  onPhaseChange: (phase: SpinPhase) => void;
  onSpinComplete: (winner: RouletteEntry) => void;
  onCanvasSpinRequest: (pot?: PotNumber) => void;
}

const TWO_PI = Math.PI * 2;
const SPARK_COUNT = 72;
const MAX_SLIPS_PER_POT = 8;
const POT_COUNT = 8;
const CHAMPIONSHIP_LOGO_PATH = '/assets/aistudio/__________________84__990af425.png';

const ANTICIPATION_DURATION = 0.45;
const STIR_END = 2.75;
const PICK_END = 3.68;
const UNFOLD_END = 4.92;

interface BowlGeometry {
  potIndex: number; // 0..7
  pot: PotNumber; // 1..8
  cx: number;
  cy: number;
  bowlRx: number;
  bowlRy: number;
  rimY: number;
  rimRx: number;
  rimRy: number;
  daisY: number;
  bowlImgSize: number;
  bowlImgX: number;
  bowlImgY: number;
}

interface PaperSlip {
  entryIndex: number;
  x: number; // normalized [-1..1] inside crystal bowl interior
  y: number; // normalized [-0.4..0.8] inside crystal bowl interior
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  flipPhase: number;
  flipVel: number;
  scale: number;
  tintVariant: number;
  foldSeed: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  isWhite: boolean;
}

interface CrystalBowlBuffers {
  pedestalAndBack: HTMLCanvasElement;
  frontGlass: HTMLCanvasElement;
}

interface HandSpriteBuffer {
  canvas: HTMLCanvasElement;
  anchorXNorm: number; // normalized [0..1] X of pinch/fingertip anchor
  anchorYNorm: number; // normalized [0..1] Y of pinch/fingertip anchor
}

interface NormalizedEyeAnchor {
  nx: number;
  ny: number;
  nrx: number;
  nry: number;
}

interface EyeSocketSpec {
  localX: number; // X offset of eye patch center from face pivot in CSS px
  localY: number; // Y offset of eye patch center from face pivot in CSS px
  boxW: number; // Patch width in CSS px
  boxH: number; // Patch height in CSS px
  eyeW: number; // Real eye opening width in CSS px
  eyeH: number; // Real eye opening height in CSS px
  rx: number; // Normalized aura radius X in CSS px
  ry: number; // Normalized aura radius Y in CSS px
  maskCanvas: HTMLCanvasElement;
  irisCanvas: HTMLCanvasElement;
  upperLidCanvas: HTMLCanvasElement;
  lowerLidCanvas: HTMLCanvasElement;
  scratchCanvas: HTMLCanvasElement;
}

interface LionRigBuffers {
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
  pivotX: number;
  pivotY: number;
  maneLayer: HTMLCanvasElement;
  faceLayer: HTMLCanvasElement;
  leftEye: EyeSocketSpec;
  rightEye: EyeSocketSpec;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.65;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Computes central anchor geometry used to align the Palace Arena Lion Backdrop & Main Dais.
 */
function getBowlGeometry(w: number, h: number): BowlGeometry {
  const cx = w / 2;
  const topSafe = 74;
  const bottomSafe = 96;
  const usableH = Math.max(290, h - topSafe - bottomSafe);

  const widthCap = w < 640 ? w * 0.41 : w < 1024 ? w * 0.30 : w * 0.225;
  const bowlRx = Math.max(102, Math.min(usableH * 0.325, widthCap));
  const bowlRy = bowlRx * 0.72;

  const bowlImgSize = bowlRx * 2.42;
  const daisY = clamp(h - 120, h * 0.75, h * 0.855);
  const bowlImgY = daisY - bowlImgSize * 0.90;
  const bowlImgX = cx - bowlImgSize / 2;

  const cy = bowlImgY + bowlImgSize * 0.425;
  const rimY = bowlImgY + bowlImgSize * 0.228;
  const rimRx = bowlImgSize * 0.382;
  const rimRy = bowlImgSize * 0.072;

  return {
    potIndex: 0,
    pot: 1,
    cx,
    cy,
    bowlRx,
    bowlRy,
    rimY,
    rimRx,
    rimRy,
    daisY,
    bowlImgSize,
    bowlImgX,
    bowlImgY,
  };
}

interface CarouselOrbitMetrics {
  orbitCx: number;
  orbitCy: number;
  orbitRx: number;
  orbitRy: number;
  baseBowlRx: number;
}

function getCarouselOrbitMetrics(w: number, h: number): CarouselOrbitMetrics {
  const orbitCx = w * 0.5;
  const frontDaisY = clamp(h - 140, h * 0.72, h * 0.825);
  const backDaisY = clamp(h * 0.455, 290, frontDaisY - 170);
  const orbitCy = (frontDaisY + backDaisY) * 0.5;
  const orbitRy = Math.max(76, (frontDaisY - backDaisY) * 0.5);
  const orbitRx = clamp(w * 0.37, Math.min(126, w * 0.34), Math.min(510, w * 0.395));
  const baseBowlRx = clamp(Math.min(w * 0.066, h * 0.112), 34, 80);
  return { orbitCx, orbitCy, orbitRx, orbitRy, baseBowlRx };
}

/**
 * Computes 3D circular orbital carousel layout for ALL 8 Cut-Crystal Draw Bowls.
 * All 8 bowls remain simultaneously visible around an inclined ellipse in front of the Royal Lion,
 * smoothly orbiting in circular motion whenever switching between Pots 1..8.
 */
function getCarouselBowlGeometries(
  w: number,
  h: number,
  carouselAngle: number,
  hoveredPotIdx: number
): BowlGeometry[] {
  const result: BowlGeometry[] = [];
  const { orbitCx, orbitCy, orbitRx, orbitRy, baseBowlRx } = getCarouselOrbitMetrics(w, h);

  for (let i = 0; i < POT_COUNT; i++) {
    const theta = Math.PI * 0.5 + (i * TWO_PI) / POT_COUNT - carouselAngle;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // depth01: 0 = back apex, 1 = front spotlight center
    const depth01 = (sinT + 1) * 0.5;
    const perspScale = lerp(0.58, 1.18, Math.pow(depth01, 0.86));
    const hoverScale = i === hoveredPotIdx ? 1.06 : 1;

    const bowlRx = baseBowlRx * perspScale * hoverScale;
    const bowlRy = bowlRx * 0.72;
    const bowlImgSize = bowlRx * 2.42;

    const cx = orbitCx + cosT * orbitRx;
    const daisY = orbitCy + sinT * orbitRy;
    const bowlImgY = daisY - bowlImgSize * 0.90;
    const bowlImgX = cx - bowlImgSize * 0.5;
    const cy = bowlImgY + bowlImgSize * 0.425;
    const rimY = bowlImgY + bowlImgSize * 0.228;
    const rimRx = bowlImgSize * 0.382;
    const rimRy = bowlImgSize * 0.072;

    result.push({
      potIndex: i,
      pot: (i + 1) as PotNumber,
      cx,
      cy,
      bowlRx,
      bowlRy,
      rimY,
      rimRx,
      rimRy,
      daisY,
      bowlImgSize,
      bowlImgX,
      bowlImgY,
    });
  }

  return result;
}

/**
 * Helper to derive 8 Pot slots either from explicit `pots` prop or by chunking `entries` 8 per bowl.
 */
function resolveEightPotSlots(entries: RouletteEntry[], pots?: PotBowlSlot[]): PotBowlSlot[] {
  if (pots && pots.length === POT_COUNT) {
    return pots;
  }
  const slots: PotBowlSlot[] = [];
  for (let i = 0; i < POT_COUNT; i++) {
    const chunk = entries.slice(i * MAX_SLIPS_PER_POT, (i + 1) * MAX_SLIPS_PER_POT);
    slots.push({
      pot: (i + 1) as PotNumber,
      entries: chunk,
      totalCount: chunk.length,
    });
  }
  return slots;
}

/**
 * Extracts crisp golden Championship Crest silhouette without black background.
 */
function buildGoldenCrestBuffer(img: HTMLImageElement): HTMLCanvasElement | null {
  const size = 280;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return null;

  const pad = Math.round(size * 0.08);
  octx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);

  const imgData = octx.getImageData(0, 0, size, size);
  const data = imgData.data;

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const rOut = Math.round(255 - ny * 45);
    const gOut = Math.round(244 - ny * 102);
    const bOut = Math.round(188 - ny * 162);

    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      const srcAlpha = data[idx + 3] / 255;
      const mask = clamp((lum - 24) / 140, 0, 1);
      data[idx] = rOut;
      data[idx + 1] = gOut;
      data[idx + 2] = bOut;
      data[idx + 3] = Math.round(mask * srcAlpha * 255);
    }
  }
  octx.putImageData(imgData, 0, 0);
  return off;
}

/**
 * Flood-fills pure dark studio background starting from outer borders so internal dark bronze
 * details remain solid, and splits the 1:1 crystal bowl into:
 *  1) `pedestalAndBack`: solid gold base + subtle translucent rear crystal rim/wall
 *  2) `frontGlass`: bright cut-crystal front reflections & front beveled lip layered OVER papers & hand!
 */
function buildCrystalBowlLayers(img: HTMLImageElement): CrystalBowlBuffers | null {
  const size = 680;
  const backCanvas = document.createElement('canvas');
  backCanvas.width = size;
  backCanvas.height = size;
  const bCtx = backCanvas.getContext('2d');

  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = size;
  frontCanvas.height = size;
  const fCtx = frontCanvas.getContext('2d');

  if (!bCtx || !fCtx) return null;

  bCtx.drawImage(img, 0, 0, size, size);
  const srcData = bCtx.getImageData(0, 0, size, size);
  const px = srcData.data;
  const total = size * size;

  // BFS flood-fill from image perimeter for black background pixels
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryPush = (idx: number) => {
    if (isBg[idx]) return;
    const o = idx * 4;
    const maxC = Math.max(px[o], px[o + 1], px[o + 2]);
    if (maxC <= 26) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < size; x++) {
    tryPush(x);
    tryPush((size - 1) * size + x);
  }
  for (let y = 1; y < size - 1; y++) {
    tryPush(y * size);
    tryPush(y * size + (size - 1));
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % size;
    const y = (cur - x) / size;
    if (x > 0) tryPush(cur - 1);
    if (x < size - 1) tryPush(cur + 1);
    if (y > 0) tryPush(cur - size);
    if (y < size - 1) tryPush(cur + size);
  }

  const backOut = bCtx.createImageData(size, size);
  const frontOut = fCtx.createImageData(size, size);
  const bd = backOut.data;
  const fd = frontOut.data;

  const pedStartY = Math.round(size * 0.598);
  const rearRimBottomY = Math.round(size * 0.242);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const o = idx * 4;

      if (isBg[idx]) {
        bd[o + 3] = 0;
        fd[o + 3] = 0;
        continue;
      }

      const r = px[o];
      const g = px[o + 1];
      const b = px[o + 2];
      const maxC = Math.max(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Pedestal section: keep rich solid burnished gold (soft feather on border-adjacent dark pixels)
      if (y >= pedStartY) {
        const edgeFade = clamp((maxC - 14) / 28, 0.2, 1);
        const nearBg =
          (x > 0 && isBg[idx - 1]) ||
          (x < size - 1 && isBg[idx + 1]) ||
          (y > 0 && isBg[idx - size]) ||
          (y < size - 1 && isBg[idx + size]);
        const alpha = nearBg ? Math.round(edgeFade * 210) : 255;

        bd[o] = r;
        bd[o + 1] = g;
        bd[o + 2] = b;
        bd[o + 3] = alpha;
        fd[o + 3] = 0;
        continue;
      }

      // Crystal glass region: keep glass interior crystal-clear so backdrop & paper slips read sharply
      const crystalSpark = clamp((maxC - 70) / 175, 0, 1);
      const liftR = Math.min(255, Math.round(r * 1.16 + 14));
      const liftG = Math.min(255, Math.round(g * 1.16 + 18));
      const liftB = Math.min(255, Math.round(b * 1.2 + 28));

      if (y <= rearRimBottomY) {
        // Rear bowl rim stays subtly behind wrist & papers
        const backA = Math.round(Math.pow(crystalSpark, 1.45) * 165);
        bd[o] = liftR;
        bd[o + 1] = liftG;
        bd[o + 2] = liftB;
        bd[o + 3] = backA;
        fd[o + 3] = 0;
      } else {
        // Ultra-clear glass body; only bright cut-crystal facets & rim bevels catch specular light
        const backA = Math.round(Math.pow(crystalSpark, 2.3) * 32);
        const frontEdgeBoost = y < Math.round(size * 0.295) ? 1.22 : 0.92;
        const frontA = Math.round(
          clamp(Math.pow(crystalSpark, 1.6) * frontEdgeBoost * (lum > 155 ? 205 : 135), 0, 210)
        );

        bd[o] = liftR;
        bd[o + 1] = liftG;
        bd[o + 2] = liftB;
        bd[o + 3] = backA;

        fd[o] = liftR;
        fd[o + 1] = liftG;
        fd[o + 2] = liftB;
        fd[o + 3] = frontA;
      }
    }
  }

  bCtx.putImageData(backOut, 0, 0);
  fCtx.putImageData(frontOut, 0, 0);
  return { pedestalAndBack: backCanvas, frontGlass: frontCanvas };
}

/**
 * Flood-fills pure white studio backdrop from edges of the Nano Banana 9:16 full-arm gloved-hand
 * sprite AND seamlessly extrudes the dark tailored tuxedo sleeve upward so the arm never terminates
 * visibly mid-frame at any draw depth.
 */
function buildHandSpriteBuffer(
  img: HTMLImageElement,
  anchorXNorm: number,
  anchorYNorm: number
): HandSpriteBuffer | null {
  const w = 450;
  const srcH = 800;
  const extH = 560;
  const h = srcH + extH;

  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, extH, w, srcH);
  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;
  const total = w * h;

  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isPureStudioWhite = (idx: number) => {
    const o = idx * 4;
    const r = px[o];
    const g = px[o + 1];
    const b = px[o + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    return minC >= 244 && maxC - minC <= 10;
  };

  const tryPush = (idx: number) => {
    if (isBg[idx]) return;
    if (isPureStudioWhite(idx)) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    tryPush(extH * w + x);
    tryPush((h - 1) * w + x);
  }
  for (let y = extH + 1; y < h - 1; y++) {
    tryPush(y * w);
    tryPush(y * w + (w - 1));
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % w;
    const y = (cur - x) / w;
    if (x > 0) tryPush(cur - 1);
    if (x < w - 1) tryPush(cur + 1);
    if (y > extH) tryPush(cur - w);
    if (y < h - 1) tryPush(cur + w);
  }

  // Smooth anti-alias pass on perimeter pixels of glove/cuff/sleeve
  for (let y = extH; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      if (isBg[idx]) {
        px[o + 3] = 0;
        continue;
      }

      const touchesBg =
        (x > 0 && isBg[idx - 1]) ||
        (x < w - 1 && isBg[idx + 1]) ||
        (y > extH && isBg[idx - w]) ||
        (y < h - 1 && isBg[idx + w]);

      if (touchesBg) {
        const r = px[o];
        const g = px[o + 1];
        const b = px[o + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum > 180 && sat < 22) {
          const fade = clamp((245 - lum) / 72, 0, 1);
          px[o + 3] = Math.round(fade * 255);
          px[o] = Math.round(r * (0.4 + 0.6 * fade));
          px[o + 1] = Math.round(g * (0.4 + 0.6 * fade));
          px[o + 2] = Math.round(b * (0.42 + 0.58 * fade));
        }
      }
    }
  }

  // Sample exact sleeve top contour (rows extH+6 and extH+46) and seamlessly extrude upward past top edge
  const findRowBounds = (rowY: number): [number, number] => {
    let minX = w;
    let maxX = -1;
    for (let x = 0; x < w; x++) {
      const idx = rowY * w + x;
      if (!isBg[idx] && px[idx * 4 + 3] > 180) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    return [minX, maxX];
  };

  const sampleY = extH + 6;
  const [l0, r0] = findRowBounds(sampleY);
  const [l1, r1] = findRowBounds(extH + 46);

  if (r0 > l0 && r1 > l1) {
    const dLeft = clamp((l0 - l1) / 40, -1.2, 1.2);
    const dRight = clamp((r0 - r1) / 40, -1.2, 1.2);
    const span0 = Math.max(1, r0 - l0);

    for (let y = 0; y < extH; y++) {
      const dy = extH - y;
      const curL = l0 + dLeft * dy;
      const curR = r0 + dRight * dy;
      const curSpan = Math.max(1, curR - curL);

      for (let x = 0; x < w; x++) {
        const dstO = (y * w + x) * 4;
        if (x < curL - 1 || x > curR + 1) {
          px[dstO + 3] = 0;
          continue;
        }
        const u = clamp((x - curL) / curSpan, 0, 1);
        const srcX = clamp(Math.round(l0 + u * span0), l0, r0);
        const srcO = (sampleY * w + srcX) * 4;
        // Soft edge anti-aliasing along extruded sleeve silhouette
        let edgeAlpha = 255;
        if (x < curL) edgeAlpha = Math.round(clamp(1 - (curL - x), 0, 1) * 255);
        else if (x > curR) edgeAlpha = Math.round(clamp(1 - (x - curR), 0, 1) * 255);

        px[dstO] = px[srcO];
        px[dstO + 1] = px[srcO + 1];
        px[dstO + 2] = px[srcO + 2];
        px[dstO + 3] = edgeAlpha;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const adjustedAnchorY = (extH + anchorYNorm * srcH) / h;
  return { canvas: off, anchorXNorm, anchorYNorm: adjustedAnchorY };
}

/**
 * Crops and keys out the black background around the Nano Banana parchment reveal card.
 */
function buildParchmentCardBuffer(img: HTMLImageElement): HTMLCanvasElement | null {
  const w = 640;
  const h = 480;
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const tCtx = tmp.getContext('2d');
  if (!tCtx) return null;

  tCtx.drawImage(img, 0, 0, w, h);
  const imgData = tCtx.getImageData(0, 0, w, h);
  const px = imgData.data;

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const lum = 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2];
      if (lum > 48) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return null;

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const oCtx = out.getContext('2d');
  if (!oCtx) return null;

  oCtx.drawImage(tmp, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  return out;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Scans the palace arena image once to detect the exact golden iris centroids
 * and socket bounds for the left and right lion eyes in normalized [0..1] space.
 */
function detectLionEyeAnchors(img: HTMLImageElement): {
  left: NormalizedEyeAnchor;
  right: NormalizedEyeAnchor;
} {
  const fallback = {
    left: { nx: 0.445, ny: 0.305, nrx: 0.0135, nry: 0.013 },
    right: { nx: 0.555, ny: 0.305, nrx: 0.0135, nry: 0.013 },
  };
  const aw = 512;
  const ah = 288;
  const tmp = document.createElement('canvas');
  tmp.width = aw;
  tmp.height = ah;
  const ctx = tmp.getContext('2d');
  if (!ctx || img.naturalWidth <= 0) return fallback;

  ctx.drawImage(img, 0, 0, aw, ah);
  const data = ctx.getImageData(0, 0, aw, ah).data;

  const scanSide = (xStartFrac: number, xEndFrac: number): NormalizedEyeAnchor | null => {
    const x0 = Math.floor(aw * xStartFrac);
    const x1 = Math.floor(aw * xEndFrac);
    const y0 = Math.floor(ah * 0.22);
    const y1 = Math.floor(ah * 0.39);

    let sumX = 0;
    let sumY = 0;
    let weightSum = 0;
    let minX = aw;
    let maxX = -1;
    let minY = ah;
    let maxY = -1;

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const o = (y * aw + x) * 4;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        if (r >= 205 && g >= 115 && r - b >= 100) {
          const w = r - b + g * 0.2;
          sumX += x * w;
          sumY += y * w;
          weightSum += w;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (weightSum <= 0 || maxX <= minX) return null;
    return {
      nx: sumX / weightSum / aw,
      ny: sumY / weightSum / ah,
      nrx: clamp(((maxX - minX) / aw) * 0.68, 0.011, 0.022),
      nry: clamp(((maxY - minY) / ah) * 0.78, 0.01, 0.022),
    };
  };

  const left = scanSide(0.37, 0.495) ?? fallback.left;
  const right = scanSide(0.505, 0.63) ?? fallback.right;
  return { left, right };
}

/**
 * Pre-renders the Nocturnal Lion Arena stage AND extracts a 2-layer living Lion rig
 * (`maneLayer` + `faceLayer` + real pixel-matched eye patches) so head turns, breathing,
 * gaze shifts, and blinking use the lion's exact original golden eyes and fur geometry.
 */
function buildStageBackdropAndLionRig(
  w: number,
  h: number,
  dpr: number,
  geom: BowlGeometry,
  palaceImg: HTMLImageElement | null,
  eyeAnchors: { left: NormalizedEyeAnchor; right: NormalizedEyeAnchor } | null
): { staticStage: HTMLCanvasElement | null; lionRig: LionRigBuffers | null } {
  const off = document.createElement('canvas');
  off.width = Math.round(w * dpr);
  off.height = Math.round(h * dpr);
  const ctx = off.getContext('2d');
  if (!ctx) return { staticStage: null, lionRig: null };

  const { cx, daisY } = geom;

  ctx.save();
  ctx.scale(dpr, dpr);

  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, '#020307');
  skyGrad.addColorStop(0.55, '#070A14');
  skyGrad.addColorStop(1.0, '#03040A');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  let lionRig: LionRigBuffers | null = null;

  if (palaceImg && palaceImg.naturalWidth > 0) {
    const imgW = palaceImg.naturalWidth;
    const imgH = palaceImg.naturalHeight;
    const pedXNorm = 0.5;
    const pedYNorm = 0.775;

    const scale = Math.max(w / imgW, h / imgH, daisY / (imgH * pedYNorm)) * 1.03;
    const drawW = imgW * scale;
    const drawH = imgH * scale;

    let drawX = cx - drawW * pedXNorm;
    let drawY = daisY - drawH * pedYNorm;
    drawX = clamp(drawX, w - drawW, 0);
    drawY = clamp(drawY, h - drawH, 0);

    ctx.drawImage(palaceImg, drawX, drawY, drawW, drawH);

    const anchors = eyeAnchors ?? detectLionEyeAnchors(palaceImg);
    const eyeMidNy = (anchors.left.ny + anchors.right.ny) * 0.5;
    const faceMidNx = (anchors.left.nx + anchors.right.nx) * 0.5;
    const headCenterX = drawX + drawW * faceMidNx;
    const headCenterY = drawY + drawH * (eyeMidNy + 0.035);

    const maskRx = drawW * 0.22;
    const maskRy = drawH * 0.315;
    ctx.save();
    ctx.translate(headCenterX, headCenterY);
    ctx.scale(1, maskRy / Math.max(1, maskRx));
    const voidMask = ctx.createRadialGradient(0, 0, maskRx * 0.55, 0, 0, maskRx);
    voidMask.addColorStop(0, 'rgba(2, 3, 7, 1)');
    voidMask.addColorStop(0.7, 'rgba(2, 3, 7, 0.96)');
    voidMask.addColorStop(1, 'rgba(2, 3, 7, 0)');
    ctx.fillStyle = voidMask;
    ctx.beginPath();
    ctx.arc(0, 0, maskRx, 0, TWO_PI);
    ctx.fill();
    ctx.restore();

    const edgeVig = ctx.createRadialGradient(
      cx,
      geom.cy * 0.92,
      Math.min(w, h) * 0.21,
      cx,
      h * 0.52,
      Math.max(w, h) * 0.75
    );
    edgeVig.addColorStop(0, 'rgba(3, 5, 10, 0)');
    edgeVig.addColorStop(0.68, 'rgba(3, 5, 10, 0.42)');
    edgeVig.addColorStop(1, 'rgba(2, 3, 7, 0.82)');
    ctx.fillStyle = edgeVig;
    ctx.fillRect(0, 0, w, h);

    const topBarScrim = ctx.createLinearGradient(0, 0, 0, 104);
    topBarScrim.addColorStop(0, 'rgba(3, 4, 9, 0.72)');
    topBarScrim.addColorStop(1, 'rgba(3, 4, 9, 0)');
    ctx.fillStyle = topBarScrim;
    ctx.fillRect(0, 0, w, 104);

    const pedShadow = ctx.createRadialGradient(
      cx,
      daisY + 4,
      geom.bowlRx * 0.15,
      cx,
      daisY + 4,
      geom.bowlRx * 0.85
    );
    pedShadow.addColorStop(0, 'rgba(18, 8, 0, 0.65)');
    pedShadow.addColorStop(0.65, 'rgba(18, 8, 0, 0.25)');
    pedShadow.addColorStop(1, 'rgba(18, 8, 0, 0)');
    ctx.fillStyle = pedShadow;
    ctx.beginPath();
    ctx.ellipse(cx, daisY + 4, geom.bowlRx * 0.85, 18, 0, 0, TWO_PI);
    ctx.fill();

    const cropX = Math.max(0, Math.floor(headCenterX - drawW * 0.24));
    const cropY = Math.max(0, Math.floor(headCenterY - drawH * 0.29));
    const cropRight = Math.min(w, Math.ceil(headCenterX + drawW * 0.24));
    const cropBottom = Math.min(h, Math.ceil(headCenterY + drawH * 0.3));
    const cropW = Math.max(64, cropRight - cropX);
    const cropH = Math.max(64, cropBottom - cropY);

    const bufW = Math.round(cropW * dpr);
    const bufH = Math.round(cropH * dpr);

    const maneCanvas = document.createElement('canvas');
    maneCanvas.width = bufW;
    maneCanvas.height = bufH;
    const mCtx = maneCanvas.getContext('2d');

    const faceCanvas = document.createElement('canvas');
    faceCanvas.width = bufW;
    faceCanvas.height = bufH;
    const fCtx = faceCanvas.getContext('2d');

    if (mCtx && fCtx) {
      mCtx.scale(dpr, dpr);
      mCtx.drawImage(palaceImg, drawX - cropX, drawY - cropY, drawW, drawH);

      const srcImg = mCtx.getImageData(0, 0, bufW, bufH);
      const spx = srcImg.data;
      const maneImg = mCtx.createImageData(bufW, bufH);
      const faceImg = fCtx.createImageData(bufW, bufH);
      const md = maneImg.data;
      const fd = faceImg.data;

      const localHeadX = (headCenterX - cropX) * dpr;
      const localHeadY = (headCenterY - cropY) * dpr;
      const mRadX = Math.max(1, drawW * 0.215 * dpr);
      const mRadY = Math.max(1, drawH * 0.265 * dpr);
      const fRadX = Math.max(1, drawW * 0.118 * dpr);
      const fRadY = Math.max(1, drawH * 0.145 * dpr);

      for (let y = 0; y < bufH; y++) {
        const dyM = (y - localHeadY) / mRadY;
        const dyF = (y - localHeadY) / fRadY;
        for (let x = 0; x < bufW; x++) {
          const o = (y * bufW + x) * 4;
          const r = spx[o];
          const g = spx[o + 1];
          const b = spx[o + 2];
          const maxC = Math.max(r, g, b);
          const furVis = clamp((maxC - 7) / 28, 0, 1);

          const dxM = (x - localHeadX) / mRadX;
          const mDist = Math.hypot(dxM, dyM);
          const mRadialAlpha = 1 - clamp((mDist - 0.56) / 0.44, 0, 1);
          const mAlpha = furVis * mRadialAlpha;

          md[o] = r;
          md[o + 1] = g;
          md[o + 2] = b;
          md[o + 3] = Math.round(mAlpha * 255);

          const dxF = (x - localHeadX) / fRadX;
          const fDist = Math.hypot(dxF, dyF);
          const fRadialAlpha = 1 - clamp((fDist - 0.42) / 0.56, 0, 1);
          const fAlpha = Math.max(fRadialAlpha * (fDist < 0.72 ? 1 : furVis), 0);

          fd[o] = r;
          fd[o + 1] = g;
          fd[o + 2] = b;
          fd[o + 3] = Math.round(fAlpha * 255);
        }
      }

      mCtx.setTransform(1, 0, 0, 1, 0, 0);
      mCtx.putImageData(maneImg, 0, 0);
      fCtx.putImageData(faceImg, 0, 0);

      const pivotX = headCenterX;
      const pivotY = headCenterY;

      const buildEyePatchRig = (anchor: NormalizedEyeAnchor): EyeSocketSpec | null => {
        const eyeBufX = Math.round((drawX + drawW * anchor.nx - cropX) * dpr);
        const eyeBufY = Math.round((drawY + drawH * anchor.ny - cropY) * dpr);
        const safeRx = Math.max(12, Math.round(drawW * 0.022 * dpr));
        const safeRy = Math.max(10, Math.round(drawH * 0.02 * dpr));
        const padX = Math.round(safeRx * 1.65);
        const padY = Math.round(safeRy * 2.1);
        const boxBufW = padX * 2 + 1;
        const boxBufH = padY * 2 + 1;
        const totalPx = boxBufW * boxBufH;

        const isIris = new Uint8Array(totalPx);
        const visitedCore = new Uint8Array(totalPx);
        const queue = new Int32Array(totalPx);
        let head = 0;
        let tail = 0;

        for (let dy = -safeRy; dy <= safeRy; dy++) {
          for (let dx = -safeRx; dx <= safeRx; dx++) {
            if ((dx * dx) / (safeRx * safeRx) + (dy * dy) / (safeRy * safeRy) > 1) continue;
            const gx = eyeBufX + dx;
            const gy = eyeBufY + dy;
            if (gx < 0 || gx >= bufW || gy < 0 || gy >= bufH) continue;
            const so = (gy * bufW + gx) * 4;
            const r = spx[so];
            const g = spx[so + 1];
            const b = spx[so + 2];
            if (r >= 200 && g >= 110 && r - b >= 92) {
              const li = (padY + dy) * boxBufW + (padX + dx);
              if (!visitedCore[li]) {
                visitedCore[li] = 1;
                isIris[li] = 1;
                queue[tail++] = li;
              }
            }
          }
        }

        while (head < tail) {
          const cur = queue[head++];
          const lx = cur % boxBufW;
          const ly = (cur - lx) / boxBufW;
          const neighbors = [cur - 1, cur + 1, cur - boxBufW, cur + boxBufW];
          for (let k = 0; k < 4; k++) {
            const ni = neighbors[k];
            if (ni < 0 || ni >= totalPx || visitedCore[ni]) continue;
            const nx = ni % boxBufW;
            const ny = (ni - nx) / boxBufW;
            if (Math.abs(nx - lx) + Math.abs(ny - ly) !== 1) continue;
            const dx = nx - padX;
            const dy = ny - padY;
            if ((dx * dx) / (safeRx * safeRx) + (dy * dy) / (safeRy * safeRy) > 1) continue;
            const gx = eyeBufX + dx;
            const gy = eyeBufY + dy;
            if (gx < 0 || gx >= bufW || gy < 0 || gy >= bufH) continue;
            const so = (gy * bufW + gx) * 4;
            const r = spx[so];
            const g = spx[so + 1];
            const b = spx[so + 2];
            if (r >= 135 && g >= 58 && r - b >= 64) {
              visitedCore[ni] = 1;
              isIris[ni] = 1;
              queue[tail++] = ni;
            }
          }
        }

        const isOutside = new Uint8Array(totalPx);
        head = 0;
        tail = 0;
        const pushOut = (idx: number) => {
          if (idx < 0 || idx >= totalPx || isOutside[idx] || isIris[idx]) return;
          isOutside[idx] = 1;
          queue[tail++] = idx;
        };
        for (let x = 0; x < boxBufW; x++) {
          pushOut(x);
          pushOut((boxBufH - 1) * boxBufW + x);
        }
        for (let y = 1; y < boxBufH - 1; y++) {
          pushOut(y * boxBufW);
          pushOut(y * boxBufW + (boxBufW - 1));
        }
        while (head < tail) {
          const cur = queue[head++];
          const lx = cur % boxBufW;
          const ly = (cur - lx) / boxBufW;
          if (lx > 0) pushOut(cur - 1);
          if (lx < boxBufW - 1) pushOut(cur + 1);
          if (ly > 0) pushOut(cur - boxBufW);
          if (ly < boxBufH - 1) pushOut(cur + boxBufW);
        }

        const isEyeOpening = new Uint8Array(totalPx);
        let eyePxCount = 0;
        let minEyeX = boxBufW;
        let maxEyeX = -1;
        let minEyeY = boxBufH;
        let maxEyeY = -1;

        for (let ly = 0; ly < boxBufH; ly++) {
          for (let lx = 0; lx < boxBufW; lx++) {
            const li = ly * boxBufW + lx;
            const dx = lx - padX;
            const dy = ly - padY;
            const insideCap = (dx * dx) / (safeRx * safeRx) + (dy * dy) / (safeRy * safeRy) <= 1;
            if (isIris[li] || (insideCap && !isOutside[li])) {
              isEyeOpening[li] = 1;
              eyePxCount++;
              if (lx < minEyeX) minEyeX = lx;
              if (lx > maxEyeX) maxEyeX = lx;
              if (ly < minEyeY) minEyeY = ly;
              if (ly > maxEyeY) maxEyeY = ly;
            }
          }
        }

        if (eyePxCount < 16 || maxEyeX <= minEyeX || maxEyeY <= minEyeY) return null;

        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = boxBufW;
        maskCanvas.height = boxBufH;
        const maskCtx = maskCanvas.getContext('2d');

        const irisCanvas = document.createElement('canvas');
        irisCanvas.width = boxBufW;
        irisCanvas.height = boxBufH;
        const irisCtx = irisCanvas.getContext('2d');

        const upperLidCanvas = document.createElement('canvas');
        upperLidCanvas.width = boxBufW;
        upperLidCanvas.height = boxBufH;
        const uCtx = upperLidCanvas.getContext('2d');

        const lowerLidCanvas = document.createElement('canvas');
        lowerLidCanvas.width = boxBufW;
        lowerLidCanvas.height = boxBufH;
        const lCtx = lowerLidCanvas.getContext('2d');

        const scratchCanvas = document.createElement('canvas');
        scratchCanvas.width = boxBufW;
        scratchCanvas.height = boxBufH;

        if (!maskCtx || !irisCtx || !uCtx || !lCtx) return null;

        const maskImg = maskCtx.createImageData(boxBufW, boxBufH);
        const irisImg = irisCtx.createImageData(boxBufW, boxBufH);
        const uImg = uCtx.createImageData(boxBufW, boxBufH);
        const lImg = lCtx.createImageData(boxBufW, boxBufH);

        const eyeCxLocal = (minEyeX + maxEyeX) * 0.5;
        const eyeCyLocal = (minEyeY + maxEyeY) * 0.5;

        for (let ly = 0; ly < boxBufH; ly++) {
          for (let lx = 0; lx < boxBufW; lx++) {
            const li = ly * boxBufW + lx;
            const lo = li * 4;

            let sum = 0;
            for (let ky = -1; ky <= 1; ky++) {
              for (let kx = -1; kx <= 1; kx++) {
                const sx = clamp(lx + kx, 0, boxBufW - 1);
                const sy = clamp(ly + ky, 0, boxBufH - 1);
                sum += isEyeOpening[sy * boxBufW + sx];
              }
            }
            const maskAlpha = isEyeOpening[li]
              ? Math.round((0.55 + 0.45 * (sum / 9)) * 255)
              : Math.round((sum / 9) * 165);

            maskImg.data[lo] = 255;
            maskImg.data[lo + 1] = 255;
            maskImg.data[lo + 2] = 255;
            maskImg.data[lo + 3] = maskAlpha;

            let sampleX = lx;
            let sampleY = ly;
            let falloff = 1;
            if (!isEyeOpening[li]) {
              const vx = eyeCxLocal - lx;
              const vy = eyeCyLocal - ly;
              const dist = Math.max(1, Math.hypot(vx, vy));
              const stepMax = Math.ceil(dist);
              for (let s = 1; s <= stepMax; s++) {
                const tx = clamp(Math.round(lx + (vx / dist) * s), 0, boxBufW - 1);
                const ty = clamp(Math.round(ly + (vy / dist) * s), 0, boxBufH - 1);
                if (isEyeOpening[ty * boxBufW + tx]) {
                  sampleX = tx;
                  sampleY = ty;
                  falloff = clamp(1 - s / Math.max(5, safeRx * 0.45), 0.35, 0.92);
                  break;
                }
              }
            }
            const gx = clamp(eyeBufX + (sampleX - padX), 0, bufW - 1);
            const gy = clamp(eyeBufY + (sampleY - padY), 0, bufH - 1);
            const so = (gy * bufW + gx) * 4;
            irisImg.data[lo] = Math.round(spx[so] * falloff);
            irisImg.data[lo + 1] = Math.round(spx[so + 1] * falloff);
            irisImg.data[lo + 2] = Math.round(spx[so + 2] * falloff);
            irisImg.data[lo + 3] = 255;
          }
        }

        const eyeHBox = Math.max(6, maxEyeY - minEyeY + 1);
        for (let lx = 0; lx < boxBufW; lx++) {
          let topBound = minEyeY;
          let botBound = maxEyeY;
          let foundCol = false;
          for (let ly = 0; ly < boxBufH; ly++) {
            if (isEyeOpening[ly * boxBufW + lx]) {
              if (!foundCol) {
                topBound = ly;
                foundCol = true;
              }
              botBound = ly;
            }
          }

          const lashThickness = Math.max(3, Math.round(eyeHBox * 0.32));
          for (let ly = 0; ly < boxBufH; ly++) {
            const lo = (ly * boxBufW + lx) * 4;
            if (ly <= topBound) {
              const distUp = topBound - ly;
              const srcLy =
                distUp <= lashThickness
                  ? topBound - distUp
                  : topBound - lashThickness - (distUp % Math.max(4, Math.round(eyeHBox * 0.6)));
              const gx = clamp(eyeBufX + (lx - padX), 0, bufW - 1);
              const gy = clamp(eyeBufY + (srcLy - padY), 0, bufH - 1);
              const so = (gy * bufW + gx) * 4;
              const lashShade = distUp <= 2 ? 0.55 : 0.92;
              uImg.data[lo] = Math.round(spx[so] * lashShade);
              uImg.data[lo + 1] = Math.round(spx[so + 1] * lashShade);
              uImg.data[lo + 2] = Math.round(spx[so + 2] * lashShade);
              uImg.data[lo + 3] = 255;
            } else {
              uImg.data[lo + 3] = 0;
            }

            if (ly >= botBound) {
              const distDown = ly - botBound;
              const srcLy =
                distDown <= lashThickness
                  ? botBound + distDown
                  : botBound + lashThickness + (distDown % Math.max(4, Math.round(eyeHBox * 0.5)));
              const gx = clamp(eyeBufX + (lx - padX), 0, bufW - 1);
              const gy = clamp(eyeBufY + (srcLy - padY), 0, bufH - 1);
              const so = (gy * bufW + gx) * 4;
              const lashShade = distDown <= 2 ? 0.62 : 0.94;
              lImg.data[lo] = Math.round(spx[so] * lashShade);
              lImg.data[lo + 1] = Math.round(spx[so + 1] * lashShade);
              lImg.data[lo + 2] = Math.round(spx[so + 2] * lashShade);
              lImg.data[lo + 3] = 255;
            } else {
              lImg.data[lo + 3] = 0;
            }
          }
        }

        maskCtx.putImageData(maskImg, 0, 0);
        irisCtx.putImageData(irisImg, 0, 0);
        uCtx.putImageData(uImg, 0, 0);
        lCtx.putImageData(lImg, 0, 0);

        const boxW = boxBufW / dpr;
        const boxH = boxBufH / dpr;
        const eyeW = (maxEyeX - minEyeX + 1) / dpr;
        const eyeH = eyeHBox / dpr;
        const patchOriginX = cropX + (eyeBufX - padX) / dpr;
        const patchOriginY = cropY + (eyeBufY - padY) / dpr;

        return {
          localX: patchOriginX + boxW * 0.5 - pivotX,
          localY: patchOriginY + boxH * 0.5 - pivotY,
          boxW,
          boxH,
          eyeW,
          eyeH,
          rx: Math.max(8, eyeW * 0.5),
          ry: Math.max(5, eyeH * 0.5),
          maskCanvas,
          irisCanvas,
          upperLidCanvas,
          lowerLidCanvas,
          scratchCanvas,
        };
      };

      const leftEyeRig = buildEyePatchRig(anchors.left);
      const rightEyeRig = buildEyePatchRig(anchors.right);

      if (leftEyeRig && rightEyeRig) {
        lionRig = {
          cropX,
          cropY,
          cropW,
          cropH,
          pivotX,
          pivotY,
          maneLayer: maneCanvas,
          faceLayer: faceCanvas,
          leftEye: leftEyeRig,
          rightEye: rightEyeRig,
        };
      }
    }
  }

  ctx.restore();
  return { staticStage: off, lionRig };
}

/**
 * Animates the lion's exact real eyes (real extracted iris/pupil shifting within the exact
 * pixel-matched eye opening mask, plus real fur upper/lower eyelid curtains for blinking & squinting).
 */
function drawLiveLionEye(
  ctx: CanvasRenderingContext2D,
  eye: EyeSocketSpec,
  gazeX: number,
  gazeY: number,
  blinkAmount: number,
  squintAmount: number,
  glowBoost: number
) {
  const {
    localX,
    localY,
    boxW,
    boxH,
    eyeW,
    eyeH,
    rx,
    ry,
    maskCanvas,
    irisCanvas,
    upperLidCanvas,
    lowerLidCanvas,
    scratchCanvas,
  } = eye;

  const sCtx = scratchCanvas.getContext('2d');
  if (!sCtx) return;

  const bufW = scratchCanvas.width;
  const bufH = scratchCanvas.height;
  const dprScale = bufW / Math.max(1, boxW);

  const shiftX = clamp(gazeX, -1, 1) * eyeW * 0.2 * dprScale;
  const shiftY = clamp(gazeY, -1, 1) * eyeH * 0.16 * dprScale;

  const topTravel = clamp(squintAmount * 0.22 + blinkAmount * (0.98 - squintAmount * 0.22), 0, 1.04);
  const botTravel = clamp(squintAmount * 0.14 + blinkAmount * (0.34 - squintAmount * 0.14), 0, 0.42);
  const topLidDrop = topTravel * eyeH * 1.06 * dprScale;
  const botLidLift = botTravel * eyeH * 0.94 * dprScale;

  sCtx.save();
  sCtx.setTransform(1, 0, 0, 1, 0, 0);
  sCtx.globalCompositeOperation = 'source-over';
  sCtx.clearRect(0, 0, bufW, bufH);

  sCtx.drawImage(irisCanvas, shiftX, shiftY, bufW, bufH);

  if (topLidDrop > 0.35) {
    sCtx.drawImage(upperLidCanvas, 0, topLidDrop, bufW, bufH);
  }
  if (botLidLift > 0.35) {
    sCtx.drawImage(lowerLidCanvas, 0, -botLidLift, bufW, bufH);
  }

  sCtx.globalCompositeOperation = 'destination-in';
  sCtx.drawImage(maskCanvas, 0, 0, bufW, bufH);
  sCtx.restore();

  ctx.save();
  ctx.translate(localX, localY);

  const openFactor = clamp(1 - blinkAmount * 0.95 - squintAmount * 0.22, 0.05, 1);
  if (glowBoost > 0.04) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const auraR = rx * 2.15;
    const auraGrad = ctx.createRadialGradient(0, 0, rx * 0.25, 0, 0, auraR);
    auraGrad.addColorStop(0, `rgba(255, 226, 128, ${0.22 * glowBoost * openFactor})`);
    auraGrad.addColorStop(0.6, `rgba(245, 168, 42, ${0.09 * glowBoost * openFactor})`);
    auraGrad.addColorStop(1, 'rgba(245, 168, 42, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, auraR, ry * 2.35, 0, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  ctx.drawImage(scratchCanvas, -boxW / 2, -boxH / 2, boxW, boxH);
  ctx.restore();
}

/**
 * Draws a photorealistic hand-crumpled/scrunched parchment draw paper wad inside the crystal bowl
 * with organic irregular faceted silhouette, deep shadow valleys, bright paper ridge highlights,
 * gold foil trim glint, and smooth `flattenT` [0..1] un-crumpling support during reveal.
 */
function drawCrumpledPaperWad(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  flipPhase: number,
  w: number,
  h: number,
  seed: number,
  variant: number,
  highlight = 0,
  flattenT = 0
) {
  const crumple = 1 - clamp(flattenT, 0, 1);
  const tumbleScaleY = lerp(0.68 + Math.abs(Math.cos(flipPhase)) * 0.34, 1, flattenT);
  const baseR = Math.max(w, h) * 0.52;
  const rx = lerp(baseR * 0.92, w * 0.68, flattenT);
  const ry = lerp(baseR * 0.78 * tumbleScaleY, h * 0.85, flattenT);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Build 9-vertex deterministic organic crumpled polygon
  const ptsX: number[] = [];
  const ptsY: number[] = [];
  const N = 9;
  for (let i = 0; i < N; i++) {
    const theta = (i / N) * TWO_PI + Math.sin(seed * 1.7 + i) * 0.14 * crumple;
    const jitter =
      1 +
      crumple *
        (0.24 * Math.sin(i * 2.35 + seed * 3.1 + flipPhase * 0.35) +
          0.14 * Math.cos(i * 4.1 + seed * 1.9));
    ptsX.push(Math.cos(theta) * rx * jitter);
    ptsY.push(Math.sin(theta) * ry * jitter);
  }

  const traceWadPath = (ox = 0, oy = 0) => {
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      const next = (i + 1) % N;
      const mx = (ptsX[i] + ptsX[next]) * 0.5 + ox;
      const my = (ptsY[i] + ptsY[next]) * 0.5 + oy;
      if (i === 0) {
        const prev = N - 1;
        ctx.moveTo((ptsX[prev] + ptsX[0]) * 0.5 + ox, (ptsY[prev] + ptsY[0]) * 0.5 + oy);
      }
      ctx.quadraticCurveTo(ptsX[i] + ox, ptsY[i] + oy, mx, my);
    }
    ctx.closePath();
  };

  // 1. Soft contact shadow against bowl glass / neighboring wads
  ctx.fillStyle = 'rgba(2, 5, 16, 0.48)';
  traceWadPath(1.6, 2.6);
  ctx.fill();

  // 2. Warm ivory-parchment body gradient modulated by 3D flip orientation
  const sheen = Math.sin(flipPhase) * 0.18;
  const bodyGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
  if (variant % 3 === 0) {
    bodyGrad.addColorStop(0, '#FFFDF7');
    bodyGrad.addColorStop(clamp(0.48 + sheen, 0.2, 0.78), '#F0DFB6');
    bodyGrad.addColorStop(1, '#B89452');
  } else if (variant % 3 === 1) {
    bodyGrad.addColorStop(0, '#FFF9E8');
    bodyGrad.addColorStop(clamp(0.45 - sheen, 0.2, 0.78), '#E6D19D');
    bodyGrad.addColorStop(1, '#A98344');
  } else {
    bodyGrad.addColorStop(0, '#FCF4DC');
    bodyGrad.addColorStop(clamp(0.52 + sheen * 0.8, 0.22, 0.78), '#DFC78E');
    bodyGrad.addColorStop(1, '#9E783A');
  }

  ctx.fillStyle = bodyGrad;
  traceWadPath(0, 0);
  ctx.fill();

  // 3. Internal multi-facet crease valleys & folded paper ridges clipped cleanly inside wad
  ctx.save();
  traceWadPath(0, 0);
  ctx.clip();

  const cxCrease = Math.sin(seed * 2.4 + flipPhase * 0.25) * rx * 0.22 * crumple;
  const cyCrease = Math.cos(seed * 1.9 + flipPhase * 0.2) * ry * 0.2 * crumple;

  // Dark shadow pocket facet (left/lower fold)
  ctx.fillStyle = `rgba(92, 58, 16, ${0.26 * crumple + 0.06})`;
  ctx.beginPath();
  ctx.moveTo(cxCrease, cyCrease);
  ctx.lineTo(ptsX[2], ptsY[2]);
  ctx.lineTo(ptsX[4], ptsY[4]);
  ctx.lineTo(ptsX[5], ptsY[5]);
  ctx.closePath();
  ctx.fill();

  // Secondary mid-tone crease facet
  ctx.fillStyle = `rgba(128, 86, 26, ${0.18 * crumple})`;
  ctx.beginPath();
  ctx.moveTo(cxCrease, cyCrease);
  ctx.lineTo(ptsX[6], ptsY[6]);
  ctx.lineTo(ptsX[8], ptsY[8]);
  ctx.closePath();
  ctx.fill();

  // Crisp lit ridge facet catching overhead studio spotlight
  ctx.fillStyle = `rgba(255, 253, 246, ${0.56 * crumple + 0.14})`;
  ctx.beginPath();
  ctx.moveTo(cxCrease, cyCrease);
  ctx.lineTo(ptsX[0], ptsY[0]);
  ctx.lineTo(ptsX[1], ptsY[1]);
  ctx.lineTo(ptsX[7], ptsY[7]);
  ctx.closePath();
  ctx.fill();

  // Sharp internal crease shadow lines radiating from pinch center
  ctx.strokeStyle = `rgba(82, 48, 12, ${0.34 * crumple + 0.08})`;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(ptsX[1] * 0.72, ptsY[1] * 0.72);
  ctx.lineTo(cxCrease, cyCrease);
  ctx.lineTo(ptsX[5] * 0.78, ptsY[5] * 0.78);
  ctx.moveTo(ptsX[3] * 0.72, ptsY[3] * 0.72);
  ctx.lineTo(cxCrease, cyCrease);
  ctx.lineTo(ptsX[7] * 0.75, ptsY[7] * 0.75);
  ctx.stroke();

  // Highlighted ridge edge line
  ctx.strokeStyle = `rgba(255, 252, 240, ${0.65 * crumple})`;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(ptsX[0] * 0.68, ptsY[0] * 0.68);
  ctx.lineTo(cxCrease - 0.5, cyCrease - 0.5);
  ctx.stroke();

  // Subtle gold championship ink/foil trace peeking from inside the crumpled parchment
  ctx.strokeStyle = highlight > 0.2 ? 'rgba(250, 204, 21, 0.85)' : 'rgba(202, 146, 36, 0.45)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(ptsX[4] * 0.42, ptsY[4] * 0.42);
  ctx.quadraticCurveTo(cxCrease, cyCrease, ptsX[8] * 0.45, ptsY[8] * 0.45);
  ctx.stroke();

  if (highlight > 0.05) {
    ctx.fillStyle = `rgba(255, 244, 180, ${0.32 * highlight})`;
    ctx.fillRect(-rx * 1.4, -ry * 1.4, rx * 2.8, ry * 2.8);
  }
  ctx.restore();

  // 4. Outer crisp edge + gold border shimmer
  traceWadPath(0, 0);
  ctx.strokeStyle = highlight > 0.2 ? '#FFE37A' : 'rgba(180, 134, 46, 0.78)';
  ctx.lineWidth = highlight > 0.2 ? 1.6 : 0.9;
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a hinged multi-stage 3D unfolding parchment draw card using the Nano Banana luxury parchment texture.
 * Phase 0..0.38: Unfolds vertically from a pinched folded strip into a half-folded tall sheet.
 * Phase 0.34..1.0: Opens left & right parchment wings smoothly outward like a luxury book/scroll around the center fold!
 */
function drawUnfoldingParchmentCard(
  ctx: CanvasRenderingContext2D,
  parchmentImg: HTMLCanvasElement | null,
  cx: number,
  cy: number,
  targetW: number,
  targetH: number,
  unfoldT: number,
  winnerName: string
) {
  const verticalP = easeOutCubic(clamp(unfoldT / 0.38, 0, 1));
  const wingP = easeOutBack(clamp((unfoldT - 0.32) / 0.68, 0, 1));

  // Scale grows smoothly from folded slip size up to luminous broadcast reveal size
  const cardH = lerp(targetH * 0.24, targetH, verticalP);
  const fullW = targetW;
  const openRatio = clamp(lerp(0.18, 1.0, wingP), 0.16, 1.05);
  const visibleW = fullW * openRatio;

  ctx.save();
  ctx.translate(cx, cy);

  // Overhead spotlight illumination halo behind the opening parchment
  const halo = ctx.createRadialGradient(0, 0, 10, 0, 0, fullW * 0.78);
  halo.addColorStop(0, `rgba(255, 232, 145, ${0.46 * clamp(unfoldT * 1.4, 0.2, 1)})`);
  halo.addColorStop(0.55, `rgba(245, 196, 81, ${0.18 * unfoldT})`);
  halo.addColorStop(1, 'rgba(245, 196, 81, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.ellipse(0, 0, fullW * 0.78, targetH * 1.35, 0, 0, TWO_PI);
  ctx.fill();

  const drawWing = (isLeft: boolean) => {
    const halfVisW = visibleW * 0.5;
    // Perspective vertical flare slightly thicker at outer edge while opening
    const wingAngleShadow = clamp(1 - wingP, 0, 1);

    ctx.save();
    ctx.shadowColor = 'rgba(2, 6, 23, 0.72)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 7;

    if (parchmentImg) {
      const srcHalfW = parchmentImg.width / 2;
      const sx = isLeft ? 0 : srcHalfW;
      const dx = isLeft ? -halfVisW : 0;

      ctx.drawImage(
        parchmentImg,
        sx,
        0,
        srcHalfW,
        parchmentImg.height,
        dx,
        -cardH / 2,
        halfVisW + 0.5,
        cardH
      );
    } else {
      const dx = isLeft ? -halfVisW : 0;
      ctx.fillStyle = '#F7EDD2';
      ctx.strokeStyle = '#D99B26';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(dx, -cardH / 2, halfVisW, cardH);
      ctx.fill();
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Realistic dynamic fold-valley shadow near the center spine while wings unfold
    if (wingAngleShadow > 0.02) {
      const dx = isLeft ? -halfVisW : 0;
      const foldGrad = ctx.createLinearGradient(
        isLeft ? -halfVisW : 0,
        0,
        isLeft ? 0 : halfVisW,
        0
      );
      if (isLeft) {
        foldGrad.addColorStop(0, 'rgba(60, 30, 5, 0)');
        foldGrad.addColorStop(1, `rgba(60, 30, 5, ${0.32 * wingAngleShadow})`);
      } else {
        foldGrad.addColorStop(0, `rgba(60, 30, 5, ${0.22 * wingAngleShadow})`);
        foldGrad.addColorStop(1, 'rgba(60, 30, 5, 0)');
      }
      ctx.fillStyle = foldGrad;
      ctx.fillRect(dx, -cardH / 2, halfVisW, cardH);
    }

    ctx.restore();
  };

  drawWing(true);
  drawWing(false);

  // Subtle horizontal fold shadow before full vertical open completes
  if (verticalP < 0.92) {
    const hFade = 1 - verticalP;
    ctx.fillStyle = `rgba(92, 48, 8, ${0.25 * hFade})`;
    ctx.fillRect(-visibleW / 2, -2, visibleW, 4);
  }

  // Crisp Winner Name inked directly inside the ornate gold parchment frame once open >= 45%
  if (unfoldT > 0.45) {
    const textAlpha = easeOutCubic(clamp((unfoldT - 0.45) / 0.34, 0, 1));
    const rawName = winnerName.trim();
    const isArabic = containsArabic(rawName);
    const fontFamily = isArabic
      ? '"Cairo", "Noto Sans Arabic", sans-serif'
      : '"Plus Jakarta Sans", system-ui, sans-serif';

    const maxTextW = Math.max(40, visibleW * 0.72);
    let fontSize = Math.round(clamp(targetH * 0.31, 18, 34));
    ctx.font = `900 ${fontSize}px ${fontFamily}`;

    let display = rawName;
    while (ctx.measureText(display).width > maxTextW && fontSize > 12) {
      fontSize -= 1;
      ctx.font = `900 ${fontSize}px ${fontFamily}`;
    }
    if (ctx.measureText(display).width > maxTextW) {
      while (display.length > 2 && ctx.measureText(`${display}…`).width > maxTextW) {
        display = display.slice(0, -1);
      }
      display = `${display}…`;
    }

    ctx.save();
    ctx.globalAlpha = textAlpha;
    ctx.fillStyle = '#181007';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(display, 0, 1);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Pure 120fps 2D Royal Lion Draw Stage powered by Nano Banana studio assets:
 * Palace Arena + 8 Cut-Crystal Draw Bowls (Pot 1..Pot 8, 8 slips each) + Black-Gloved Ceremonial Hand + Multi-Fold Parchment Reveal.
 */
export const RouletteCanvas = forwardRef<RouletteCanvasHandle, RouletteCanvasProps>(
  function RouletteCanvas(
    {
      entries,
      pots,
      activePot = 1,
      onSelectPot,
      onPhaseChange,
      onSpinComplete,
      onCanvasSpinRequest,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const callbacksRef = useRef({
      onSelectPot,
      onPhaseChange,
      onSpinComplete,
      onCanvasSpinRequest,
    });
    callbacksRef.current = {
      onSelectPot,
      onPhaseChange,
      onSpinComplete,
      onCanvasSpinRequest,
    };

    const resolvedPots = resolveEightPotSlots(entries, pots);
    const potsRef = useRef<PotBowlSlot[]>(resolvedPots);
    potsRef.current = resolvedPots;

    const activePotIdxRef = useRef<number>(clamp(activePot - 1, 0, POT_COUNT - 1));
    activePotIdxRef.current = clamp(activePot - 1, 0, POT_COUNT - 1);

    const engineRef = useRef({
      phase: 'idle' as SpinPhase,
      anticipationElapsed: 0,
      drawElapsed: 0,
      spinPotIndex: 0,
      chosenSlipIndex: -1,
      pendingWinner: null as RouletteEntry | null,
      hoveredPotIndex: -1,
      width: 800,
      height: 600,
      dpr: 1,
      backdropBuffer: null as HTMLCanvasElement | null,
      palaceImg: null as HTMLImageElement | null,
      lionEyeAnchors: null as { left: NormalizedEyeAnchor; right: NormalizedEyeAnchor } | null,
      lionRig: null as LionRigBuffers | null,
      pointerXNorm: 0,
      pointerYNorm: 0,
      pointerActiveUntil: 0,
      lionLookX: 0,
      lionLookY: 0,
      lionBlinkTimer: 2.2,
      lionBlinkElapsed: -1,
      lionDoubleBlinkPending: false,
      lionSquint: 0,
      lionEyeGlow: 0.2,
      bowlLayers: null as CrystalBowlBuffers | null,
      handStirSprite: null as HandSpriteBuffer | null,
      handPinchSprite: null as HandSpriteBuffer | null,
      parchmentBuffer: null as HTMLCanvasElement | null,
      crestBuffer: null as HTMLCanvasElement | null,
      stirLastX: 0,
      stirLastY: 0,
      stirLastTilt: -0.04,
      hasStirAnchor: false,
      potSlips: Array.from({ length: POT_COUNT }, () => [] as PaperSlip[]),
      potSlipIds: Array.from({ length: POT_COUNT }, () => [] as string[]),
      sparks: [] as Spark[],
      carouselAngle: 0,
      carouselVel: 0,
      pickChimePlayed: false,
      fanfarePlayed: false,
      isVisible: true,
      isPaused: false,
    });

    const syncSlipsWithPots = (preserveExisting = false) => {
      const eng = engineRef.current;
      const slots = potsRef.current;

      for (let pIdx = 0; pIdx < POT_COUNT; pIdx++) {
        const list = (slots[pIdx]?.entries ?? []).slice(0, MAX_SLIPS_PER_POT);
        const count = list.length;
        const prevSlips = eng.potSlips[pIdx] ?? [];
        const prevIds = eng.potSlipIds[pIdx] ?? [];
        const nextSlips: PaperSlip[] = [];
        const nextIds: string[] = [];

        for (let i = 0; i < count; i++) {
          const entry = list[i];
          const oldIdx = preserveExisting ? prevIds.indexOf(entry.id) : -1;
          const existing = oldIdx >= 0 ? prevSlips[oldIdx] : undefined;

          if (existing) {
            existing.entryIndex = i;
            nextSlips.push(existing);
          } else {
            const rowNorm = count <= 1 ? 0.5 : i / Math.max(1, count - 1);
            const angleSeed = ((i * 137.5 + pIdx * 41) % 360) * (Math.PI / 180);
            const radial = 0.16 + Math.sqrt((i + 0.5) / Math.max(1, count)) * 0.64;
            const nx = clamp(Math.cos(angleSeed) * radial * 0.88, -0.74, 0.74);
            const ny = clamp(0.16 + Math.sin(angleSeed) * 0.18 + rowNorm * 0.4, 0.1, 0.7);

            nextSlips.push({
              entryIndex: i,
              x: nx,
              y: ny,
              vx: 0,
              vy: 0,
              angle: (((i * 53 + pIdx * 19) % 140) * (Math.PI / 180)) - 1.1,
              angularVel: 0,
              flipPhase: ((i * 0.9 + pIdx * 0.5) % TWO_PI),
              flipVel: 0,
              scale: 0.92 + (((i * 17) % 8) * 0.015),
              tintVariant: (i + pIdx) % 3,
              foldSeed: (i + 1) * 1.37 + pIdx * 0.73,
            });
          }
          nextIds.push(entry.id);
        }

        eng.potSlips[pIdx] = nextSlips;
        eng.potSlipIds[pIdx] = nextIds;
      }
    };

    const setPhase = (next: SpinPhase) => {
      const eng = engineRef.current;
      if (eng.phase !== next) {
        eng.phase = next;
        callbacksRef.current.onPhaseChange(next);
      }
    };

    const spawnSparks = (centerX: number, centerY: number, radius: number) => {
      const eng = engineRef.current;
      const next: Spark[] = [];
      for (let i = 0; i < SPARK_COUNT; i++) {
        const a = Math.random() * TWO_PI;
        const dist = radius * (0.15 + Math.random() * 0.45);
        const spd = 85 + Math.random() * 215;
        next.push({
          x: centerX + Math.cos(a) * dist,
          y: centerY + Math.sin(a) * dist,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 68,
          life: 0.8 + Math.random() * 0.85,
          size: 2.1 + Math.random() * 2.8,
          isWhite: i % 3 === 0,
        });
      }
      eng.sparks = next;
    };

    const startDraw = (targetPot?: PotNumber, directEntries?: RouletteEntry[]): boolean => {
      const eng = engineRef.current;
      if (eng.phase === 'anticipation' || eng.phase === 'spinning') return false;

      const potIdx = clamp(
        (targetPot ?? ((activePotIdxRef.current + 1) as PotNumber)) - 1,
        0,
        POT_COUNT - 1
      );
      const list =
        directEntries && directEntries.length > 0
          ? directEntries
          : (potsRef.current[potIdx]?.entries ?? []);
      if (list.length < 1) return false;

      // Ensure pot slips are immediately synchronized when directEntries are supplied before React re-render
      if (directEntries && directEntries.length > 0) {
        const currentSlots = [...potsRef.current];
        if (currentSlots[potIdx]) {
          currentSlots[potIdx] = {
            ...currentSlots[potIdx],
            entries: directEntries,
          };
          potsRef.current = currentSlots;
        }
        syncSlipsWithPots(true);
      }

      soundEngine.unlock();
      eng.anticipationElapsed = 0;
      eng.drawElapsed = 0;
      eng.spinPotIndex = potIdx;
      eng.hasStirAnchor = false;
      eng.pickChimePlayed = false;
      eng.fanfarePlayed = false;

      const chosenEntryIdx = Math.floor(Math.random() * list.length);
      eng.pendingWinner = list[chosenEntryIdx];
      eng.chosenSlipIndex = Math.min(
        chosenEntryIdx,
        Math.max(0, (eng.potSlips[potIdx]?.length ?? 1) - 1)
      );

      setPhase('anticipation');
      return true;
    };

    useImperativeHandle(ref, () => ({
      spin: startDraw,
      resetToIdle: () => {
        const eng = engineRef.current;
        if (eng.phase === 'celebrating') {
          eng.chosenSlipIndex = -1;
          eng.pendingWinner = null;
          setPhase('idle');
        }
      },
    }));

    useEffect(() => {
      const eng = engineRef.current;
      syncSlipsWithPots(eng.phase !== 'idle');
    }, [entries, pots]);

    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const eng = engineRef.current;
      syncSlipsWithPots(false);

      const rebuildBackdrop = () => {
        const geom = getBowlGeometry(eng.width, eng.height);
        const built = buildStageBackdropAndLionRig(
          eng.width,
          eng.height,
          eng.dpr,
          geom,
          eng.palaceImg,
          eng.lionEyeAnchors
        );
        eng.backdropBuffer = built.staticStage;
        eng.lionRig = built.lionRig;
      };

      const updateSize = () => {
        const rect = container.getBoundingClientRect();
        const w = Math.max(320, Math.round(rect.width));
        const h = Math.max(380, Math.round(rect.height));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        eng.width = w;
        eng.height = h;
        eng.dpr = dpr;

        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;

        rebuildBackdrop();
      };

      updateSize();
      window.addEventListener('resize', updateSize);

      let observer: IntersectionObserver | null = null;
      const syncPause = () => {
        eng.isPaused = !eng.isVisible || document.hidden;
      };
      if (typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver(
          (obsEntries) => {
            eng.isVisible = obsEntries[0]?.isIntersecting ?? true;
            syncPause();
          },
          { threshold: 0.02 }
        );
        observer.observe(container);
      }
      document.addEventListener('visibilitychange', syncPause);

      const findHitPotIndex = (clientX: number, clientY: number): number => {
        const rect = canvas.getBoundingClientRect();
        const x = clientX - rect.left;
        const y = clientY - rect.top;
        const layouts = getCarouselBowlGeometries(
          eng.width,
          eng.height,
          eng.carouselAngle,
          eng.hoveredPotIndex
        );
        // Hit-test frontmost (highest daisY) bowls first
        const ordered = [...layouts].sort((a, b) => b.daisY - a.daisY);
        for (const b of ordered) {
          const dx = (x - b.cx) / (b.bowlRx * 1.15);
          const dy = (y - (b.cy + b.bowlRy * 0.16)) / (b.bowlRy * 1.52);
          if (dx * dx + dy * dy <= 1) {
            return b.potIndex;
          }
        }
        return -1;
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;

        eng.pointerXNorm = clamp((px - eng.width * 0.5) / Math.max(1, eng.width * 0.44), -1, 1);
        eng.pointerYNorm = clamp((py - eng.height * 0.34) / Math.max(1, eng.height * 0.44), -1, 1);
        eng.pointerActiveUntil = performance.now() + 4200;

        const hitIdx = eng.phase === 'idle' ? findHitPotIndex(e.clientX, e.clientY) : -1;
        if (hitIdx !== eng.hoveredPotIndex) {
          eng.hoveredPotIndex = hitIdx;
          canvas.style.cursor = hitIdx >= 0 ? 'pointer' : 'default';
        }
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0 || eng.phase !== 'idle') return;
        const hitIdx = findHitPotIndex(e.clientX, e.clientY);
        if (hitIdx < 0) return;

        const hitPot = (hitIdx + 1) as PotNumber;
        if (hitIdx !== activePotIdxRef.current && callbacksRef.current.onSelectPot) {
          callbacksRef.current.onSelectPot(hitPot);
        } else {
          callbacksRef.current.onCanvasSpinRequest(hitPot);
        }
      };

      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerdown', onPointerDown);

      // Load Nano Banana generated studio visual assets + official Championship Crest
      let alive = true;

      const palaceImg = new Image();
      palaceImg.onload = () => {
        if (!alive) return;
        eng.palaceImg = palaceImg;
        eng.lionEyeAnchors = detectLionEyeAnchors(palaceImg);
        rebuildBackdrop();
      };
      palaceImg.src = palaceBackdropUrl;

      const bowlImg = new Image();
      bowlImg.onload = () => {
        if (!alive) return;
        eng.bowlLayers = buildCrystalBowlLayers(bowlImg);
      };
      bowlImg.src = crystalBowlUrl;

      const stirImg = new Image();
      stirImg.onload = () => {
        if (!alive) return;
        eng.handStirSprite = buildHandSpriteBuffer(stirImg, 0.47, 0.89);
      };
      stirImg.src = handStirUrl;

      const pinchImg = new Image();
      pinchImg.onload = () => {
        if (!alive) return;
        eng.handPinchSprite = buildHandSpriteBuffer(pinchImg, 0.58, 0.8);
      };
      pinchImg.src = handPinchUrl;

      const cardImg = new Image();
      cardImg.onload = () => {
        if (!alive) return;
        eng.parchmentBuffer = buildParchmentCardBuffer(cardImg);
      };
      cardImg.src = parchmentCardUrl;

      const crestImg = new Image();
      crestImg.crossOrigin = 'anonymous';
      crestImg.onload = () => {
        if (!alive) return;
        const tinted = buildGoldenCrestBuffer(crestImg);
        if (tinted) eng.crestBuffer = tinted;
      };
      crestImg.src = CHAMPIONSHIP_LOGO_PATH;

      let rafId = 0;
      let lastTime = performance.now();
      let elapsed = 0;

      const drawHandSprite = (
        sprite: HandSpriteBuffer | null,
        targetX: number,
        targetY: number,
        targetHeight: number,
        tiltRad: number,
        alpha = 1
      ) => {
        if (!sprite || alpha <= 0.01) return;
        const aspect = sprite.canvas.width / sprite.canvas.height;
        const drawH = targetHeight;
        const drawW = drawH * aspect;
        const ax = drawW * sprite.anchorXNorm;
        const ay = drawH * sprite.anchorYNorm;

        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.translate(targetX, targetY);
        ctx.rotate(tiltRad);
        ctx.shadowColor = 'rgba(2, 6, 23, 0.65)';
        ctx.shadowBlur = 14;

        // Extend tailored black tuxedo sleeve cleanly upward beyond the top viewport edge
        // so the hand reaches EVERY foreground/side/back crystal bowl without arm clipping.
        const maxReach = eng.height + eng.width + 240;
        const sleeveSliceH = Math.max(12, Math.round(sprite.canvas.height * 0.065));
        const sleeveSliceY = Math.min(8, Math.max(0, sprite.canvas.height - sleeveSliceH - 1));
        if (ay < maxReach) {
          ctx.drawImage(
            sprite.canvas,
            0,
            sleeveSliceY,
            sprite.canvas.width,
            sleeveSliceH,
            -ax,
            -maxReach,
            drawW,
            maxReach - ay + 4
          );
        }

        ctx.drawImage(sprite.canvas, -ax, -ay, drawW, drawH);
        ctx.restore();
      };

      const drawFrame = (now: number) => {
        rafId = requestAnimationFrame(drawFrame);
        if (eng.isPaused) {
          lastTime = now;
          return;
        }

        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        elapsed += dt;

        const dpr = eng.dpr;
        const spotlightPotIdx =
          eng.phase === 'idle' ? activePotIdxRef.current : eng.spinPotIndex;

        // Critically-damped shortest-path circular turntable spring to bring spotlight bowl to front-center
        const targetCarouselAngle = (spotlightPotIdx * TWO_PI) / POT_COUNT;
        const angleDelta =
          (((targetCarouselAngle - eng.carouselAngle) % TWO_PI) + TWO_PI * 1.5) % TWO_PI - Math.PI;
        eng.carouselVel += (angleDelta * 40 - eng.carouselVel * 12.2) * dt;
        eng.carouselAngle += eng.carouselVel * dt;

        const bowlLayouts = getCarouselBowlGeometries(
          eng.width,
          eng.height,
          eng.carouselAngle,
          eng.hoveredPotIndex
        );
        const spinBowl = bowlLayouts[eng.spinPotIndex] ?? bowlLayouts[0];
        const centerX = eng.width * 0.5;
        const showcaseY = clamp(
          eng.height * 0.275,
          132,
          Math.max(142, spinBowl.rimY - spinBowl.bowlRy * 0.42)
        );

        // 1. State Machine & Hand Kinematics targeted precisely at `spinBowl`
        let handVisible = false;
        let handX = spinBowl.cx;
        let handY = -120;
        let handTilt = -0.06;
        let pinchBlend = 0;
        let isStirring = false;
        let stirCenterNx = 0;
        let stirCenterNy = 0.28;
        let isLifting = false;
        let liftT = 0;
        let isUnfolding = false;
        let unfoldT = 0;

        if (eng.phase === 'anticipation') {
          eng.anticipationElapsed += dt;
          const p = easeInOutCubic(eng.anticipationElapsed / ANTICIPATION_DURATION);
          handVisible = true;
          handX = lerp(spinBowl.cx + spinBowl.bowlRx * 0.2, spinBowl.cx, p);
          handY = lerp(-56, spinBowl.cy + spinBowl.bowlRy * 0.22, p);
          handTilt = lerp(-0.15, -0.03, p);
          pinchBlend = 0;
          eng.stirLastX = handX;
          eng.stirLastY = handY;
          eng.stirLastTilt = handTilt;
          eng.hasStirAnchor = true;

          if (eng.anticipationElapsed >= ANTICIPATION_DURATION) {
            setPhase('spinning');
          }
        } else if (eng.phase === 'spinning') {
          eng.drawElapsed += dt;
          const t = eng.drawElapsed;
          const activeSlips = eng.potSlips[eng.spinPotIndex] ?? [];

          if (t < STIR_END) {
            isStirring = true;
            handVisible = true;
            const stirP = clamp(t / STIR_END, 0, 1);
            const rampIn = smoothstep(0, 0.18, stirP);
            const rampOut = 1 - smoothstep(0.68, 1.0, stirP);
            const env = rampIn * rampOut;
            const phi = stirP * Math.PI * 5.0;

            stirCenterNx = (Math.sin(phi) * 0.52 + Math.sin(phi * 0.5) * 0.08) * env;
            stirCenterNy = 0.22 + (Math.sin(phi * 2) * 0.15 - Math.cos(phi) * 0.09) * env;

            handX = spinBowl.cx + stirCenterNx * spinBowl.bowlRx * 0.8;
            handY = spinBowl.cy + stirCenterNy * spinBowl.bowlRy * 0.84;
            handTilt = -0.03 + Math.cos(phi) * 0.14 * env;
            pinchBlend = 0;

            eng.stirLastX = handX;
            eng.stirLastY = handY;
            eng.stirLastTilt = handTilt;
            eng.hasStirAnchor = true;

            if (Math.random() < dt * (9.5 * env + 1.5)) {
              soundEngine.playPaperRustle(0.32 + env * 0.58);
            }
          } else if (t < PICK_END) {
            handVisible = true;
            const pickSeg = clamp((t - STIR_END) / (PICK_END - STIR_END), 0, 1);
            const chosen = activeSlips[eng.chosenSlipIndex];
            const pickWorldX = chosen ? spinBowl.cx + chosen.x * spinBowl.bowlRx * 0.78 : spinBowl.cx;
            const pickWorldY = chosen
              ? spinBowl.cy + chosen.y * spinBowl.bowlRy * 0.72
              : spinBowl.cy + spinBowl.bowlRy * 0.24;
            const startX = eng.hasStirAnchor ? eng.stirLastX : spinBowl.cx;
            const startY = eng.hasStirAnchor ? eng.stirLastY : spinBowl.cy + spinBowl.bowlRy * 0.22;
            const startTilt = eng.hasStirAnchor ? eng.stirLastTilt : -0.03;

            if (pickSeg < 0.42) {
              const reachP = easeInOutCubic(pickSeg / 0.42);
              const arcLift = Math.sin(reachP * Math.PI) * spinBowl.bowlRy * 0.08;
              handX = lerp(startX, pickWorldX, reachP);
              handY = lerp(startY, pickWorldY, reachP) - arcLift;
              handTilt = lerp(startTilt, 0.03, reachP);
              pinchBlend = easeInOutCubic(clamp((reachP - 0.28) / 0.65, 0, 1));

              if (reachP > 0.74 && !eng.pickChimePlayed) {
                eng.pickChimePlayed = true;
                soundEngine.playDrawPick();
              }
            } else {
              isLifting = true;
              liftT = easeInOutCubic((pickSeg - 0.42) / 0.58);
              const arcX = Math.sin(liftT * Math.PI) * (centerX - pickWorldX) * 0.16;
              handX = lerp(pickWorldX, centerX, liftT) + arcX;
              handY = lerp(pickWorldY, showcaseY + 6, liftT);
              handTilt = lerp(0.03, 0.0, liftT);
              pinchBlend = 1;
            }
          } else {
            isUnfolding = true;
            unfoldT = clamp((t - PICK_END) / (UNFOLD_END - PICK_END), 0, 1);
            const exitP = easeInOutCubic(clamp(unfoldT * 1.85, 0, 1));

            handVisible = exitP < 0.99;
            handX = centerX + exitP * spinBowl.bowlRx * 0.16;
            handY = lerp(showcaseY + 6, -90, exitP);
            handTilt = lerp(0, -0.14, exitP);
            pinchBlend = lerp(1, 0, clamp(unfoldT * 3.2, 0, 1));

            if (t >= UNFOLD_END && !eng.fanfarePlayed) {
              eng.fanfarePlayed = true;
              setPhase('celebrating');
              spawnSparks(centerX, showcaseY, Math.max(96, spinBowl.bowlRx * 1.4));
              soundEngine.playWinnerFanfare();
              if (eng.pendingWinner) {
                callbacksRef.current.onSpinComplete(eng.pendingWinner);
              }
            }
          }
        } else if (eng.phase === 'celebrating') {
          isUnfolding = true;
          unfoldT = 1;
        }

        // 2. Update Crumpled Paper Wads Physics across ALL 8 Crystal Bowls
        for (let pIdx = 0; pIdx < POT_COUNT; pIdx++) {
          const slips = eng.potSlips[pIdx];
          const stirThisBowl = isStirring && pIdx === eng.spinPotIndex;

          for (let i = 0; i < slips.length; i++) {
            const s = slips[i];
            const isHeld =
              (isLifting || isUnfolding) &&
              pIdx === eng.spinPotIndex &&
              i === eng.chosenSlipIndex;
            if (isHeld) continue;

            if (stirThisBowl) {
              const dx = s.x - stirCenterNx;
              const dy = s.y - stirCenterNy;
              const dist = Math.max(0.08, Math.hypot(dx, dy));
              const tangentX = -dy / dist;
              const tangentY = dx / dist;
              const radialPush = dist < 0.36 ? (0.36 - dist) * 3.4 : 0;
              const influence = Math.max(0.24, 1.35 - dist);
              const swirlStrength = 4.6 * influence;

              s.vx +=
                (tangentX * swirlStrength +
                  (dx / dist) * radialPush +
                  Math.sin(elapsed * 8.5 + s.foldSeed) * 1.65) *
                dt;
              s.vy +=
                (tangentY * swirlStrength * 0.78 -
                  2.0 * influence +
                  (dy / dist) * radialPush * 0.6 +
                  Math.cos(elapsed * 7.2 + s.foldSeed) * 1.35) *
                dt;
              s.angularVel += (tangentX * 9.2 + Math.sin(elapsed * 10 + s.foldSeed) * 4.5) * dt;
              s.flipVel += (5.4 + Math.cos(elapsed * 8.2 + s.foldSeed) * 3.6) * dt;
            } else {
              const moundDepth = Math.sqrt(Math.max(0.12, 1 - (s.x * 0.85) * (s.x * 0.85)));
              const targetY = clamp(0.18 + ((i * 29) % 38) * 0.0115 * moundDepth, 0.14, 0.66);
              const pullDown = (targetY - s.y) * 2.8;
              s.vy += pullDown * dt;
              s.vx *= Math.pow(0.06, dt);
              s.vy *= Math.pow(0.1, dt);
              s.angularVel *= Math.pow(0.12, dt);
              s.flipVel *= Math.pow(0.12, dt);
            }

            s.vy += 1.05 * dt;
            s.vx *= Math.pow(0.34, dt);
            s.vy *= Math.pow(0.38, dt);

            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.angle += s.angularVel * dt;
            s.flipPhase += s.flipVel * dt;

            const bowlMaxX = clamp(0.8 - Math.max(0, s.y - 0.1) * 0.44, 0.34, 0.8);
            if (s.x < -bowlMaxX) {
              s.x = -bowlMaxX;
              s.vx = Math.abs(s.vx) * 0.55;
            } else if (s.x > bowlMaxX) {
              s.x = bowlMaxX;
              s.vx = -Math.abs(s.vx) * 0.55;
            }

            const floorNorm = 0.66 * Math.sqrt(Math.max(0.08, 1 - (s.x / 0.86) * (s.x / 0.86)));
            const ceilingNorm = -0.28;
            if (s.y > floorNorm) {
              s.y = floorNorm;
              s.vy = -Math.abs(s.vy) * 0.35;
            } else if (s.y < ceilingNorm) {
              s.y = ceilingNorm;
              s.vy = Math.abs(s.vy) * 0.4;
            }
          }
        }

        // 3. Blit Pre-Baked Obsidian Stage Backdrop
        if (eng.backdropBuffer) {
          ctx.drawImage(eng.backdropBuffer, 0, 0);
        }

        ctx.save();
        ctx.scale(dpr, dpr);

        // 3B. Living Royal Lion Head & Eyes behind the 8 Crystal Bowls
        if (eng.lionRig) {
          const rig = eng.lionRig;
          const pointerFresh = now < eng.pointerActiveUntil;

          let targetLookX = 0;
          let targetLookY = 0;
          let targetSquint = 0.05;
          let targetGlow = 0.16;

          if (eng.phase === 'anticipation' || (eng.phase === 'spinning' && !isUnfolding)) {
            const focusX = handVisible ? handX : spinBowl.cx;
            const focusY = handVisible ? handY : spinBowl.cy;
            targetLookX = clamp((focusX - rig.pivotX) / Math.max(1, eng.width * 0.34), -0.95, 0.95);
            targetLookY = clamp((focusY - rig.pivotY) / Math.max(1, eng.height * 0.45), -0.35, 0.95);
            targetSquint = isLifting ? 0.34 : 0.62;
            targetGlow = 0.72;
          } else if (isUnfolding || eng.phase === 'celebrating') {
            targetLookX = Math.sin(elapsed * 0.9) * 0.08;
            targetLookY = clamp((showcaseY - rig.pivotY) / Math.max(1, eng.height * 0.45), -0.3, 0.55);
            targetSquint = 0.12;
            targetGlow = 1.0;
          } else if (pointerFresh) {
            targetLookX = eng.pointerXNorm * 0.85;
            targetLookY = clamp(eng.pointerYNorm * 0.85, -0.55, 0.85);
            targetSquint = eng.hoveredPotIndex >= 0 ? 0.28 : 0.08;
            targetGlow = eng.hoveredPotIndex >= 0 ? 0.54 : 0.26;
          } else {
            targetLookX = Math.sin(elapsed * 0.42) * 0.46 + Math.sin(elapsed * 0.19) * 0.2;
            targetLookY = 0.08 + Math.cos(elapsed * 0.31) * 0.22;
            targetSquint = 0.05 + (Math.sin(elapsed * 0.6) + 1) * 0.04;
            targetGlow = 0.18 + Math.sin(elapsed * 1.5) * 0.06;
          }

          const damp = 1 - Math.exp(-5.4 * dt);
          eng.lionLookX += (targetLookX - eng.lionLookX) * damp;
          eng.lionLookY += (targetLookY - eng.lionLookY) * damp;
          eng.lionSquint += (targetSquint - eng.lionSquint) * (1 - Math.exp(-7 * dt));
          eng.lionEyeGlow += (targetGlow - eng.lionEyeGlow) * (1 - Math.exp(-6 * dt));

          if (eng.lionBlinkElapsed >= 0) {
            eng.lionBlinkElapsed += dt;
            const blinkDur = 0.24;
            if (eng.lionBlinkElapsed >= blinkDur) {
              eng.lionBlinkElapsed = -1;
              if (eng.lionDoubleBlinkPending) {
                eng.lionDoubleBlinkPending = false;
                eng.lionBlinkTimer = 0.14;
              } else {
                eng.lionBlinkTimer = 3.2 + Math.random() * 2.8;
              }
            }
          } else {
            eng.lionBlinkTimer -= dt;
            if (eng.lionBlinkTimer <= 0) {
              eng.lionBlinkElapsed = 0;
              eng.lionDoubleBlinkPending = Math.random() < 0.25;
            }
          }

          let blinkAmount = 0;
          if (eng.lionBlinkElapsed >= 0) {
            const bp = eng.lionBlinkElapsed / 0.24;
            blinkAmount =
              bp < 0.38 ? easeOutCubic(bp / 0.38) : 1 - easeInOutCubic((bp - 0.38) / 0.62);
          }

          const breath = Math.sin(elapsed * 1.45);
          const breathSlow = Math.sin(elapsed * 0.72 + 0.8);
          const headAmp = clamp(eng.width / 1100, 0.55, 1.15);

          const headDx = eng.lionLookX * 11.5 * headAmp;
          const headDy = eng.lionLookY * 7.2 * headAmp + breath * 2.6;
          const headRot = eng.lionLookX * 0.042 + breathSlow * 0.011;
          const headScaleX = 1 - Math.abs(eng.lionLookX) * 0.016 + breath * 0.008;
          const headScaleY = 1 + breath * 0.01 - eng.lionLookY * 0.008;

          const relCropX = rig.cropX - rig.pivotX;
          const relCropY = rig.cropY - rig.pivotY;

          ctx.save();
          ctx.translate(rig.pivotX + headDx * 0.42, rig.pivotY + headDy * 0.45);
          ctx.rotate(headRot * 0.48);
          ctx.scale(1 + breath * 0.012, 1 + breath * 0.014);
          ctx.drawImage(rig.maneLayer, relCropX, relCropY, rig.cropW, rig.cropH);
          ctx.restore();

          ctx.save();
          ctx.translate(rig.pivotX + headDx, rig.pivotY + headDy);
          ctx.rotate(headRot);
          ctx.scale(headScaleX, headScaleY);
          ctx.drawImage(rig.faceLayer, relCropX, relCropY, rig.cropW, rig.cropH);

          drawLiveLionEye(
            ctx,
            rig.leftEye,
            eng.lionLookX,
            eng.lionLookY,
            blinkAmount,
            eng.lionSquint,
            eng.lionEyeGlow
          );
          drawLiveLionEye(
            ctx,
            rig.rightEye,
            eng.lionLookX,
            eng.lionLookY,
            blinkAmount,
            eng.lionSquint,
            eng.lionEyeGlow
          );
          ctx.restore();
        }

        // 3C. Subtle Royal Golden Turntable Orbital Ring & Rotating Spokes beneath the 8 Crystal Bowls
        {
          const orbit = getCarouselOrbitMetrics(eng.width, eng.height);
          ctx.save();
          // Outer dark-gold turntable groove
          ctx.beginPath();
          ctx.ellipse(orbit.orbitCx, orbit.orbitCy + 4, orbit.orbitRx, orbit.orbitRy, 0, 0, TWO_PI);
          ctx.strokeStyle = 'rgba(226, 178, 78, 0.24)';
          ctx.lineWidth = 2.2;
          ctx.stroke();

          ctx.beginPath();
          ctx.ellipse(
            orbit.orbitCx,
            orbit.orbitCy + 4,
            orbit.orbitRx * 0.94,
            orbit.orbitRy * 0.94,
            0,
            0,
            TWO_PI
          );
          ctx.strokeStyle = 'rgba(248, 206, 98, 0.12)';
          ctx.lineWidth = 1;
          ctx.stroke();

          // Rotating radial spokes anchored to each crystal bowl
          for (let i = 0; i < POT_COUNT; i++) {
            const b = bowlLayouts[i];
            if (!b) continue;
            const spokeGrad = ctx.createLinearGradient(orbit.orbitCx, orbit.orbitCy + 4, b.cx, b.daisY);
            spokeGrad.addColorStop(0, 'rgba(226, 178, 78, 0)');
            spokeGrad.addColorStop(
              1,
              i === spotlightPotIdx ? 'rgba(248, 206, 98, 0.36)' : 'rgba(226, 178, 78, 0.12)'
            );
            ctx.beginPath();
            ctx.moveTo(orbit.orbitCx, orbit.orbitCy + 4);
            ctx.lineTo(b.cx, b.daisY);
            ctx.strokeStyle = spokeGrad;
            ctx.lineWidth = i === spotlightPotIdx ? 1.8 : 1;
            ctx.stroke();
          }
          ctx.restore();
        }

        // 4. Render All 8 Cut-Crystal Bowls Back-to-Front on the Circular Carousel
        const drawOrderBowls = [...bowlLayouts].sort((a, b) => a.daisY - b.daisY);
        const pulse = Math.sin(elapsed * 1.85);
        const handTargetH = clamp(spinBowl.bowlRx * 6.5, 440, 720);

        for (let bIdx = 0; bIdx < drawOrderBowls.length; bIdx++) {
          const b = drawOrderBowls[bIdx];
          const pIdx = b.potIndex;
          const slotData = potsRef.current[pIdx];
          const isDone = Boolean(slotData?.done);
          const isLocked = Boolean(slotData?.locked);
          const isSpotlighted = pIdx === spotlightPotIdx;
          const isHovered = pIdx === eng.hoveredPotIndex;
          const isSpinBowl = pIdx === eng.spinPotIndex;

          const focusBoost = isSpotlighted
            ? eng.phase === 'celebrating'
              ? 0.34
              : eng.phase === 'spinning'
                ? 0.28
                : isHovered
                  ? 0.26
                  : 0.21 + pulse * 0.025
            : isHovered
              ? 0.16
              : 0.07;

          // Contact shadow under pedestal
          ctx.save();
          const pedShadow = ctx.createRadialGradient(
            b.cx,
            b.daisY + 3,
            b.bowlRx * 0.14,
            b.cx,
            b.daisY + 3,
            b.bowlRx * 0.95
          );
          pedShadow.addColorStop(0, 'rgba(8, 4, 0, 0.72)');
          pedShadow.addColorStop(0.65, 'rgba(8, 4, 0, 0.26)');
          pedShadow.addColorStop(1, 'rgba(8, 4, 0, 0)');
          ctx.fillStyle = pedShadow;
          ctx.beginPath();
          ctx.ellipse(b.cx, b.daisY + 3, b.bowlRx * 0.95, 11, 0, 0, TWO_PI);
          ctx.fill();
          ctx.restore();

          // Gallery spotlight, aura & caustic under this cut-crystal bowl
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          if (isSpotlighted) {
            const beamTopY = Math.max(48, b.rimY - b.bowlRy * 2.25);
            const beamBotY = b.daisY + 10;
            const beamMidY = (beamTopY + beamBotY) * 0.52;
            const beamHalfH = Math.max(45, (beamBotY - beamTopY) * 0.5);
            const beamHalfW = b.bowlRx * 1.42;

            ctx.save();
            ctx.translate(b.cx, beamMidY);
            ctx.scale(1, beamHalfH / Math.max(1, beamHalfW));
            const beamGrad = ctx.createRadialGradient(0, 0, beamHalfW * 0.08, 0, 0, beamHalfW);
            beamGrad.addColorStop(0, `rgba(255, 240, 198, ${focusBoost * 0.36})`);
            beamGrad.addColorStop(0.45, `rgba(216, 238, 255, ${focusBoost * 0.22})`);
            beamGrad.addColorStop(0.78, `rgba(248, 206, 98, ${focusBoost * 0.08})`);
            beamGrad.addColorStop(1, 'rgba(3, 4, 10, 0)');
            ctx.fillStyle = beamGrad;
            ctx.beginPath();
            ctx.arc(0, 0, beamHalfW, 0, TWO_PI);
            ctx.fill();
            ctx.restore();
          }

          const aura = ctx.createRadialGradient(
            b.cx,
            b.cy - b.bowlRy * 0.06,
            b.bowlRx * 0.14,
            b.cx,
            b.cy,
            b.bowlRx * 1.32
          );
          aura.addColorStop(0, `rgba(218, 244, 255, ${focusBoost * 0.65})`);
          aura.addColorStop(0.48, `rgba(248, 206, 98, ${focusBoost * 0.4})`);
          aura.addColorStop(1, 'rgba(3, 4, 10, 0)');
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.ellipse(b.cx, b.cy, b.bowlRx * 1.32, b.bowlRy * 1.42, 0, 0, TWO_PI);
          ctx.fill();

          const caustic = ctx.createRadialGradient(
            b.cx,
            b.daisY + 2,
            b.bowlRx * 0.08,
            b.cx,
            b.daisY + 2,
            b.bowlRx * 0.96
          );
          caustic.addColorStop(
            0,
            isDone
              ? `rgba(74, 222, 128, ${focusBoost * 0.65})`
              : `rgba(255, 236, 172, ${focusBoost * 0.56})`
          );
          caustic.addColorStop(0.55, `rgba(210, 238, 255, ${focusBoost * 0.22})`);
          caustic.addColorStop(1, 'rgba(3, 4, 10, 0)');
          ctx.fillStyle = caustic;
          ctx.beginPath();
          ctx.ellipse(b.cx, b.daisY + 2, b.bowlRx * 0.96, 10, 0, 0, TWO_PI);
          ctx.fill();
          ctx.restore();

          // LAYER A: Cut-Crystal Bowl Back Wall + Solid Gold Pedestal Base
          ctx.save();
          if (isLocked && !isSpotlighted) {
            ctx.globalAlpha = 0.84;
          }
          if (eng.bowlLayers) {
            ctx.drawImage(
              eng.bowlLayers.pedestalAndBack,
              b.bowlImgX,
              b.bowlImgY,
              b.bowlImgSize,
              b.bowlImgSize
            );
          }
          ctx.restore();

          // Crisp Pedestal Pot Medallion (1..8) mounted cleanly on the Gold Pedestal Front
          const medR = clamp(b.bowlRx * 0.29, 13, 24);
          const medY = b.bowlImgY + b.bowlImgSize * 0.745;
          ctx.save();
          if (isSpotlighted) {
            ctx.shadowColor = 'rgba(255, 226, 128, 0.72)';
            ctx.shadowBlur = 14;
          }
          ctx.beginPath();
          ctx.arc(b.cx, medY, medR + 2.2, 0, TWO_PI);
          ctx.fillStyle = isDone
            ? '#4ADE80'
            : isSpotlighted
              ? '#FFF0AA'
              : '#D49A2A';
          ctx.fill();
          ctx.shadowBlur = 0;

          const medGrad = ctx.createRadialGradient(b.cx, medY - medR * 0.25, 1.5, b.cx, medY, medR);
          medGrad.addColorStop(0, isSpotlighted ? '#243F85' : '#162756');
          medGrad.addColorStop(0.75, '#091126');
          medGrad.addColorStop(1, '#040814');
          ctx.beginPath();
          ctx.arc(b.cx, medY, medR, 0, TWO_PI);
          ctx.fillStyle = medGrad;
          ctx.fill();
          ctx.strokeStyle = isSpotlighted ? '#F5C451' : '#A66D14';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          if (eng.crestBuffer) {
            ctx.save();
            ctx.globalAlpha = 0.2;
            const logoSz = medR * 1.48;
            ctx.drawImage(
              eng.crestBuffer,
              b.cx - logoSz / 2,
              medY - logoSz / 2,
              logoSz,
              logoSz
            );
            ctx.restore();
          }

          ctx.fillStyle = isDone ? '#86EFAC' : '#FFF8E7';
          ctx.font = `900 ${Math.round(medR * 1.1)}px "Plus Jakarta Sans", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(b.pot), b.cx, medY + 0.5);

          // Crisp tabular count directly below the pedestal medallion so loaded vs empty pots read instantly
          const bowlRemaining = slotData?.entries?.length ?? 0;
          const countFontSz = Math.round(clamp(medR * 0.52, 9.5, 12));
          ctx.font = `800 ${countFontSz}px "Plus Jakarta Sans", system-ui, sans-serif`;
          ctx.fillStyle = isDone
            ? '#86EFAC'
            : bowlRemaining === 0
              ? 'rgba(148, 163, 184, 0.72)'
              : isSpotlighted
                ? '#FFE8A3'
                : 'rgba(255, 241, 181, 0.88)';
          ctx.fillText(`${bowlRemaining}/8`, b.cx, b.daisY + countFontSz * 0.92);
          ctx.restore();

          // LAYER B: Folded Parchment Slips & Dipped Gloved Hand INSIDE this Crystal Bowl
          const slips = eng.potSlips[pIdx] ?? [];
          const slipW = clamp(b.bowlRx * 0.31, 12, 23);
          const slipH = slipW * 0.58;

          ctx.save();
          ctx.beginPath();
          ctx.ellipse(b.cx, b.rimY, b.rimRx, b.rimRy, 0, Math.PI, TWO_PI);
          ctx.bezierCurveTo(
            b.cx + b.bowlRx * 1.06,
            b.cy,
            b.cx + b.bowlRx * 0.85,
            b.cy + b.bowlRy * 0.72,
            b.cx + b.bowlRx * 0.44,
            b.cy + b.bowlRy * 0.86
          );
          ctx.lineTo(b.cx - b.bowlRx * 0.44, b.cy + b.bowlRy * 0.86);
          ctx.bezierCurveTo(
            b.cx - b.bowlRx * 0.85,
            b.cy + b.bowlRy * 0.72,
            b.cx - b.bowlRx * 1.06,
            b.cy,
            b.cx - b.rimRx,
            b.rimY
          );
          ctx.closePath();
          ctx.rect(0, 0, eng.width, b.rimY + b.rimRy);
          ctx.clip();

          const drawOrderSlips: number[] = [];
          for (let i = 0; i < slips.length; i++) {
            if ((isLifting || isUnfolding) && isSpinBowl && i === eng.chosenSlipIndex) continue;
            drawOrderSlips.push(i);
          }
          drawOrderSlips.sort((a, z) => slips[a].y - slips[z].y);

          const splitIdx = Math.floor(drawOrderSlips.length * 0.65);
          for (let k = 0; k < splitIdx; k++) {
            const s = slips[drawOrderSlips[k]];
            const sx = b.cx + s.x * b.bowlRx * 0.78;
            const sy = b.cy + s.y * b.bowlRy * 0.72;
            const isTarget =
              isSpinBowl &&
              eng.phase === 'spinning' &&
              eng.drawElapsed >= STIR_END &&
              drawOrderSlips[k] === eng.chosenSlipIndex
                ? 0.9
                : 0;
            drawCrumpledPaperWad(
              ctx,
              sx,
              sy,
              s.angle,
              s.flipPhase,
              slipW * s.scale,
              slipH * s.scale,
              s.foldSeed,
              s.tintVariant,
              isTarget
            );
          }

          if (isSpinBowl && handVisible && !isLifting && !isUnfolding) {
            drawHandSprite(
              eng.handStirSprite,
              handX,
              handY,
              handTargetH,
              handTilt,
              1 - pinchBlend
            );
            drawHandSprite(
              eng.handPinchSprite,
              handX,
              handY,
              handTargetH,
              handTilt,
              pinchBlend
            );
          }

          for (let k = splitIdx; k < drawOrderSlips.length; k++) {
            const s = slips[drawOrderSlips[k]];
            const sx = b.cx + s.x * b.bowlRx * 0.78;
            const sy = b.cy + s.y * b.bowlRy * 0.72;
            const isTarget =
              isSpinBowl &&
              eng.phase === 'spinning' &&
              eng.drawElapsed >= STIR_END &&
              drawOrderSlips[k] === eng.chosenSlipIndex
                ? 0.9
                : 0;
            drawCrumpledPaperWad(
              ctx,
              sx,
              sy,
              s.angle,
              s.flipPhase,
              slipW * s.scale,
              slipH * s.scale,
              s.foldSeed,
              s.tintVariant,
              isTarget
            );
          }

          ctx.restore(); // End bowl interior clip

          // LAYER C: Transparent Cut-Crystal Specular Reflections & Front Rim Lip
          if (eng.bowlLayers) {
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.globalAlpha = isSpotlighted ? 0.92 : isLocked ? 0.62 : 0.78;
            ctx.drawImage(
              eng.bowlLayers.frontGlass,
              b.bowlImgX,
              b.bowlImgY,
              b.bowlImgSize,
              b.bowlImgSize
            );
            ctx.restore();

            ctx.save();
            ctx.beginPath();
            ctx.ellipse(b.cx, b.rimY + b.rimRy * 0.12, b.rimRx, b.rimRy, 0, 0.06, Math.PI - 0.06);
            ctx.strokeStyle = isSpotlighted
              ? 'rgba(255, 244, 200, 0.78)'
              : isHovered
                ? 'rgba(224, 242, 254, 0.65)'
                : 'rgba(224, 242, 254, 0.38)';
            ctx.lineWidth = isSpotlighted ? 2.1 : 1.4;
            ctx.stroke();
            ctx.restore();
          }
        }

        // 5. Hand lifting pinched crumpled slip ABOVE the crystal bowls into top-center spotlight
        if (handVisible && isLifting) {
          const activeSlips = eng.potSlips[eng.spinPotIndex] ?? [];
          const chosen = activeSlips[eng.chosenSlipIndex];
          const liftSlipW = clamp(spinBowl.bowlRx * 0.42, 18, 28);
          drawCrumpledPaperWad(
            ctx,
            handX,
            handY + 6,
            lerp(-0.28, 0, liftT),
            lerp(0.6, 0, liftT),
            liftSlipW * 1.28,
            liftSlipW * 0.74,
            chosen ? chosen.foldSeed : 1.37,
            0,
            1
          );
          drawHandSprite(eng.handPinchSprite, handX, handY, handTargetH, handTilt, 1);
        } else if (handVisible && isUnfolding) {
          drawHandSprite(eng.handPinchSprite, handX, handY, handTargetH, handTilt, pinchBlend);
          drawHandSprite(eng.handStirSprite, handX, handY, handTargetH, handTilt, 1 - pinchBlend);
        }

        // 6. Seamless Un-crumple Morph into Multi-Fold Luxury Parchment Opening Card
        if (isUnfolding && eng.pendingWinner) {
          const targetCardW = clamp(eng.width * 0.28, 220, Math.min(360, eng.width * 0.72));
          const targetCardH = Math.round(targetCardW * 0.56);
          const uncrumpleP = easeOutCubic(clamp(unfoldT / 0.24, 0, 1));
          const scrollUnfoldP = clamp((unfoldT - 0.1) / 0.9, 0, 1);

          if (uncrumpleP < 0.98) {
            const activeSlips = eng.potSlips[eng.spinPotIndex] ?? [];
            const chosen = activeSlips[eng.chosenSlipIndex];
            const liftSlipW = clamp(spinBowl.bowlRx * 0.42, 18, 28);
            ctx.save();
            ctx.globalAlpha = 1 - smoothstep(0.45, 0.98, uncrumpleP);
            drawCrumpledPaperWad(
              ctx,
              centerX,
              showcaseY + lerp(6, 0, uncrumpleP),
              0,
              0,
              lerp(liftSlipW * 1.28, targetCardW * 0.24, uncrumpleP),
              lerp(liftSlipW * 0.74, targetCardH * 0.42, uncrumpleP),
              chosen ? chosen.foldSeed : 1.37,
              0,
              1,
              uncrumpleP
            );
            ctx.restore();
          }

          if (scrollUnfoldP > 0.01) {
            const displayLabel = eng.pendingWinner.label;
            ctx.save();
            ctx.globalAlpha = smoothstep(0.01, 0.18, scrollUnfoldP);
            drawUnfoldingParchmentCard(
              ctx,
              eng.parchmentBuffer,
              centerX,
              showcaseY,
              targetCardW,
              targetCardH,
              scrollUnfoldP,
              displayLabel
            );
            ctx.restore();
          }
        }

        // 7. Golden Celebration Sparks
        if (eng.sparks.length > 0) {
          const alive: Spark[] = [];
          for (let i = 0; i < eng.sparks.length; i++) {
            const s = eng.sparks[i];
            s.life -= dt;
            if (s.life > 0) {
              s.x += s.vx * dt;
              s.y += s.vy * dt;
              s.vy += 170 * dt;
              const alpha = clamp(s.life / 0.8, 0, 1);
              ctx.beginPath();
              ctx.arc(s.x, s.y, s.size, 0, TWO_PI);
              ctx.fillStyle = s.isWhite
                ? `rgba(255, 250, 224, ${alpha})`
                : `rgba(245, 196, 81, ${alpha})`;
              ctx.fill();
              alive.push(s);
            }
          }
          eng.sparks = alive;
        }

        ctx.restore();
      };

      rafId = requestAnimationFrame(drawFrame);

      return () => {
        alive = false;
        cancelAnimationFrame(rafId);
        observer?.disconnect();
        document.removeEventListener('visibilitychange', syncPause);
        window.removeEventListener('resize', updateSize);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerdown', onPointerDown);
      };
    }, []);

    return (
      <div
        ref={containerRef}
        className="absolute inset-0 w-full h-full overflow-hidden bg-[#04060D]"
      >
        <canvas ref={canvasRef} className="block w-full h-full touch-pan-y" />
      </div>
    );
  }
);
