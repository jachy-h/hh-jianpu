import { z } from 'zod';
export const id = z.string().uuid();
const time = z.number().int().nonnegative().safe();
const fraction = z.number().min(0).max(1);
export const layout = z.object({
  mode: z.enum(['auto', 'gradient', 'split', 'float']),
  ratio: z.number().min(0.12).max(0.65),
  top: fraction,
});
const frame = z.object({
  zoom: z.number().min(1).max(4),
  x: fraction,
  y: fraction,
});
const page = z
  .object({
    asset: id,
    from: fraction.default(0),
    to: fraction.default(1),
    anchors: z.array(z.string().min(1).max(200)).min(1),
  })
  .refine((p) => p.to > p.from);
const sheet = z.array(page).min(1).max(500);
const cue = z.object({ at: time, anchor: z.string(), number: time.positive() });
const clip = z.object({
  id,
  asset: id,
  start: time,
  end: time,
  frame,
  sheet: id.optional(),
  cues: z.array(cue),
});
export const asset = z.object({
  id,
  name: z.string(),
  kind: z.enum(['video', 'image']),
  duration: time,
  audio: z.boolean(),
  width: time.positive(),
  height: time.positive(),
  rotation: z.number(),
});
const preset = z.enum(['1080x1920', '1920x1080', '1080x1080']);
export const schema = z.object({
  schemaVersion: z.literal(1),
  projectId: id,
  revision: time,
  assets: z.array(asset),
  sheets: z.record(id, sheet),
  defaultSheet: id.optional(),
  clips: z.array(clip),
  layout,
  preset,
  name: z.string().min(1).max(128).default('未命名项目'),
  sources: z.record(id, z.string()).default({}),
  modified: time.default(0),
});
export type Project = z.infer<typeof schema>;
export type Clip = Project['clips'][number];
export type Pages = z.input<typeof sheet>;
export function create(projectId: string): Project {
  return schema.parse({
    schemaVersion: 1,
    projectId,
    revision: 0,
    assets: [],
    sheets: {},
    clips: [],
    layout: { mode: 'auto', ratio: 0.3, top: 0 },
    preset: '1080x1920',
  });
}
export const operation = z.discriminatedUnion('type', [
  z.object({ type: z.literal('preset'), preset }),
  z.object({ type: z.literal('add'), asset: id, clip: id }),
  z.object({ type: z.literal('sheet'), sheet: id, pages: sheet }),
  z.object({
    type: z.literal('assign'),
    clip: id.optional(),
    sheet: id.nullable(),
  }),
  z.object({ type: z.literal('layout'), layout }),
  z.object({ type: z.literal('frame'), clip: id, frame }),
  z.object({ type: z.literal('move'), clip: id, index: time }),
  z.object({ type: z.literal('remove'), clip: id }),
  z.object({ type: z.literal('trim'), clip: id, start: time, end: time }),
  z.object({ type: z.literal('split'), clip: id, at: time, next: id }),
  z.object({
    type: z.literal('turn'),
    clip: id,
    at: time,
    page: time.positive().nullable(),
  }),
]);
export type Edit = z.input<typeof operation>;
export function pages(p: Project, c: Clip) {
  return p.sheets[c.sheet ?? p.defaultSheet ?? ''] ?? [];
}
export function resolvePage(p: Project, c: Clip, q: z.infer<typeof cue>) {
  const list = pages(p, c);
  const matches = list.filter((v) => v.anchors.includes(q.anchor));
  return matches.length === 1 ? list.indexOf(matches[0]) + 1 : 0;
}
export function current(p: Project, c: Clip, t: number) {
  let n = 1;
  for (const q of c.cues) if (q.at <= t) n = resolvePage(p, c, q) || n;
  return n;
}
function cut(p: Project, c: Clip, start: number, end: number): Clip {
  if (start < c.start || end > c.end || start >= end)
    throw Error('裁剪范围无效');
  const cues = c.cues.filter((q) => q.at >= start && q.at < end);
  const prev = c.cues
    .filter((q) => q.at < start && resolvePage(p, c, q))
    .slice(-1)[0];
  if (prev && !cues.some((q) => q.at === start && resolvePage(p, c, q)))
    cues.unshift({ ...prev, at: start });
  return { ...c, start, end, cues };
}
export function apply(source: Project, edits: Edit[]) {
  const p = structuredClone(source);
  edits.forEach((raw, i) => {
    try {
      const e = operation.parse(raw);
      const find = (key: string) => p.clips.find((c) => c.id === key);
      if (e.type === 'preset') {
        p.preset = e.preset;
        return;
      }
      if (e.type === 'layout') {
        p.layout = e.layout;
        return;
      }
      if (e.type === 'sheet') {
        if (
          e.pages.some(
            (v) =>
              !p.assets.some((a) => a.id === v.asset && a.kind === 'image'),
          )
        )
          throw Error('缺少谱图');
        p.sheets[e.sheet] = e.pages;
        return;
      }
      if (e.type === 'assign') {
        if (e.sheet && !p.sheets[e.sheet]) throw Error('曲谱不存在');
        const affected = p.clips.filter((c) =>
          e.clip ? c.id === e.clip : !c.sheet,
        );
        const old = affected.map((c) =>
          c.cues.map((q) => resolvePage(p, c, q) || q.number),
        );
        if (e.clip) {
          const c = find(e.clip);
          if (!c) throw Error('片段不存在');
          c.sheet = e.sheet ?? undefined;
        } else p.defaultSheet = e.sheet ?? undefined;
        affected.forEach((c, j) =>
          c.cues.forEach((q, k) => {
            q.number = old[j][k];
            q.anchor = pages(p, c)[q.number - 1]?.anchors[0] ?? '';
          }),
        );
        return;
      }
      if (e.type === 'add') {
        const a = p.assets.find((v) => v.id === e.asset && v.kind === 'video');
        if (!a || find(e.clip)) throw Error('缺少视频或片段 ID 重复');
        p.clips.push({
          id: e.clip,
          asset: e.asset,
          start: 0,
          end: a.duration,
          cues: [],
          frame: { zoom: 1, x: 0.5, y: 0.5 },
        });
        return;
      }
      const c = find(e.clip);
      if (!c) throw Error('片段不存在');
      const j = p.clips.indexOf(c);
      switch (e.type) {
        case 'frame':
          c.frame = e.frame;
          break;
        case 'move':
          if (e.index >= p.clips.length) throw Error('位置无效');
          p.clips.splice(j, 1);
          p.clips.splice(e.index, 0, c);
          break;
        case 'remove':
          p.clips.splice(j, 1);
          break;
        case 'trim':
          p.clips[j] = cut(p, c, e.start, e.end);
          break;
        case 'split':
          if (find(e.next)) throw Error('片段 ID 重复');
          p.clips.splice(j, 1, cut(p, c, c.start, e.at), {
            ...cut(p, c, e.at, c.end),
            id: e.next,
          });
          break;
        case 'turn': {
          if (e.at < c.start || e.at >= c.end) throw Error('翻页时间越界');
          c.cues = c.cues.filter((q) => q.at !== e.at);
          if (e.page) {
            const v = pages(p, c)[e.page - 1];
            if (!v) throw Error('谱页不存在');
            c.cues.push({ at: e.at, number: e.page, anchor: v.anchors[0] });
            c.cues.sort((a, b) => a.at - b.at);
          }
          break;
        }
      }
    } catch (err) {
      throw Error('操作 ' + (i + 1) + ' · ' + String(err));
    }
  });
  return p;
}
export function timeline(p: Project) {
  let offset = 0;
  return p.clips.map((c) => {
    const start = offset;
    offset += c.end - c.start;
    const times = [...new Set([c.start, ...c.cues.map((q) => q.at)])];
    return {
      clip: c,
      start,
      end: offset,
      spans: times.map((at, i) => ({
        from: at - c.start,
        to: (times[i + 1] ?? c.end) - c.start,
        page: current(p, c, at),
      })),
    };
  });
}
export function check(p: Project) {
  const errors: string[] = [],
    warnings: string[] = [];
  if (!p.clips.length) errors.push('请添加视频');
  const seen = new Set<string>();
  p.clips.forEach((c, i) => {
    const key = c.sheet ?? p.defaultSheet;
    if (!key || !pages(p, c).length) {
      errors.push('片段 ' + (i + 1) + ' 缺少曲谱');
      return;
    }
    seen.add(key + ':' + current(p, c, c.start));
    for (const q of c.cues) {
      const n = resolvePage(p, c, q);
      if (!n)
        warnings.push(
          '片段 ' +
            (i + 1) +
            ' · ' +
            q.at / 1e6 +
            ' 秒 · 原第 ' +
            q.number +
            ' 页需确认',
        );
      else seen.add(key + ':' + n);
    }
  });
  const checked = new Set<string>();
  p.clips.forEach((c, i) => {
    const key = c.sheet ?? p.defaultSheet;
    if (!key || checked.has(key)) return;
    checked.add(key);
    pages(p, c).forEach((_, j) => {
      if (!seen.has(key + ':' + (j + 1)))
        warnings.push('片段 ' + (i + 1) + ' 起 · 第 ' + (j + 1) + ' 页未标记');
    });
  });
  return { errors, warnings };
}

