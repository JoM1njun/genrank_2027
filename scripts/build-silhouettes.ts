/**
 * 자유이용 확인 유물 이미지 기반 배경 제거·이진화 실루엣 PNG/SVG 생성 배치 스크립트
 *
 * 기능:
 * - data/snapshots/nmk-artifacts.json을 읽어 free_use_verified === true 항목만 처리
 * - 실제 이미지(PNG 내장 디코더 / 선택적 sharp JPEG·WebP 디코더)에서 외곽 배경 색상 추정 +
 *   경계 Flood-Fill 배경 제거 + 3x3 모폴로지 노이즈 제거로 이진 마스크 생성
 * - 투명 배경 이진 실루엣 PNG 및 벡터 SVG를 public/silhouettes/에 저장
 * - 오프라인 시드 폴백(--seed-fallback) 시 기형(병·주전자·향로·연적·항아리 등) 기반
 *   단색 실루엣 PNG/SVG를 생성하고 manifest에 method: "ceramic-contour-fallback" 기록
 *
 * 실행 예:
 *   node --experimental-strip-types scripts/build-silhouettes.ts
 *   node --experimental-strip-types scripts/build-silhouettes.ts --seed-fallback
 *   node --experimental-strip-types scripts/build-silhouettes.ts --size=320
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import type {
  MuseumArtifactsSnapshot,
  SilhouetteManifest,
  SilhouetteManifestEntry,
} from "../src/lib/server/snapshot.ts";
import { ensureDir, readJsonIfExists, writeJsonPretty } from "./lib/env-loader.ts";

interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array; // RGBA 4 bytes per pixel
}

interface CliOptions {
  seedFallback: boolean;
  size: number;
  threshold: number;
  fillHex: string;
}

function parseCliArgs(argv: string[]): CliOptions {
  const sizeArg = argv.find((a) => a.startsWith("--size="));
  const thresholdArg = argv.find((a) => a.startsWith("--threshold="));
  const fillArg = argv.find((a) => a.startsWith("--fill="));

  return {
    seedFallback: argv.includes("--seed-fallback"),
    size: sizeArg ? Math.min(1024, Math.max(128, Number(sizeArg.slice("--size=".length)) || 320)) : 320,
    threshold: thresholdArg ? Math.max(10, Number(thresholdArg.slice("--threshold=".length)) || 34) : 34,
    fillHex: fillArg ? fillArg.slice("--fill=".length).trim() : "#C9C4B8",
  };
}

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [201, 196, 184];
}

/* ===========================
 * 순수 Node PNG 디코더 / 인코더
 * =========================== */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createPngChunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBytes, Buffer.from(data)]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBytes, Buffer.from(data), crcBuf]);
}

export function encodeRgbaToPng(image: RgbaImage): Buffer {
  const { width, height, data } = image;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    const srcStart = y * stride;
    raw.set(data.subarray(srcStart, srcStart + stride), rowStart + 1);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    createPngChunk("IHDR", ihdr),
    createPngChunk("IDAT", compressed),
    createPngChunk("IEND", new Uint8Array(0)),
  ]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * 표준 비인터레이스 8비트 PNG(Gray/RGB/GA/RGBA)를 RGBA 버퍼로 디코딩한다.
 */
