import { useSearchParams } from 'react-router-dom';
import type { Project } from '@hh-jianpu/video-core';
import {
  recent,
  loadProject,
  newProject,
  restore,
  removeProject,
} from '../features/video-editor/storage';
import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { LabHeader } from '../components/Labs/LabHeader';
import { Button } from '../components/ui/shadcn';
import { Select } from '../components/ui/Select';
import LoadingState from '../components/ui/LoadingState';
import { useStore } from '../store/useStore';
import { loadMyScores } from '../services/myScores';
import './labs.css';

const VideoEditor = lazy(() => import('../features/video-editor/VideoEditor'));
const steps = [
  [
    '新建项目或继续剪辑',
    '建议在电脑上使用 Chrome 或 Edge。选择编辑器当前谱或已保存的简谱，点「新建项目」。也可以直接打开最近项目，或从 .hhvideo 完整项目包恢复。全程在浏览器里处理，无需安装和上传。',
  ],
  [
    '导入视频，剪掉准备动作',
    '点「导入演奏视频」，可多选，推荐 H.264 编码的 MP4。选中左侧片段，拖动进度条到演奏开始处，点「设为起点」。在结束处点「设为终点」。剪掉中间一段时，在两端各分割一次，再选中间片段删除。用「前移」「后移」调整顺序。',
  ],
  [
    '放入简谱',
    '选好每页行数，点「使用当前谱」，默认每页两行。使用长图时，先输入从顶部算起的切分百分比，再点「导入长图」。例如输入 30,65 会切成三页，留空则保留整图。只给一段换谱时，选中它并勾选「仅当前片段」。',
  ],
  [
    '选择画幅和布局',
    '选择竖屏、横屏或方形。「自动」会保留完整画面，比例不同时将谱面单独分区。也可以手动切换布局。「渐变」让上方白色谱面融入视频，「分屏」将谱面与视频上下分开，「悬浮」在谱面两侧留出画面。调整简谱占比和视频缩放，拖动画面取景。叠加时可以上下拖动简谱。切换画幅会保留翻页时间。',
  ],
  [
    '边听边翻页',
    '从开头播放，在需要换谱的拍点按「下一页」。反复演奏时可按「上一页」或直接选页码。每次切换都会记下时间。点右侧标记回看，点「移除」后可重新标记。重新分页或换谱后，重点检查待确认的位置。',
  ],
  [
    '检查接缝并导出',
    '回放片段接缝和翻页点，在顶部修改项目名称，点「导出 MP4」。缺页时可取消并补标，或确认沿用上一有效页。导出期间请保持网页打开。完成后在浏览器下载列表中查看带原声的 MP4。推荐成片长度为 1～10 分钟。',
  ],
];
export default function VideoLabPage() {
  const [params, navigate] = useSearchParams();
  const projectId = params.get('project');
  const [projects, list] = useState<Project[]>([]);
  const [project, set] = useState<Project>();
  const [error, note] = useState('');
  const [busy, lock] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let live = true;
    if (projectId)
      loadProject(projectId)
        .then((v) => {
          if (live) set(v);
        })
        .catch(() => {
          if (live) note('找不到此项目，请从备份恢复。');
        });
    else {
      set(undefined);
      recent()
        .then((v) => {
          if (live) list(v);
        })
        .catch(() => note('浏览器存储不可用，请允许本站保存数据。'));
    }
    return () => {
      live = false;
    };
  }, [projectId]);
  async function open(task: () => Promise<Project>) {
    lock(true);
    note('');
    try {
      const v = await task();
      useStore.getState().stop();
      set(v);
      navigate({ project: v.projectId });
    } catch (e) {
      note(String(e));
    } finally {
      lock(false);
    }
  }
  const source = useStore((s) => s.source);
  const invalid = useStore((s) => s.parseErrors.length > 0);
  const [scores] = useState(loadMyScores);
  const [id, choose] = useState('');
  const selected = scores.find((s) => s.id === id);

  if (projectId && project?.projectId === projectId)
    return (
      <Suspense fallback={<LoadingState overlay />}>
        <VideoEditor
          key={projectId}
          initial={project}
          score={selected?.source ?? (invalid ? undefined : source)}
          onClose={() => navigate({}, { replace: true })}
        />
      </Suspense>
    );
  if (projectId && !error) return <LoadingState overlay />;
  return (
    <main className="lab-shell labs-page">
      <LabHeader
        title="制作视频"
        description="把简谱叠在演奏视频上，跟着音乐标记翻页，在浏览器中导出带原声的 MP4。"
      />
      <div className="lab-body mx-auto grid w-full max-w-5xl items-start gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <aside className="space-y-4 rounded-lg border border-divider bg-paper p-5 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
          <h2 className="font-semibold">选择简谱</h2>
          <Select
            ariaLabel="选择简谱"
            value={id}
            onChange={choose}
            options={[
              { label: '曲谱编辑器中的当前谱', value: '' },
              ...scores.map((s) => ({ value: s.id, label: s.title })),
            ]}
          />
          <p className="text-sm leading-6 text-secondary">
            {!id && invalid
              ? '当前谱有错误，请先修正或使用简谱图片。'
              : '也可以在制作时导入 PNG 或 JPEG 长图。'}
          </p>

          <Button
            className="w-full"
            disabled={busy}
            onClick={() => open(newProject)}
          >
            新建项目
          </Button>
          <Button
            variant="outline"
            className="w-full"
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            导入项目包
          </Button>
          <input
            ref={file}
            type="file"
            hidden
            accept=".hhvideo"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void open(() => restore(f));
            }}
          />
          <a className="block text-sm text-link" href="/score">
            打开曲谱编辑器
          </a>
          <p className="border-t border-divider pt-4 text-sm leading-6">
            自动保存仅限当前浏览器和站点。清除站点数据、更换设备前，请下载完整项目包。
          </p>
        </aside>
        <section className="min-w-0">
          {error && <p role="alert">{error}</p>}
          <h2 className="text-xl font-bold">最近项目</h2>
          {!projects.length && (
            <p className="py-5 text-secondary">
              还没有本地项目。新建后，可随时从这里继续剪辑。
            </p>
          )}
          <div className="mb-8 max-h-72 divide-y divide-divider overflow-auto">
            {projects.map((v) => (
              <div key={v.projectId} className="flex items-center gap-2 py-3">
                <Button
                  variant="ghost"
                  disabled={busy}
                  className="min-w-0 flex-1 justify-start"
                  onClick={() => open(() => loadProject(v.projectId))}
                >
                  <span className="truncate">{v.name}</span>
                </Button>
                <span className="text-xs text-secondary">
                  {v.clips.length} 段 ·{' '}
                  {Math.round(
                    v.clips.reduce((n, c) => n + c.end - c.start, 0) / 1e6,
                  )}{' '}
                  秒 · {new Date(v.modified).toLocaleDateString()}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      confirm(
                        '删除「' +
                          v.name +
                          '」及浏览器中的素材副本？原文件不受影响。',
                      )
                    )
                      try {
                        await removeProject(v);
                        list(await recent());
                      } catch (e) {
                        note(String(e));
                      }
                  }}
                >
                  删除
                </Button>
              </div>
            ))}
          </div>
          <h2 className="text-xl font-bold">使用步骤</h2>
          <ol className="divide-y divide-divider">
            {steps.map(([title, body], i) => (
              <li key={title} className="flex gap-4 py-5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-selection text-sm font-bold text-link">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="font-semibold leading-7">{title}</h3>
                  <p className="mt-1 leading-7 text-secondary">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <h3 className="mt-4 font-semibold">保存与备份</h3>
          <p className="mt-2 leading-7">
            顶部显示保存状态。点「备份项目」可下载包含原视频、简谱、时间轴和翻页记录的完整项目包。若提示空间不足，请在关闭页面前备份。缺少素材时可重新选择原文件。设备无法导出时，可在另一台电脑导入项目包继续。
          </p>
        </section>
      </div>
    </main>
  );
}