// Preview and export use the same pixel rectangles. Reserve a separate score
// band when fitting a different aspect ratio would otherwise hide the player.
export function geometry(p: Project, c?: Clip) {
  const [width, height] = p.preset.split('x').map(Number);
  const a = p.assets.find((a) => a.id === c?.asset);
  const aspect = a ? a.width / a.height : width / height;
  const l = p.layout;
  const different = Math.abs((aspect * height) / width - 1) > 0.02;
  const auto = l.mode === 'auto';
  const side = auto && different && width > height && aspect < 1;
  const split = (auto && different) || l.mode === 'split';
  const inset = l.mode === 'float' ? 0.05 : 0;
  const band = Math.round((side ? width : height) * l.ratio);
  const videoX = 0,
    videoY = split && !side ? band : 0;
  const videoW = side ? width - band : width,
    videoH = height - videoY;
  const w = Math.round((side ? band : width) * (1 - 2 * inset));
  const h = Math.round((side ? height : band) * (1 - 2 * inset));
  const x = side ? width - (band + w) / 2 : (width - w) / 2;
  const y = split
    ? ((side ? height : band) - h) / 2
    : Math.round((height - h) * l.top);
  const scale = Math.min(videoW / aspect, videoH) * (c?.frame.zoom ?? 1);
  const dw = scale * aspect,
    dh = scale;
  const dx = (videoW - dw) * (c?.frame.x ?? 0.5),
    dy = (videoH - dh) * (c?.frame.y ?? 0.5);
  return {
    width,
    height,
    videoX,
    videoY,
    videoW,
    videoH,
    dx,
    dy,
    dw,
    dh,
    w,
    h,
    x,
    y,
    split,
    gradient: !split && (auto || l.mode === 'gradient'),
  };
}