export function decodePngBuffer(buf: Buffer): RgbaImage | null {
  if (buf.length < 33) return null;
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buf[i] !== sig[i]) return null;
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const chunkData = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === "IHDR") {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      interlace = chunkData[12];
    } else if (type === "IDAT") {
      idatChunks.push(chunkData);
    } else if (type === "IEND") {
      break;
    }
  }

  if (width <= 0 || height <= 0 || bitDepth !== 8 || interlace !== 0) {
    return null;
  }

  const channelsByType: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };
  const bpp = channelsByType[colorType];
  if (!bpp) return null;

  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const recon = new Uint8Array(width * height * bpp);

  for (let y = 0; y < height; y++) {
    const filterType = inflated[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;

    for (let x = 0; x < stride; x++) {
      const rawByte = inflated[srcRow + x];
      const left = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const up = y > 0 ? recon[dstRow - stride + x] : 0;
      const upLeft = x >= bpp && y > 0 ? recon[dstRow - stride + x - bpp] : 0;

      let value = rawByte;
      if (filterType === 1) value = (rawByte + left) & 0xff;
      else if (filterType === 2) value = (rawByte + up) & 0xff;
      else if (filterType === 3) value = (rawByte + ((left + up) >>> 1)) & 0xff;
      else if (filterType === 4) value = (rawByte + paethPredictor(left, up, upLeft)) & 0xff;

      recon[dstRow + x] = value;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const s = i * bpp;
    if (colorType === 6) {
      rgba[p] = recon[s];
      rgba[p + 1] = recon[s + 1];
      rgba[p + 2] = recon[s + 2];
      rgba[p + 3] = recon[s + 3];
    } else if (colorType === 2) {
      rgba[p] = recon[s];
      rgba[p + 1] = recon[s + 1];
      rgba[p + 2] = recon[s + 2];
      rgba[p + 3] = 255;
    } else if (colorType === 4) {
      rgba[p] = recon[s];
      rgba[p + 1] = recon[s];
      rgba[p + 2] = recon[s];
      rgba[p + 3] = recon[s + 1];
    } else {
      rgba[p] = recon[s];
      rgba[p + 1] = recon[s];
      rgba[p + 2] = recon[s];
      rgba[p + 3] = 255;
    }
  }

  return { width, height, data: rgba };
}

/**
 * 선택적 sharp 모듈이 설치되어 있으면 JPEG/WebP/PNG 모두 디코딩, 없으면 내장 PNG 디코더 사용
 */
async function decodeImageBuffer(buf: Buffer): Promise<RgbaImage | null> {
  const pngDecoded = decodePngBuffer(buf);
  if (pngDecoded) {
    return pngDecoded;
  }

  try {
    // 런타임에 sharp가 설치되어 있는 경우에만 동적 로드
    const dynamicImport = new Function("m", "return import(m)") as (
      name: string
    ) => Promise<{ default: (input: Buffer) => { ensureAlpha: () => { raw: () => { toBuffer: (opts: { resolveWithObject: true }) => Promise<{ data: Buffer; info: { width: number; height: number } }> } } } }>;
    const sharpMod = await dynamicImport("sharp");
    const { data, info } = await sharpMod
      .default(buf)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return {
      width: info.width,
      height: info.height,
      data: new Uint8Array(data),
    };
  } catch {
    return null;
  }
}

/* ===========================
 * 배경 제거 + 이진화 + 벡터화
 * =========================== */

function downsampleRgba(src: RgbaImage, maxDim: number): RgbaImage {
  const scale = Math.min(1, maxDim / Math.max(src.width, src.height));
  if (scale >= 1) return src;

  const width = Math.max(16, Math.round(src.width * scale));
  const height = Math.max(16, Math.round(src.height * scale));
  const data = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y / height) * src.height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x / width) * src.width));
      const si = (sy * src.width + sx) * 4;
      const di = (y * width + x) * 4;
      data[di] = src.data[si];
      data[di + 1] = src.data[si + 1];
      data[di + 2] = src.data[si + 2];
      data[di + 3] = src.data[si + 3];
    }
  }
  return { width, height, data };
}

/**
 * 외곽 배경 샘플링 + 경계 Flood-Fill 배경 제거 + 3x3 모폴로지 이진화 마스크 생성
 */
export function buildBinaryMaskFromRgba(image: RgbaImage, threshold: number): Uint8Array {
  const { width, height, data } = image;
  const total = width * height;

  // 1. 투명 배경 이미지 여부 확인
  let transparentBorderCount = 0;
  let borderTotal = 0;
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;

  const samplePixel = (x: number, y: number): void => {
    const idx = (y * width + x) * 4;
    borderTotal += 1;
    if (data[idx + 3] < 128) {
      transparentBorderCount += 1;
    } else {
      bgR += data[idx];
      bgG += data[idx + 1];
      bgB += data[idx + 2];
    }
  };

  for (let x = 0; x < width; x++) {
    samplePixel(x, 0);
    samplePixel(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    samplePixel(0, y);
    samplePixel(width - 1, y);
  }

  const mask = new Uint8Array(total);
  if (transparentBorderCount > borderTotal * 0.4) {
    for (let i = 0; i < total; i++) {
      mask[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
    }
    return smoothBinaryMask(mask, width, height);
  }

  const opaqueBorder = Math.max(1, borderTotal - transparentBorderCount);
  const meanR = bgR / opaqueBorder;
  const meanG = bgG / opaqueBorder;
  const meanB = bgB / opaqueBorder;

  // 2. 경계 Flood-Fill로 외부 배경 픽셀만 제거 (유물 내부 구멍 방지)
  const visitedBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const thresholdSq = threshold * threshold;

  const isBgLike = (pixelIndex: number): boolean => {
    const p = pixelIndex * 4;
    if (data[p + 3] < 128) return true;
    const dr = data[p] - meanR;
    const dg = data[p + 1] - meanG;
    const db = data[p + 2] - meanB;
    return dr * dr + dg * dg + db * db <= thresholdSq;
  };

  const enqueueIfBg = (x: number, y: number): void => {
    const idx = y * width + x;
    if (visitedBg[idx]) return;
    if (isBgLike(idx)) {
      visitedBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(width - 1, y);
  }

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    if (cx > 0) enqueueIfBg(cx - 1, cy);
    if (cx + 1 < width) enqueueIfBg(cx + 1, cy);
    if (cy > 0) enqueueIfBg(cx, cy - 1);
    if (cy + 1 < height) enqueueIfBg(cx, cy + 1);
  }

  for (let i = 0; i < total; i++) {
    mask[i] = visitedBg[i] ? 0 : 1;
  }

  return smoothBinaryMask(mask, width, height);
}

function smoothBinaryMask(mask: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const row = (y + dy) * width;
        sum += mask[row + x - 1] + mask[row + x] + mask[row + x + 1];
      }
      out[y * width + x] = sum >= 5 ? 1 : 0;
    }
  }
  return out;
}

