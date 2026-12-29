import { useState } from 'react';
import { timeline, type Project, type Edit } from '@hh-jianpu/video-core';
import { Button } from '../../components/ui/shadcn';
type Props = {
  list: ReturnType<typeof timeline>;
  index: number;
  time: number;
  jump: (i: number, at?: number) => void;
  edit: (e: Edit) => void;
  assets: Project['assets'];
};
const clock = (t: number) =>
  Math.floor(t / 60000000) + ':' + ((t / 1e6) % 60).toFixed(2).padStart(5, '0');
export default function Timeline({
  list,
  index,
  time,
  jump,
  edit,
  assets,
}: Props) {
  const [handle, set] = useState<{
    side: 'start' | 'end';
    x: number;
    width: number;
    delta: number;
  }>();
  const s = list[index],
    total = list[list.length - 1].end,
    point = s.start + time - s.clip.start;
  const pct = (n: number) => (100 * n) / total + '%';
  const seek = (pos: number) => {
    const i = list.findIndex((seg) => seg.end > pos);
    if (i >= 0) jump(i, list[i].clip.start + pos - list[i].start);
  };
  return (
    <section
      className="border-t border-divider bg-paper px-5 py-3 text-xs"
      aria-label="剪辑时间轴"
    >
      <div className="mb-2 flex items-center justify-between text-secondary">
        <span className="font-semibold text-ink">
          时间轴 {clock(point)} / {clock(total)}
        </span>
        {handle
          ? '裁剪 ' + clock(handle.delta)
          : '拖动片段排序 · 拖动两端裁剪 · 点击谱页定位'}
      </div>
      <div className="relative">
        <input
          aria-label="成片位置"
          className="block w-full cursor-pointer"
          type="range"
          min={0}
          max={total - 1}
          value={point}
          onChange={(e) => seek(+e.target.value)}
        />
        <div className="relative mt-1 h-7">
          {list.map(({ clip, start, spans }) =>
            spans.map((span) => (
              <Button
                key={clip.id + ':' + span.from}
                variant="unstyled"
                className="absolute h-7 overflow-hidden border-r border-paper bg-selection text-link"
                style={{
                  left: pct(start + span.from),
                  width: pct(span.to - span.from),
                }}
                onClick={() => seek(start + span.from)}
              >
                第 {span.page} 页
              </Button>
            )),
          )}
        </div>
        <div className="relative mt-1 h-12">
          {list.map(({ clip, start, end }, i) => (
            <div
              key={clip.id}
              className={
                'absolute flex h-12 overflow-hidden rounded-md border-2 ' +
                (i === index
                  ? 'border-link bg-selection'
                  : 'border-divider bg-canvas')
              }
              style={{ left: pct(start), width: pct(end - start) }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('application/hh-clip');
                if (id) edit({ type: 'move', clip: id, index: i });
              }}
            >
              {(['start', 'end'] as const).map((side) => (
                <Button
                  key={side}
                  aria-label={
                    '片段 ' + (i + 1) + (side === 'start' ? ' 起点' : ' 终点')
                  }
                  variant="unstyled"
                  className={
                    'w-3 shrink-0 cursor-ew-resize touch-none bg-ink text-white ' +
                    (side === 'end' ? 'order-last' : '')
                  }
                  onPointerDown={(e) => {
                    jump(i);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    set({
                      side,
                      x: e.clientX,
                      width:
                        e.currentTarget.parentElement!.parentElement!
                          .clientWidth,
                      delta: 0,
                    });
                  }}
                  onPointerMove={(e) => {
                    if (
                      !handle ||
                      !e.currentTarget.hasPointerCapture(e.pointerId)
                    )
                      return;
                    const delta = Math.max(
                      0,
                      Math.min(
                        end - start - 33334,
                        Math.round(
                          (total * (e.clientX - handle.x)) / handle.width,
                        ) * (side === 'start' ? 1 : -1),
                      ),
                    );
                    set({ ...handle, delta });
                    jump(
                      i,
                      side === 'start'
                        ? clip.start + delta
                        : clip.end - delta - 1,
                    );
                  }}
                  onPointerCancel={() => set(undefined)}
                  onPointerUp={() => {
                    if (handle?.delta)
                      edit({
                        type: 'trim',
                        clip: clip.id,
                        start:
                          clip.start + (side === 'start' ? handle.delta : 0),
                        end: clip.end - (side === 'end' ? handle.delta : 0),
                      });
                    set(undefined);
                  }}
                >
                  │
                </Button>
              ))}
              <Button
                draggable
                onDragStart={(e) =>
                  e.dataTransfer.setData('application/hh-clip', clip.id)
                }
                onClick={() => jump(i)}
                variant="unstyled"
                className="min-w-0 flex-1 cursor-grab px-2"
              >
                <span className="truncate">
                  {i + 1} · {assets.find((a) => a.id === clip.asset)?.name}
                </span>
              </Button>
            </div>
          ))}
        </div>
        <div
          className="pointer-events-none absolute inset-y-3 w-0.5 bg-link"
          style={{ left: pct(point) }}
        />
      </div>
    </section>
  );
}
