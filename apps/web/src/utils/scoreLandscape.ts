function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

// 青瓷、靛蓝各占两份，暖赭和灰紫作点缀。
const PALETTES = ['jade', 'indigo', 'clay', 'iris', 'jade', 'indigo'] as const;

interface Ridge {
  readonly wash: string;
  readonly lines: string;
}

interface ScoreLandscape {
  readonly palette: typeof PALETTES[number];
  readonly sun: { readonly x: number; readonly y: number } | null;
  readonly distant: string;
  readonly slope: Ridge;
  readonly tide: Ridge;
  readonly gold: string;
  readonly grain: { readonly fine: string; readonly coarse: string };
}

// 同一山脊的线条合成一条路径，控制长列表中的 SVG 节点数量。
function engrave(contour: (offset: number) => string, count: number, random: () => number): Ridge {
  const first = contour(0);
  let offset = 0;
  let lines = first;
  for (let index = 1; index < count; index += 1) {
    offset += (1 + Math.floor(random() * 3)) / 2;
    lines += contour(offset);
  }
  return { wash: first + 'V96H0Z', lines };
}

// 细点覆盖画幅，较粗的墨粒沿局部墨色聚集。每种颗粒合成一条路径。
function buildPaperGrain(random: () => number): ScoreLandscape['grain'] {
  const centerX = 108 + random() * 62;
  const centerY = 43 + random() * 26;
  const count = 90 + Math.floor(random() * 66);
  let fine = '';
  let coarse = '';
  for (let index = 0; index < count; index += 1) {
    if (random() < 0.3) {
      const x = centerX + (random() + random() - 1) * 46;
      const y = centerY + (random() + random() - 1) * 29;
      coarse += `M${x.toFixed(1)} ${y.toFixed(1)}h${(0.3 + random() * 1.1).toFixed(1)}`;
    } else {
      const x = 45 + random() * 153;
      const y = 4 + random() * 83;
      fine += `M${x.toFixed(1)} ${y.toFixed(1)}h.18`;
    }
  }
  return { fine, coarse };
}

/** 根据曲名种子绘制固定的山水版画，画幅为 200 × 90。 */
export function buildScoreLandscape(seed: string): ScoreLandscape {
  const random = createRandom(hashString(seed));
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const palette = PALETTES[between(0, PALETTES.length - 1)];

  // 陡峭的山脊和舒展的波峰一高一低，错开两组线条最密的部分。
  const peak = between(17, 52);
  const bend = between(111, 142);
  const swell = 86 - peak + between(-7, 5);
  const crest = between(85, 151);
  const shore = between(24, 68);
  const slopeShoulder = between(18, 47);
  const tideShoulder = between(148, 190);
  const sun = random() < 0.55 ? { x: between(130, 179), y: between(16, 30) } : null;
  const slope = (i: number) =>
    `M0 90C72 90 ${bend - 26} ${80 + i} ${bend + i} ${51 + Math.round(peak / 2) + i}`
    + `S${bend + slopeShoulder + i} ${peak - 13 + 3 * i} 208 ${peak + 3 * i}`;
  const tide = (i: number) =>
    `M0 90C58 90 ${crest - 46} ${swell - 20 + 2 * i} ${crest} ${swell + 2 * i}`
    + `S${tideShoulder} ${swell + 15 + 2 * i} 208 ${shore + 3 * i}`;

  return {
    palette,
    sun,
    distant: `M0 80Q65 71 103 ${between(25, 55)}T166 ${between(31, 51)}T210 ${between(7, 34)}V96H0Z`,
    slope: engrave(slope, between(10, 18), random),
    tide: engrave(tide, between(8, 16), random),
    gold: peak < 36 ? slope(-2) : tide(-2),
    grain: buildPaperGrain(random),
  };
}