/**
 * 마스크의 전경 바운딩 박스를 정사각형 캔버스(size x size) 중앙에 여백 14%로 정규화 배치한다.
 */
function centerMaskOnCanvas(
  srcMask: Uint8Array,
  srcW: number,
  srcH: number,
  canvasSize: number
): Uint8Array {
  let minX = srcW;
  let minY = srcH;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      if (srcMask[y * srcW + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const out = new Uint8Array(canvasSize * canvasSize);
  if (maxX < minX || maxY < minY) return out;

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const inner = Math.round(canvasSize * 0.72);
  const scale = inner / Math.max(boxW, boxH);
  const dstW = Math.max(1, Math.round(boxW * scale));
  const dstH = Math.max(1, Math.round(boxH * scale));
  const offsetX = Math.floor((canvasSize - dstW) / 2);
  const offsetY = Math.floor((canvasSize - dstH) / 2);

  for (let y = 0; y < dstH; y++) {
    const sy = minY + Math.min(boxH - 1, Math.floor(y / scale));
    for (let x = 0; x < dstW; x++) {
      const sx = minX + Math.min(boxW - 1, Math.floor(x / scale));
      if (srcMask[sy * srcW + sx]) {
        out[(offsetY + y) * canvasSize + (offsetX + x)] = 1;
      }
    }
  }
  return out;
}

function maskToRgba(mask: Uint8Array, size: number, rgb: [number, number, number]): RgbaImage {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      const p = i * 4;
      data[p] = rgb[0];
      data[p + 1] = rgb[1];
      data[p + 2] = rgb[2];
      data[p + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

/**
 * 이진 마스크를 간결한 수평 스캔라인 런-렝스 SVG <path>로 변환한다.
 */
function maskToSvg(mask: Uint8Array, size: number, title: string, fillHex: string): string {
  const step = 2; // 2px 해상도로 경량화
  const commands: string[] = [];

  for (let y = 0; y < size; y += step) {
    let x = 0;
    while (x < size) {
      while (x < size && !mask[y * size + x]) x += step;
      if (x >= size) break;
      const startX = x;
      while (x < size && mask[y * size + x]) x += step;
      const runW = Math.min(size - startX, x - startX);
      commands.push(`M${startX} ${y}h${runW}v${step}h-${runW}Z`);
    }
  }

  const safeTitle = title.replace(/[<>&"]/g, "");
  const safeFill = /^#[0-9a-fA-F]{6}$/.test(fillHex) ? fillHex : "#C9C4B8";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="${safeTitle} 실루엣">`,
    `  <path fill="${safeFill}" d="${commands.join("")}"/>`,
    `</svg>`,
    "",
  ].join("\n");
}

/* ===================================================
 * 오프라인 시드 폴백용 도자기 기형 대칭 실루엣 프로파일
 * =================================================== */

type VesselProfileKey =
  | "bottle"
  | "ewer"
  | "incense"
  | "dropper"
  | "jar"
  | "flat_bottle"
  | "bowl"
  | "pillow";

function inferVesselProfile(title: string): VesselProfileKey {
  if (/주전자/.test(title)) return "ewer";
  if (/향로/.test(title)) return "incense";
  if (/연적/.test(title)) return "dropper";
  if (/편병|자라병/.test(title)) return "flat_bottle";
  if (/항아리/.test(title)) return "jar";
  if (/합|발/.test(title)) return "bowl";
  if (/베개|장군/.test(title)) return "pillow";
  return "bottle";
}

// 정규화 높이 t(0=상단, 1=하단) -> 반폭(0..0.42) 프로파일 테이블
const VESSEL_PROFILES: Record<VesselProfileKey, Array<[number, number]>> = {
  bottle: [
    [0.10, 0.08], [0.14, 0.06], [0.24, 0.07], [0.34, 0.22],
    [0.52, 0.26], [0.74, 0.18], [0.86, 0.14], [0.90, 0.15],
  ],
  ewer: [
    [0.12, 0.07], [0.18, 0.06], [0.26, 0.10], [0.42, 0.24],
    [0.64, 0.26], [0.82, 0.17], [0.88, 0.16],
  ],
  incense: [
    [0.12, 0.10], [0.22, 0.15], [0.36, 0.18], [0.48, 0.24],
    [0.62, 0.22], [0.72, 0.10], [0.84, 0.19], [0.88, 0.21],
  ],
  dropper: [
    [0.24, 0.07], [0.32, 0.16], [0.48, 0.25], [0.66, 0.24],
    [0.80, 0.18], [0.84, 0.15],
  ],
  jar: [
    [0.14, 0.16], [0.20, 0.15], [0.34, 0.30], [0.54, 0.34],
    [0.74, 0.25], [0.86, 0.18], [0.88, 0.18],
  ],
  flat_bottle: [
    [0.14, 0.07], [0.22, 0.06], [0.32, 0.28], [0.54, 0.32],
    [0.76, 0.26], [0.86, 0.17], [0.88, 0.17],
  ],
  bowl: [
    [0.32, 0.30], [0.46, 0.29], [0.64, 0.24], [0.76, 0.15], [0.82, 0.14],
  ],
  pillow: [
    [0.30, 0.30], [0.36, 0.33], [0.54, 0.31], [0.72, 0.33], [0.78, 0.28],
  ],
};

function interpolateHalfWidth(points: Array<[number, number]>, t: number): number {
  if (t < points[0][0] || t > points[points.length - 1][0]) return 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [t0, w0] = points[i];
    const [t1, w1] = points[i + 1];
    if (t >= t0 && t <= t1) {
      const ratio = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
      // 부드러운 코사인 보간
      const smooth = (1 - Math.cos(ratio * Math.PI)) / 2;
      return w0 + (w1 - w0) * smooth;
    }
  }
  return 0;
}

function buildCeramicFallbackMask(title: string, size: number): Uint8Array {
  const profileKey = inferVesselProfile(title);
  const points = VESSEL_PROFILES[profileKey];
  const mask = new Uint8Array(size * size);
  const cx = size / 2;

  for (let y = 0; y < size; y++) {
    const t = y / size;
    const hw = interpolateHalfWidth(points, t) * size;
    if (hw <= 0) continue;
    const left = Math.max(0, Math.floor(cx - hw));
    const right = Math.min(size - 1, Math.ceil(cx + hw));
    for (let x = left; x <= right; x++) {
      mask[y * size + x] = 1;
    }
  }

  // 주전자형이면 좌측 주구(spout)와 우측 손잡이(handle) 윤곽을 소박하게 추가
  if (profileKey === "ewer") {
    for (let y = Math.floor(size * 0.32); y < Math.floor(size * 0.68); y++) {
      const ty = (y - size * 0.32) / (size * 0.36);
      // 좌측 주구
      if (ty < 0.55) {
        const sx = Math.floor(cx - size * (0.20 + (0.55 - ty) * 0.22));
        for (let dx = -4; dx <= 4; dx++) {
          const px = sx + dx;
          if (px >= 0 && px < size) mask[y * size + px] = 1;
        }
      }
      // 우측 손잡이
      const hx = Math.floor(cx + size * (0.24 + Math.sin(ty * Math.PI) * 0.11));
      for (let dx = -4; dx <= 4; dx++) {
        const px = hx + dx;
        if (px >= 0 && px < size) mask[y * size + px] = 1;
      }
    }
  }

  return mask;
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  const options = parseCliArgs(process.argv.slice(2));
  const fillRgb = parseHexColor(options.fillHex);

  const snapshotPath = path.join(cwd, "data", "snapshots", "nmk-artifacts.json");
  const manifestPath = path.join(cwd, "data", "snapshots", "silhouettes-manifest.json");
  const outDir = path.join(cwd, "public", "silhouettes");

  const snapshot = readJsonIfExists<MuseumArtifactsSnapshot>(snapshotPath);
  if (!snapshot || snapshot.artifacts.length === 0) {
    throw new Error(
      "data/snapshots/nmk-artifacts.json이 없습니다. 먼저 scripts/sync-museums.ts를 실행하세요."
    );
  }

  ensureDir(outDir);

  const entries: SilhouetteManifestEntry[] = [];
  let generatedCount = 0;
  let skippedCount = 0;

  for (const artifact of snapshot.artifacts) {
    // 1. 자유이용 확인 게이트 (미확인 이미지는 절대 가공하지 않음)
    if (!artifact.free_use_verified) {
      skippedCount += 1;
      entries.push({
        artifact_id: artifact.id,
        title: artifact.title,
        free_use_verified: false,
        image_license_note: artifact.image_license_note,
        source_image_url: artifact.image_url,
        status: "skipped_unverified_license",
        png_path: null,
        svg_path: null,
        width: 0,
        height: 0,
        method: "none",
        note: "자유이용 라이선스 미확인으로 실루엣 생성 제외",
      });
      continue;
    }

    let finalMask: Uint8Array | null = null;
    let method: SilhouetteManifestEntry["method"] = "none";
    let note: string | undefined;

    if (artifact.image_url && !options.seedFallback) {
      try {
        const res = await fetch(artifact.image_url);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const imgBuf = Buffer.from(await res.arrayBuffer());
        const decoded = await decodeImageBuffer(imgBuf);
        if (!decoded) {
          throw new Error("지원하지 않는 이미지 포맷 (JPEG/WebP 처리 시 sharp 설치 권장)");
        }
        const resized = downsampleRgba(decoded, options.size);
        const rawMask = buildBinaryMaskFromRgba(resized, options.threshold);
        finalMask = centerMaskOnCanvas(rawMask, resized.width, resized.height, options.size);
        method = "image-binarized";
      } catch (err) {
        note = `실물 이미지 처리 실패: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    if (!finalMask && options.seedFallback) {
      finalMask = buildCeramicFallbackMask(artifact.title, options.size);
      method = "ceramic-contour-fallback";
      note = "오프라인 시드 기형 윤곽 폴백 (실물 자유이용 사진 동기화 시 자동 대체)";
    }

    if (!finalMask) {
      skippedCount += 1;
      entries.push({
        artifact_id: artifact.id,
        title: artifact.title,
        free_use_verified: artifact.free_use_verified,
        image_license_note: artifact.image_license_note,
        source_image_url: artifact.image_url,
        status: artifact.image_url ? "error" : "skipped_no_image",
        png_path: null,
        svg_path: null,
        width: 0,
        height: 0,
        method: "none",
        note: note ?? "이미지 URL 없음 (--seed-fallback 미지정)",
      });
      continue;
    }

    const pngFilename = `${artifact.id}.png`;
    const svgFilename = `${artifact.id}.svg`;
    const pngFullPath = path.join(outDir, pngFilename);
    const svgFullPath = path.join(outDir, svgFilename);

    const pngBuf = encodeRgbaToPng(maskToRgba(finalMask, options.size, fillRgb));
    const svgContent = maskToSvg(finalMask, options.size, artifact.title, options.fillHex);

    fs.writeFileSync(pngFullPath, pngBuf);
    fs.writeFileSync(svgFullPath, svgContent, "utf8");

    const publicPngUrl = `/silhouettes/${pngFilename}`;
    const publicSvgUrl = `/silhouettes/${svgFilename}`;

    artifact.silhouette_png_url = publicPngUrl;
    artifact.silhouette_svg_url = publicSvgUrl;

    generatedCount += 1;
    entries.push({
      artifact_id: artifact.id,
      title: artifact.title,
      free_use_verified: artifact.free_use_verified,
      image_license_note: artifact.image_license_note,
      source_image_url: artifact.image_url,
      status: "generated",
      png_path: publicPngUrl,
      svg_path: publicSvgUrl,
      width: options.size,
      height: options.size,
      method,
      note,
    });
  }

  const manifest: SilhouetteManifest = {
    schema_version: "1.0.0",
    generated_at: new Date().toISOString(),
    total_processed: snapshot.artifacts.length,
    generated_count: generatedCount,
    skipped_count: skippedCount,
    entries,
  };

  writeJsonPretty(snapshotPath, snapshot);
  writeJsonPretty(manifestPath, manifest);

  console.log(
    `[build-silhouettes] 완료: 생성=${generatedCount}건 (PNG+SVG), 제외=${skippedCount}건 -> public/silhouettes/`
  );
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((error) => {
    console.error("[build-silhouettes] 실패:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
