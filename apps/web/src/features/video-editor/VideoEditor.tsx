import { useEffect, useMemo, useRef, useState } from 'react';

import {
  apply,
  check,
  current,
  resolvePage,
  pages,
  geometry,
  timeline,
  type Project,
  type Edit,
  type Pages,
} from '@hh-jianpu/video-core';
import { Button, Input } from '../../components/ui/shadcn';
import {
  persist,
  backup,
  readFile,
  storeFile,
  missingFiles,
  hasTemporary,
  type Asset,
} from './storage';
import { inspect, supported } from './media';
import { withScore } from './score';
import { exportMovie } from './output';
import Timeline from './Timeline';
import { Select } from '../../components/ui/Select';

const uuid = () => crypto.randomUUID();
function useMedia(projectId: string, asset?: string, refresh = 0) {
  const [src, set] = useState({ asset: '', url: '' });
  useEffect(() => {
    if (!asset) return;
    let live = true,
      url = '';
    readFile(projectId, asset)
      .then((b) => {
        if (live) {
          url = URL.createObjectURL(b);
          set({ asset, url });
        }
      })
      .catch(() => {
        if (live) set({ asset, url: '' });
      });
    return () => {
      live = false;
      URL.revokeObjectURL(url);
    };
  }, [projectId, asset, refresh]);
  return src.asset === asset ? src.url : undefined;
}
export default function VideoEditor({
  initial,
  score,
  onClose,
}: {
  initial: Project;
  score?: string;
  onClose: () => void;
}) {
  const [p, set] = useState(initial),
    [message, note] = useState(''),
    [busy, lock] = useState(false);
  const [key, select] = useState(initial.clips[0]?.id ?? ''),
    [time, seek] = useState(0);
  const [missing, missingSet] = useState<Asset[]>([]);
  const [refresh, reload] = useState(0);
  const [progress, report] = useState<number | null>(null);
  const [ready, enable] = useState<boolean>();
  const [dirty, mark] = useState(false);
  const abort = useRef<AbortController>();
  const history = useRef<Project[]>([]);
  const previous = useRef(initial);
  const [title, rename] = useState(initial.name);
  const [choice, choose] = useState(
    initial.defaultSheet && initial.sources[initial.defaultSheet]
      ? initial.defaultSheet
      : '',
  );
  useEffect(() => {
    let live = true;
    void missingFiles(initial).then((v) => {
      if (live) missingSet(v);
    });
    return () => {
      live = false;
    };
  }, [initial]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (busy || dirty || hasTemporary(p)) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy, dirty, p]);
  useEffect(() => () => abort.current?.abort(), []);
  const [rows, count] = useState('2'),
    [cuts, divide] = useState('50'),
    [single, scope] = useState(false);
  const ref = useRef<HTMLVideoElement>(null),
    play = useRef(false);
  const list = useMemo(() => timeline(p), [p]),
    index = Math.max(
      0,
      list.findIndex((s) => s.clip.id === key),
    ),
    c = list[index]?.clip;
  const t = c ? Math.max(c.start, Math.min(time, c.end - 1)) : 0;
  const n = c ? current(p, c, t) : 1,
    book = c ? pages(p, c) : [],
    page = book[n - 1];
  const video = useMedia(p.projectId, c?.asset, refresh),
    image = useMedia(p.projectId, page?.asset, refresh);
  const g = geometry(p, c);
  const [preview, setPreview] = useState<{
    k: 'top' | 'ratio' | 'zoom';
    value: number;
  }>();
  const display = preview
    ? geometry(
        preview.k === 'zoom'
          ? p
          : { ...p, layout: { ...p.layout, [preview.k]: preview.value } },
        preview.k === 'zoom' && c
          ? { ...c, frame: { ...c.frame, zoom: preview.value } }
          : c,
      )
    : g;
  const x = (v: number) => (100 * v) / g.width + '%',
    y = (v: number) => (100 * v) / g.height + '%';
  useEffect(() => {
    let live = true;
    enable(undefined);
    void supported(g.width, g.height).then((ok) => {
      if (live) enable(ok);
    });
    return () => {
      live = false;
    };
  }, [g.width, g.height]);
  const source = p.sources[choice] ?? score;
  const pending = hasTemporary(p);

  const drag = useRef<{ x: number; y: number; paper: boolean }>();
  async function run(task: () => Promise<void>) {
    lock(true);
    note('');
    try {
      await task();
    } catch (e) {
      note(String(e));
    } finally {
      lock(false);
    }
  }
  async function commit(next: Project, undo = false) {
    const draft = {
      ...next,
      revision: p.revision,
      name: title.trim() || p.name,
    };
    let result: Project;
    try {
      result = await persist(draft);
      mark(false);
    } catch (e) {
      if (!(e instanceof DOMException) || e.name !== 'QuotaExceededError')
        throw e;
      result = draft;
      mark(true);
      note('空间不足，修改仅在本页保留。请立即备份项目。');
    }
    if (!undo) {
      history.current.push(previous.current);
      if (history.current.length > 40) history.current.shift();
    } else history.current.pop();
    previous.current = result;
    if (!result.clips.some((a) => a.id === key)) {
      const next = result.clips[Math.min(index, result.clips.length - 1)];
      select(next?.id ?? '');
      seek(next?.start ?? 0);
    }
    set(result);
  }
  async function save(v: Project, edits: Edit[]) {
    await commit(apply(v, edits));
  }
  function undo() {
    const last = history.current[history.current.length - 1];
    if (last && !busy) void run(() => commit(last, true));
  }
  function edit(...edits: Edit[]) {
    if (!busy) void run(() => save(p, edits));
  }
  async function add(files: File[], kind: 'score' | 'image' | 'video') {
    const v = structuredClone(p);
    const edits: Edit[] = [],
      items: Pages = [];
    async function upload(file: File) {
      const a = await inspect(file);
      if ((kind === 'video') !== (a.kind === 'video'))
        throw Error('素材类型不匹配');
      await storeFile(p.projectId, a.id, file);
      v.assets.push(a);
      return a.id;
    }
    if (kind === 'video')
      for (const f of files)
        edits.push({ type: 'add', asset: await upload(f), clip: uuid() });
    else {
      if (kind === 'score') {
        if (!source) throw Error('请先选择简谱');
        const next = await withScore(
          v,
          source,
          Number(rows),
          single ? c?.id : undefined,
        );
        await commit(next);
        choose(
          (single
            ? next.clips.find((a) => a.id === c?.id)?.sheet
            : next.defaultSheet) ?? '',
        );
        return;
      }
      const old = single && c ? c.sheet : p.defaultSheet;
      const previous = old ? p.sheets[old] : [];
      const sheet = !files.length && old ? old : uuid();
      {
        const parts = [
          0,
          ...cuts
            .split(/[,，]/)
            .filter(Boolean)
            .map((x) => Number(x) / 100),
          1,
        ];
        if (
          parts.some(
            (x, i) => !Number.isFinite(x) || (i > 0 && x <= parts[i - 1]),
          )
        )
          throw Error('切分位置请按从小到大填写 0 到 100 之间的百分比');
        const asset = files.length ? await upload(files[0]) : previous[0].asset;
        parts.slice(1).forEach((to, i) =>
          items.push({
            asset,
            from: parts[i],
            to,
            anchors: [asset + '-' + parts[i] + '-' + to],
          }),
        );
      }
      edits.push({ type: 'sheet', sheet, pages: items });

      if (sheet !== old)
        edits.push({ type: 'assign', sheet, clip: single ? c?.id : undefined });
    }
    await save(v, edits);
  }
  function jump(i: number, at = list[i].clip.start, playing = false) {
    play.current = playing;
    select(list[i].clip.id);
    seek(at);
    if (i === index && ref.current) {
      ref.current.currentTime = at / 1e6;
      if (!playing) ref.current.pause();
    }
  }
  useEffect(() => {
    const el = ref.current;
    if (!el || !c) return;
    let frame = 0;
    const advance = () => {
      if (el.paused) return;
      const at = Math.round(el.currentTime * 1e6);
      if (at >= c.end) {
        el.pause();
        el.dispatchEvent(new Event('timeupdate'));
        return;
      }
      seek(at);
      frame = requestAnimationFrame(advance);
    };
    const begin = () => {
      cancelAnimationFrame(frame);
      advance();
    };
    el.addEventListener('playing', begin);
    if (!el.paused) begin();
    return () => {
      el.removeEventListener('playing', begin);
      cancelAnimationFrame(frame);
    };
  }, [c, video]);
  function tick() {
    const el = ref.current;
    if (!el || !c) return;
    const at = Math.round(el.currentTime * 1e6);
    if (at >= c.end || el.ended) {
      el.pause();
      if (list[index + 1]) jump(index + 1, undefined, true);
      else seek(c.end - 1);
    } else seek(at);
  }
  function turn(
    page: number | null,
    at = Math.max(
      c.start,
      Math.min(
        c.end - 1,
        Math.round((ref.current?.currentTime ?? t / 1e6) * 1e6),
      ),
    ),
  ) {
    edit({ type: 'turn', clip: c.id, at, page });
  }
  async function exportFilm() {
    ref.current?.pause();
    const { errors, warnings } = check(p);
    if (errors.length) throw Error(errors.join('\n'));
    if (
      !confirm(
        (warnings.length
          ? warnings.join('\n') + '\n未标记处沿用上一有效页。\n'
          : '') + '已检查预览，确认导出带原声的 MP4？导出时请保持页面打开。',
      )
    )
      return;
    abort.current = new AbortController();
    report(0);
    try {
      await exportMovie(
        { ...p, name: title.trim() || p.name },
        report,
        abort.current.signal,
      );
      note('导出完成，请查看浏览器下载列表。');
    } finally {
      report(null);
      abort.current = undefined;
    }
  }
  function playPause() {
    const el = ref.current;
    if (!el || !c) return;
    if (!el.paused) el.pause();
    else {
      if (t >= c.end - 1) el.currentTime = c.start / 1e6;
      void el.play().catch((e) => note(String(e)));
    }
  }
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (
        busy ||
        !c ||
        e.repeat ||
        (e.target instanceof Element &&
          e.target.closest(
            'input,textarea,[role="combobox"],[role="option"],[contenteditable]',
          ))
      )
        return;
      if (
        e.code === 'Space' &&
        e.target instanceof Element &&
        e.target.closest('button')
      )
        return;
      if (e.code === 'Space') playPause();
      else if (e.key === 'ArrowRight' && n < book.length) turn(n + 1);
      else if (e.key === 'ArrowLeft' && n > 1) turn(n - 1);
      else if ((e.metaKey || e.ctrlKey) && e.key === 'z') undo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });
  const row = 'flex flex-wrap items-center gap-2';
  const videoInput = useRef<HTMLInputElement>(null),
    imageInput = useRef<HTMLInputElement>(null);
  const pick = (kind: 'video' | 'image') => (
    <div>
      <Button
        className="w-full"
        variant="outline"
        onClick={() =>
          (kind === 'video' ? videoInput : imageInput).current?.click()
        }
      >
        {kind === 'video' ? '导入演奏视频' : '导入长图'}
      </Button>
      <input
        ref={kind === 'video' ? videoInput : imageInput}
        hidden
        type="file"
        multiple={kind === 'video'}
        accept={kind === 'video' ? 'video/*' : 'image/png,image/jpeg'}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) void run(() => add(files, kind));
        }}
      />
    </div>
  );
  return (
    <main className="flex h-dvh flex-col overflow-auto bg-paper text-ink">
      <header className="flex flex-wrap items-center gap-3 border-b border-divider px-4 py-3">
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => {
            if (
              (pending || dirty) &&
              !confirm('还有内容未保存，建议先备份。仍要离开吗？')
            )
              return;
            onClose();
          }}
        >
          ‹ 制作视频
        </Button>
        <Input
          aria-label="项目名称"
          className="max-w-52"
          maxLength={100}
          value={title}
          disabled={busy}
          onChange={(e) => rename(e.target.value)}
          onBlur={() => {
            if (title.trim() && title.trim() !== p.name)
              void run(() => commit(p));
            else rename(p.name);
          }}
        />
        <span role="status" className="mr-auto text-xs text-secondary">
          {progress !== null
            ? '导出中 · ' + progress + '%'
            : busy
              ? '处理中…'
              : dirty
                ? '剪辑未保存'
                : pending
                  ? '剪辑已保存 · 素材未存全'
                  : '已自动保存'}
        </span>
        <Button
          variant="ghost"
          disabled={busy || !history.current.length}
          onClick={undo}
        >
          撤销
        </Button>
        <Button
          variant="outline"
          disabled={busy || !!missing.length}
          onClick={() => run(() => backup(p))}
        >
          备份项目
        </Button>
        {progress !== null ? (
          <Button variant="outline" onClick={() => abort.current?.abort()}>
            取消导出
          </Button>
        ) : (
          <Button
            disabled={!ready || busy || !c || !!missing.length}
            onClick={() => run(exportFilm)}
          >
            导出 MP4
          </Button>
        )}
      </header>
      {(message ||
        pending ||
        dirty ||
        missing.length > 0 ||
        ready === false ||
        list.some((s) => s.end > 600000000)) && (
        <div
          role="alert"
          className="max-h-32 overflow-auto whitespace-pre-wrap bg-selection px-5 py-2 text-sm"
        >
          {message}
          {pending && <p>浏览器没有存下全部素材，关闭前请备份完整项目。</p>}
          {ready === false && (
            <p>
              当前设备不支持 H.264 / AAC 导出。可备份后换用支持编码的桌面 Chrome
              或 Edge。
            </p>
          )}
          {list.some((s) => s.end > 600000000) && (
            <p>成片超过 10 分钟，导出可能需要较长时间和更多空间。</p>
          )}
          {missing.map((a) => (
            <label className="block" key={a.id}>
              重新关联 {a.name}
              <input
                type="file"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  void run(async () => {
                    const info = await inspect(f);
                    if (
                      info.kind !== a.kind ||
                      info.width !== a.width ||
                      info.height !== a.height ||
                      Math.abs(info.duration - a.duration) > 50000
                    )
                      throw Error('素材尺寸或时长不符');
                    await storeFile(p.projectId, a.id, f);
                    missingSet(await missingFiles(p));
                    reload((v) => v + 1);
                  });
                }}
              />
            </label>
          ))}
        </div>
      )}
      <div className="grid min-h-[480px] flex-1 grid-cols-[240px_minmax(320px,1fr)_275px] overflow-auto">
        <fieldset
          disabled={busy}
          className="min-w-0 space-y-4 overflow-y-auto p-4 text-sm"
        >
          {pick('video')}
          {list.map(({ clip, end, start }, i) => (
            <Button
              key={clip.id}
              className="w-full justify-start"
              variant={index === i ? 'default' : 'outline'}
              onClick={() => jump(i)}
            >
              <span className="truncate">
                {i + 1}. {p.assets.find((a) => a.id === clip.asset)?.name}
              </span>
              {((end - start) / 1e6).toFixed(1)}s
            </Button>
          ))}
          {c && (
            <div className={row}>
              <Button
                variant="outline"
                disabled={!index}
                onClick={() =>
                  edit({ type: 'move', clip: c.id, index: index - 1 })
                }
              >
                前移
              </Button>
              <Button
                variant="outline"
                disabled={!list[index + 1]}
                onClick={() =>
                  edit({ type: 'move', clip: c.id, index: index + 1 })
                }
              >
                后移
              </Button>
              <Button
                variant="ghost"
                onClick={() => edit({ type: 'remove', clip: c.id })}
              >
                删除
              </Button>
              <Button
                variant="outline"
                disabled={t <= c.start}
                onClick={() =>
                  edit({ type: 'trim', clip: c.id, start: t, end: c.end })
                }
              >
                设为起点
              </Button>
              <Button
                variant="outline"
                disabled={t <= c.start}
                onClick={() =>
                  edit({ type: 'trim', clip: c.id, start: c.start, end: t })
                }
              >
                设为终点
              </Button>
              <Button
                disabled={t <= c.start}
                onClick={() =>
                  edit({ type: 'split', clip: c.id, at: t, next: uuid() })
                }
              >
                分割
              </Button>
            </div>
          )}
          <p className="border-t border-divider pt-3 text-xs leading-5 text-secondary">
            拖动时间轴定位，按空格播放或暂停。用左右方向键标记翻页。
          </p>
        </fieldset>
        <div
          className="flex min-h-0 flex-col items-center justify-center gap-3 bg-canvas p-4"
          style={{ containerType: 'size' }}
        >
          <div
            className="relative touch-none overflow-hidden bg-paper shadow-md"
            style={{
              aspectRatio: display.width / display.height,
              width:
                'min(100%, calc((100cqh - 106px) * ' +
                display.width / display.height +
                '))',
              flexShrink: 0,
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              const y = ((e.clientY - rect.top) * display.height) / rect.height;
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                paper: Boolean(
                  page &&
                  !display.split &&
                  y >= display.y &&
                  y <= display.y + display.h,
                ),
              };
            }}
            onPointerUp={(e) => {
              if (!drag.current || !c) return;
              const clamp = (v: number) => Math.min(1, Math.max(0, v));
              if (
                Math.hypot(
                  e.clientX - drag.current.x,
                  e.clientY - drag.current.y,
                ) < 3
              )
                return;
              if (drag.current.paper) {
                edit({
                  type: 'layout',
                  layout: {
                    ...p.layout,
                    top: clamp(
                      p.layout.top +
                        (e.clientY - drag.current.y) /
                          e.currentTarget.clientHeight /
                          (1 - p.layout.ratio),
                    ),
                  },
                });
                drag.current = undefined;
                return;
              }
              edit({
                type: 'frame',
                clip: c.id,
                frame: {
                  ...c.frame,
                  x: clamp(
                    c.frame.x +
                      (drag.current.x - e.clientX) /
                        e.currentTarget.clientWidth,
                  ),
                  y: clamp(
                    c.frame.y +
                      (drag.current.y - e.clientY) /
                        e.currentTarget.clientHeight,
                  ),
                },
              });
              drag.current = undefined;
            }}
          >
            {c ? (
              <div
                className="absolute overflow-hidden"
                style={{
                  left: x(display.videoX),
                  top: y(display.videoY),
                  width: x(display.videoW),
                  height: y(display.videoH),
                }}
              >
                <video
                  key={c.id}
                  src={video}
                  ref={ref}
                  playsInline
                  className="absolute max-w-none"
                  style={{
                    width: (display.dw / display.videoW) * 100 + '%',
                    height: (display.dh / display.videoH) * 100 + '%',
                    left: (display.dx / display.videoW) * 100 + '%',
                    top: (display.dy / display.videoH) * 100 + '%',
                  }}
                  onLoadedMetadata={(e) => {
                    e.currentTarget.currentTime = t / 1e6;
                    if (play.current) {
                      play.current = false;
                      void e.currentTarget.play();
                    }
                  }}
                  onTimeUpdate={tick}
                  onEnded={tick}
                  onError={() => note('浏览器无法播放此视频，请使用 H.264 MP4')}
                />
              </div>
            ) : (
              <p className="absolute inset-0 grid place-items-center bg-ink text-center text-white">
                导入视频开始剪辑
              </p>
            )}
            {page && image && (
              <div
                className="pointer-events-none absolute"
                style={{
                  top: y(display.y),
                  left: x(display.x),
                  width: x(display.w),
                  height: y(display.h),
                  background: display.gradient
                    ? 'linear-gradient(white 80%,transparent)'
                    : 'white',
                }}
              >
                {p.assets
                  .filter((a) => a.id === page.asset)
                  .map((a) => (
                    <svg
                      key={a.id}
                      width="100%"
                      height={display.gradient ? '80%' : '100%'}
                      viewBox={`0 ${a.height * page.from} ${a.width} ${a.height * (page.to - page.from)}`}
                    >
                      <image
                        href={image}
                        width={a.width}
                        height={a.height}
                        clipPath={`inset(${page.from * 100}% 0 ${(1 - page.to) * 100}% 0)`}
                      />
                    </svg>
                  ))}
              </div>
            )}
          </div>
          {c && (
            <>
              <div className={row}>
                <Button variant="outline" onClick={playPause}>
                  播放 / 暂停
                </Button>
                {((list[index].start + t - c.start) / 1e6).toFixed(2)} 秒
              </div>
              {!!book.length && (
                <div className={row}>
                  <Button
                    disabled={busy || n <= 1}
                    variant="outline"
                    onClick={() => turn(n - 1)}
                  >
                    上一页
                  </Button>
                  <Select
                    className="w-24"
                    ariaLabel="跳至谱页"
                    value={String(n)}
                    options={book.map((_, i) => ({
                      label: i + 1 + ' / ' + book.length,
                      value: String(i + 1),
                    }))}
                    onChange={(v) => turn(+v)}
                  />
                  <Button
                    disabled={busy || n >= book.length}
                    onClick={() => turn(n + 1)}
                  >
                    下一页
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
        <fieldset
          disabled={busy}
          className="min-w-0 space-y-3 p-4 text-sm overflow-y-auto"
        >
          <div className={row}>
            <strong>输出画幅</strong>
          </div>
          <Select
            ariaLabel="输出画幅"
            value={p.preset}
            options={[
              { value: '1080x1920', label: '竖屏 · 9:16' },
              { value: '1920x1080', label: '横屏 · 16:9' },
              { value: '1080x1080', label: '方形 · 1:1' },
            ]}
            onChange={(preset) => edit({ type: 'preset', preset })}
          />
          <p className="text-xs text-secondary">
            {p.preset.replace('x', ' × ')} · 30 fps
          </p>
          <div className={row}>
            <strong>简谱</strong>
            <label>
              <input
                type="checkbox"
                disabled={!c}
                checked={single}
                onChange={(e) => scope(e.target.checked)}
              />{' '}
              仅当前片段
            </label>
          </div>
          <div className={row}>
            {Object.keys(p.sources).length > 0 && (
              <Select
                ariaLabel="谱面来源"
                value={choice}
                onChange={choose}
                options={[
                  { label: '当前选择的曲谱', value: '' },
                  ...Object.keys(p.sources).map((value, i) => ({
                    value,
                    label: '项目曲谱 ' + (i + 1),
                  })),
                ]}
              />
            )}
            <Select
              className="w-28"
              ariaLabel="每页行数"
              value={rows}
              options={['1', '2', '3', '4'].map((value) => ({
                value,
                label: value + ' 行 / 页',
              }))}
              onChange={count}
            />
            <Button
              disabled={!source}
              onClick={() => run(() => add([], 'score'))}
            >
              使用当前谱
            </Button>
          </div>
          {c?.sheet && (
            <Button
              variant="outline"
              onClick={() => edit({ type: 'assign', clip: c.id, sheet: null })}
            >
              恢复默认曲谱
            </Button>
          )}
          <Input
            aria-label="切分百分比"
            value={cuts}
            placeholder="切分百分比，如 30,65"
            onChange={(e) => divide(e.target.value)}
          />
          <p>切分位置（%，逗号分隔，留空不切）</p>
          {pick('image')}
          {(() => {
            const id = single ? c?.sheet : p.defaultSheet;
            if (!id) return null;
            const source = p.sheets[id];
            return (
              source.every(
                (pg) =>
                  pg.asset === source[0].asset &&
                  pg.anchors[0].startsWith(pg.asset + '-'),
              ) && (
                <Button
                  variant="outline"
                  onClick={() => run(() => add([], 'image'))}
                >
                  重新切分长图
                </Button>
              )
            );
          })()}
          <div className={row}>
            {(['auto', 'gradient', 'split', 'float'] as const).map(
              (mode, i) => (
                <Button
                  size="sm"
                  key={mode}
                  variant={mode === p.layout.mode ? 'default' : 'outline'}
                  onClick={() =>
                    edit({ type: 'layout', layout: { ...p.layout, mode } })
                  }
                >
                  {['自动', '渐变', '分屏', '悬浮'][i]}
                </Button>
              ),
            )}
          </div>
          {(['ratio', 'top', 'zoom'] as const).map((k, i) => (
            <label className="flex justify-between" key={k}>
              {['简谱占比', '简谱位置', '视频缩放'][i]}
              <input
                type="range"
                disabled={k === 'zoom' ? !c : k === 'top' && g.split}
                min={[0.12, 0, 1][i]}
                max={[0.65, 1, 4][i]}
                step=".01"
                defaultValue={k === 'zoom' ? c?.frame.zoom : p.layout[k]}
                key={p.revision + '-' + index}
                onChange={(e) => setPreview({ k, value: +e.target.value })}
                onBlur={(e) => {
                  setPreview(undefined);
                  const v = +e.target.value;
                  if (k === 'zoom') {
                    if (c && v !== c.frame.zoom)
                      edit({
                        type: 'frame',
                        clip: c.id,
                        frame: { ...c.frame, zoom: v },
                      });
                  } else if (v !== p.layout[k])
                    edit({ type: 'layout', layout: { ...p.layout, [k]: v } });
                }}
                onPointerDown={(e) => e.currentTarget.focus()}
                onPointerUp={(e) => e.currentTarget.blur()}
              />
            </label>
          ))}
          {c?.cues.map((q) => (
            <div key={q.at} className={row}>
              <Button variant="ghost" onClick={() => jump(index, q.at)}>
                {((q.at - c.start) / 1e6).toFixed(2)}s · 第{' '}
                {resolvePage(p, c, q) || q.number} 页{' '}
                {!resolvePage(p, c, q) && '待确认'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => turn(null, q.at)}
              >
                移除
              </Button>
            </div>
          ))}

          {page && g.w < 800 && (
            <p className="text-xs text-secondary">
              谱面较窄，若看不清可减少每页行数后重新应用曲谱。
            </p>
          )}
        </fieldset>
      </div>
      {!!c && (
        <fieldset disabled={busy}>
          <Timeline
            list={list}
            index={index}
            time={t}
            jump={jump}
            edit={edit}
            assets={p.assets}
          />
        </fieldset>
      )}
    </main>
  );
}
