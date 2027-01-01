import { AccordionPanel } from '../components/ui/Accordion';
import BackToTop from '../components/ui/BackToTop';
import { Button } from '../components/ui/shadcn';
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import TopBar from '../components/Layout/TopBar';
import SymbolReference from '../components/Help/SymbolReference';
import ScorePlayground from '../components/Help/ScorePlayground';
import { ProductFaqList } from '../components/Help/ProductFaq';
import { HELP_PAGE_VERSION, HELP_PAGE_UPDATED_DATE } from '../config';
import { RECORDING_COMPLETENESS_RULE, RECORDING_SCORE_RULE } from '../services/recordingScoreConfig';
import { productAnalyticsText } from '../productAnalyticsConfig';

const SECTIONS = [
  { id: 'start', title: '先试一首', hint: '第一次使用，从这里开始' },
  { id: 'write', title: '怎么写谱', hint: '音符、节奏和歌词' },
  { id: 'symbols', title: '符号速查', hint: '完整释义与键盘位置' },
  { id: 'save', title: '保存与备份', hint: '用本地文件夹备份曲谱' },
  { id: 'practice', title: '怎么练习', hint: '慢放、循环和移调' },
  { id: 'faq', title: '遇到问题', hint: '声音、拍数和显示' },
] as const;

const FIRST_SCORE = `---
标题: 小星星
速度: 80
---
Q 1 1 5 5 | 6 6 5 - |
C 一 闪 一 闪 亮 晶 晶
Q 4 4 3 3 | 2 2 1 - |
C 满 天 都 是 小 星 星`;

const TIME_SIGNATURE_EXAMPLE = `---
标题: 变拍练习
调号: C
拍号: 4/4
速度: 90
---
Q 1 2 3 4 | 5 4 3 2 |
@3/4@ 1 3 5 | 5 4 3 |
@4/4@ 2 3 4 5 | 1 - - - ||`;

const PLAYGROUND_PRESETS = [
  { id: 'twinkle', label: '小星星', source: FIRST_SCORE },
  {
    id: 'lyrics',
    label: '歌词',
    source: `---
标题: 写歌词
速度: 80
---
Q 1 2 3 4 |
C 我 的 歌 声`,
  },
  {
    id: 'voices',
    label: '双声部',
    source: `---
标题: 双声部
速度: 80
---
Q[upper] 3/5/ 7/1'/ 1' - |
Q[lower] 1 0 0 1 |`,
  },
  {
    id: 'repeat',
    label: '反复',
    source: `---
标题: 反复练习
速度: 80
---
||: 1 2 3 4 | 5 6 7 1' :|| 1' - - - |`,
  },
  {
    id: 'time-signature',
    label: '变拍号',
    source: TIME_SIGNATURE_EXAMPLE,
  },
  {
    id: 'ornament',
    label: '演奏符号',
    source: `---
标题: 演奏符号
速度: 80
---
#4 5 b7 1' |
(1 2 3) 4 |
1/2/ 3/4/ 5 6 |`,
  },
] as const;

interface ExampleProps {
  readonly children: string;
  readonly label?: string;
}

const Example: React.FC<ExampleProps> = ({ children, label = '输入示例' }) => (
  <div className="my-4 min-w-0 overflow-hidden rounded-xl border border-divider bg-score-paper">
    <p className="border-b border-divider px-4 py-2 text-xs text-secondary">{label}</p>
    <pre className="whitespace-pre-wrap break-words p-4 font-mono leading-7 text-ink"><code>{children}</code></pre>
  </div>
);

interface FoldProps {
  readonly title: string;
  readonly children: React.ReactNode;
}

const Fold: React.FC<FoldProps> = ({ title, children }) => (
  <AccordionPanel className="border-b border-divider" title={title} triggerClassName="py-4 font-medium text-ink">
    <div className="space-y-3 pb-5 leading-7 text-secondary">{children}</div>
  </AccordionPanel>
);

interface WritingRow {
  readonly title: string;
  readonly code: string;
  readonly meaning: string;
}

const BASIC_WRITING: readonly WritingRow[] = [
  { title: '写音符', code: '1 2 3 4 5 6 7', meaning: '哆、来、咪、发、嗦、啦、西' },
  { title: '停一拍', code: '0', meaning: '休止符，这一拍不发声' },
  { title: '分小节', code: '1 2 3 4 |', meaning: '用 | 隔开小节，4/4 拍每小节凑满 4 拍' },
  { title: '唱长一点', code: '1 -', meaning: '共 2 拍；每多一个 -，再延长 1 拍' },
  { title: '唱短一点', code: '1/ 2/', meaning: '每个音半拍；1// 是四分之一拍' },
  { title: '加附点', code: '1.', meaning: '唱 1 拍半；点写在数字后面' },
  { title: '高八度', code: "1'", meaning: '数字后加英文单引号' },
  { title: '低八度', code: '1,', meaning: '数字后加英文逗号，注意不是句号' },
];

const HelpPage: React.FC = () => {
  const [activeSection, setActiveSection] = useState<string>('start');
  const mainRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const handleScroll = () => {
    const main = mainRef.current;
    if (!main) return;
    // 到达页尾时也要选中最后一节，兼容大屏上无法滚到顶部的短章节。
    if (main.scrollHeight - main.scrollTop - main.clientHeight <= 8) {
      setActiveSection('faq');
      return;
    }
    const readingLine = main.getBoundingClientRect().top + Math.min(160, main.clientHeight / 4);
    const current = [...SECTIONS].reverse().find(section => {
      const node = sectionRefs.current[section.id];
      return node && node.getBoundingClientRect().top <= readingLine;
    });
    setActiveSection(current?.id ?? 'start');
  };

  const handleNavigate = (id: string) => {
    setActiveSection(id);
    sectionRefs.current[id]?.scrollIntoView({ block: 'start' });
    sectionRefs.current[id]?.focus({ preventScroll: true });
  };

  const sectionProps = (id: string) => ({
    id,
    ref: (node: HTMLElement | null) => { sectionRefs.current[id] = node; },
    tabIndex: -1,
    className: 'scroll-mt-6 outline-none',
  });

  return (
    <div className="hh-panel-enter flex h-dvh flex-col overflow-hidden bg-paper text-ink">
      <TopBar warm backTo="/" backLabel="首页" subtitle={<span className="hidden text-sm text-secondary sm:inline">/ 使用帮助</span>} />
      <div className="flex min-h-0 w-full flex-1 flex-col md:flex-row md:[--help-side-inset:max(0px,calc((100vw_-_72rem)/2))]">
        <aside className="shrink-0 border-b border-divider md:ml-[var(--help-side-inset)] md:w-56 md:overflow-y-auto md:border-b-0 md:border-r">
          <div className="px-6 pb-5 pt-10 hidden md:block">
            <p className="ui-section-title">简谱小手册</p>
            <p className="mt-2 text-xs text-secondary">从写下第一个音开始</p>
          </div>
          <nav aria-label="帮助目录" className="grid grid-cols-3 gap-1 p-2 md:flex md:flex-col md:px-3">
            {SECTIONS.map((section, index) => (
              <Button variant="unstyled" size={null} key={section.id} type="button" onClick={() => handleNavigate(section.id)} aria-current={activeSection === section.id ? 'location' : undefined}
                className={`shrink-0 rounded-lg px-1 py-3 text-center text-sm md:px-3 md:text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${activeSection === section.id ? 'bg-link-soft font-semibold text-link' : 'text-secondary hover:bg-selection/60 hover:text-ink'}`}>
                <span className="mr-2 hidden font-mono text-xs opacity-60 md:inline">0{index + 1}</span>{section.title}
                <span className="ml-6 mt-1 hidden text-xs font-normal text-secondary md:block">{section.hint}</span>
              </Button>
            ))}
          </nav>
        </aside>

        <main ref={mainRef} onScroll={handleScroll} className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain md:pr-[var(--help-side-inset)]">
          <div className="mx-auto max-w-3xl ui-reading py-8 md:py-12">
            <header className="mb-7 sm:mb-10">
              <p className="mb-3 text-xs font-medium tracking-widest text-link">写谱 · 听谱 · 练习</p>
              <h1 ref={headingRef} tabIndex={-1} className="ui-page-title">把数字，变成旋律。</h1>
              <p className="mt-4 leading-7 text-secondary">不用先学会所有符号。跟着下面三步，就能听到第一段旋律。</p>
              <p className="mt-2 leading-7"><a href="/classroom/" className="font-semibold text-link hover:underline">系统学习：进入简谱教室 →</a></p>
            </header>

            <div className="space-y-12 sm:space-y-16">
              <section {...sectionProps('start')} aria-labelledby="start-title">
                <h2 id="start-title" className="ui-section-title">01 <span className="ml-2">先试一首</span></h2>
                <ol className="my-6 grid gap-4 sm:grid-cols-3 sm:gap-5">
                  {[
                    ['打开曲谱', '回到首页，点击“新建曲谱”，或选一首示例。'],
                    ['改改数字', '在下方试写区直接改数字，谱面会立刻更新；写错了会标红。'],
                    ['点击播放', '回到曲谱页面，点击底部的播放按钮，听听旋律。'],
                  ].map(([title, description], index) => (
                    <li key={title} className="relative pl-7 sm:border-t-2 sm:border-divider sm:pl-0 sm:pt-3">
                      <span className="absolute left-0 top-0 font-mono text-sm text-secondary sm:static sm:text-xs">0{index + 1}</span>
                      <h3 className="mb-1 text-lg font-semibold sm:mt-1">{title}</h3>
                      <p className="text-sm leading-6 text-secondary">{description}</p>
                    </li>
                  ))}
                </ol>
                <h3 className="mt-8 text-lg font-semibold">先在这里改改看</h3>
                <p className="mt-1 text-xs leading-6 text-secondary">改源码，谱面会立刻更新；修改只留在当前页面，不会保存到你的曲谱。</p>
                <ScorePlayground presets={PLAYGROUND_PRESETS} defaultPresetId="twinkle" />
                <p className="mt-1 leading-7 text-secondary">数字是音符，<code>|</code> 是小节线，<code>-</code> 让前一个音多唱一拍。<br />以 <code>C</code> 开头的行是歌词，不想写歌词时可以省略。</p>
                <Link to="/" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-link hover:underline">去首页试试 <span aria-hidden="true">→</span></Link>
              </section>

              <section {...sectionProps('write')} aria-labelledby="write-title">
                <h2 id="write-title" className="ui-section-title">02 <span className="ml-2">怎么写谱</span></h2>
                <p className="mb-5 mt-3 leading-7 text-secondary">先记住这些常用写法。符号用英文输入，音符之间留空格；想边看边改，可以回到上面的试写区切换示例。</p>
                <div className="overflow-hidden rounded-xl border border-divider bg-score-paper">
                  <div className="hidden grid-cols-[7rem_10rem_1fr] gap-3 border-b border-divider bg-link-soft/50 px-4 py-3 text-xs text-secondary lg:grid"><span>想要</span><span>这样写</span><span>含义</span></div>
                  <dl className="divide-y divide-divider/70">
                    {BASIC_WRITING.map(row => (
                      <div key={row.title} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1 px-4 py-3 lg:grid-cols-[7rem_10rem_1fr]">
                        <dt className="text-sm font-medium">{row.title}</dt>
                        <dd className="font-mono text-sm text-link">{row.code}</dd>
                        <dd className="col-span-2 text-xs leading-6 text-secondary lg:col-span-1">{row.meaning}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <p className="mt-3 text-xs leading-6 text-secondary">上面的拍数以 4/4 拍为例。不写调号、拍号和速度时，默认 C 调、4/4 拍、速度 120。</p>
                <h3 className="mb-1 mt-8 text-lg font-semibold">需要时，再学这些</h3>
                <div>
                  <Fold title="写歌词">
                    <p>旋律行以 Q 开头，歌词行以 C 开头。一字对一个音，空格方便阅读，标点不占音符。</p>
                    <Example>{'Q 1 2 3 4 |\nC 我 的 歌 声'}</Example>
                    <p>一个音唱多个字，用括号：<code>C (我们) 的 歌 声</code>。某个音不唱词，用 <code>_</code> 占位。</p>
                    <p>同一旋律配多段歌词时，用 <code>C</code> 写第一段、<code>C2</code> 写第二段、<code>C3</code> 写第三段（最多 99 段）。各段从曲首独立对齐，显示在旋律下方；双声部可用 <code>C2[upper]</code> 和 <code>C2[lower]</code>。</p>
                    <p>休止符、延长线、换气、倚音和用方括号标出的前奏不用配歌词。同一段号的多行歌词会从曲首依次分配，不会在每行旋律下重新开始；多出的词不显示，词少了则后面的音不配词。</p>
                  </Fold>
                  <Fold title="改标题、调号、拍号和速度">
                    <p>把下面这段放在曲谱最前面，修改冒号后的内容。开头和结尾的三条短横线都要保留。</p>
                    <Example>{'---\n标题: 我的曲谱\n调号: C\n拍号: 4/4\n速度: 80\n---'}</Example>
                    <p>速度数字越小，播放越慢。也可添加“作曲”等信息；基础字段兼容 title、key、time、tempo。</p>
                    <p>6/8 拍中，<code>1/</code> 占一拍，<code>1</code> 占两拍。速度始终按每分钟四分音符数计算；节拍器按拍号分母换算拍点，6/8 每拍是八分音符。</p>
                    <p>需要注释时，在这两个 <code>---</code> 之间单独写一行，以 <code>#</code> 或 <code>//</code> 开头。音符行内不能写注释。</p>
                  </Fold>
                  <Fold title="中途变拍号">
                    <p>在需要换拍的小节前写 <code>@3/4@</code>，通常放在上一小节的小节线之后。标记不占拍，后面的音符按新拍号组成小节；标记本身也会开始新小节。</p>
                    <Example label="完整示例">{TIME_SIGNATURE_EXAMPLE}</Example>
                    <p>单声部曲谱有弱起或结尾不足拍时，可以在开头的元信息中另写一行 <code>不完整小节：首尾</code>。首尾小节允许少拍，中间小节仍须足拍。听音扒谱生成的初稿已带此设置。</p>
                    <p>上面这首练习前两小节是 4/4，中间两小节变成 3/4，最后回到 4/4。谱子开头的拍号仍写在元信息里；如果第一个音前就写标记，会作为初始拍号。标记前如果已经有音符，会先收成上一小节，上一小节仍需写满原拍号。双声部曲谱要在两个声部对应小节写同样的标记。</p>
                  </Fold>
                  <Fold title="升降音、连线和演奏符号">
                    <p>输入 <code>#4</code> 升半音，输入 <code>b7</code> 降半音。谱面在数字左上方显示 ♯ 或 ♭。八度记号写在数字后，例如 <code>#4'</code>。</p>
                    <Example>{"#4 5 b7 1' |\n(1 2 3) 4 |\n1/2/ 3/4/ 5 6 |"}</Example>
                    <p><code>(1 2 3)</code> 用圆滑线连起音符，可跨小节；括号内全部同音（如 <code>(1 1)</code>）或单个括号音延续前音（如 <code>1 (1)</code>）时，会自动标为同音连线，播放只起音一次。括号要成对，嵌套时只处理最外层。</p>
                    <p>同音连线两端的音高必须相同。带升降号时，每个音都要输入升降号。例如，纸谱上用延音线连接的 <code>♭7 7</code>，在编辑器里应写成 <code>(b7 b7)</code>。</p>
                    <p><code>1/2/</code> 不留空格时，减时线相连；<code>1/ 2/</code> 留空格时各自独立。</p>
                    <p><code>[5 6 7 1']</code> 用方括号标前奏、过门或尾奏，谱面显示为小括号，且不占歌词位；圆滑线仍用 <code>( )</code>，两者可嵌套如 <code>[(5 3) 2]</code>。</p>
                    <ul className="list-disc space-y-1 pl-5">
                      <li><code>v</code> 或 <code>V</code>：换气，不占拍，可写在小节线旁。</li>
                      <li>在源码中点击音符，打开「民乐符号」添加指法、技法或力度。例 <code>{'5{推弓}{轻奏}'}</code>。每音最多四个，轻奏与重音互斥。拖动滑块可调整偏移、大小与角度。JPW 播放时仅力度标记改变音量。<a href="/labs/folk" className="underline">试用民乐符号</a></li>
                      <li><code>5!</code>：短顿音，占拍不变，发声更短（原时长的四分之一）。</li>
                      <li><code>^3/ 5</code>：在 5 前加倚音 3；倚音必须带 / 或 //，从主音借时。</li>
                      <li><code>~1</code> 单波音、<code>~~2</code> 复波音、<code>~.3</code> 下波音，占拍不变。</li>
                      <li><code>||</code>：结束线。</li>
                    </ul>
                    <p>短顿音暂不能与倚音、波音、圆滑线、同音连线或延长线组合。最多支持三条减时线、两个附点：单附点写 <code>1.</code>、<code>6/.</code>，双附点写 <code>1..</code>、<code>1/..</code>、<code>2//..</code>；两个附点把原时值乘 1.75。倚音最多两条减时线。<code>_</code> 只用于歌词占位。</p>
                  </Fold>
                  <Fold title="让一段旋律演奏两遍">
                    <p>把要重复的部分放在 <code>||:</code> 和 <code>:||</code> 之间。</p>
                    <Example>{"||: 1 2 3 4 | 5 6 7 1' :|| 1' - - - |"}</Example>
                    <p>播放顺序：第 1、2 小节 → 再奏第 1、2 小节 → 第 3 小节。只有 <code>:||</code> 时，从曲首重复一次。</p>
                    <p>可写多段顺序反复；相邻段可用 <code>:||:</code> 连接。<code>||:</code> 自身就划分小节，前面不必再加 <code>|</code>。前反复须有后反复，双声部须在对应位置写相同记号。</p>
                    <p>暂不支持嵌套反复、空反复段、跳房子、指定次数和 D.C./D.S.。选段循环会按书写顺序播放，忽略选段内的反复。</p>
                  </Fold>
                  <Fold title="同时写旋律和伴奏（双声部）">
                    <p>也可以从首页的“上下双声部”示例开始。上行写旋律，下行写伴奏，两行同时播放。</p>
                    <Example>{"Q[upper] 3/5/ 7/1'/ 1' - |\nQ[lower] 1 0 0 1 |"}</Example>
                    <p>两行小节数要一致，每小节各自凑满拍数。4/4 拍中，整小节不演奏就写 <code>0 0 0 0 |</code>。</p>
                    <p>歌词分别用 <code>C[upper]</code> 和 <code>C[lower]</code>，按各自声部从头分配。后续旋律行也要注明声部；普通 Q 行按先后顺序演奏，不会自动变成双声部。</p>
                    <p>在播放设置中可分别静音旋律或伴奏。目前支持两个单音声部，暂不支持和弦、琶音或第三声部。</p>
                  </Fold>
                </div>
              </section>

              <section {...sectionProps('symbols')} aria-labelledby="symbols-title">
                <h2 id="symbols-title" className="ui-section-title">03 <span className="ml-2">符号速查</span></h2>
                <SymbolReference scrollContainerRef={mainRef} />
              </section>

              <section {...sectionProps('save')} aria-labelledby="save-title">
                <h2 id="save-title" className="ui-section-title">04 <span className="ml-2">保存与备份</span></h2>
                <div className="mb-5 mt-5 rounded-xl border border-link/20 bg-link-soft px-5 py-4 leading-7">
                  <p className="font-medium">建议选择本地文件夹保存：本地文件夹备份正常时，误删浏览器数据也不会丢谱。</p>
                  <p className="mt-1 text-secondary">在支持文件夹选择的浏览器（如 Chrome / Edge 86+）中，打开首页「我的谱子 → 更改存储位置」，选择本地文件夹。曲谱会同步到文件夹的“曲谱”子目录，录音同步到“录音”子目录；清理浏览器网站数据后，磁盘上的文件仍在，重新授权原目录即可继续使用。</p>
                  <p className="mt-1 text-secondary">没有选择文件夹时，曲谱仍会自动保存到当前浏览器。清理网站数据前，请先选择本地文件夹备份，或手动复制谱文保存。</p>
                </div>
                <ol className="list-decimal space-y-3 pl-5 leading-7 text-secondary">
                  <li><strong className="font-medium text-ink">备份到本地：</strong>在首页「我的谱子 → 更改存储位置」选择本地文件夹，曲谱会同步保存为可再次编辑的 JSONC 文件。</li>
                  <li><strong className="font-medium text-ink">换设备：</strong>把曲谱文件传到新设备，在首页点击“导入曲谱”，在弹窗中选择文件或直接拖入文件。</li>
                  <li><strong className="font-medium text-ink">导入 MIDI：</strong>通过同一入口选择 .mid 或 .midi 文件。导入后可编辑简谱，时值会对齐到三十二分音符，最多保留两个声部。</li>
                </ol>
                <p className="my-4 text-xs leading-6 text-secondary">导入支持 JSON、JSONC 和旧版曲谱备份包。</p>
                <Fold title="本地文件夹备份与保存失败">
                  <p>选择文件夹后，曲谱保存在“曲谱”子目录，录音保存在“录音”子目录；旧版直接放在根目录的曲谱仍会正常读取。首次录音时也可以按提示选择文件夹。</p>
                  <p>浏览器自动保存和本地文件夹备份各有状态：“浏览器已保存”不代表“本地文件夹备份已同步”。浏览器保存失败，点击“重试保存”；本地文件夹备份失败，点击“重试”。浏览器重启、清理网站数据或清除权限后，需要重新授权：点击提示中的“重新授权”，或到首页「我的谱子 → 更改存储位置」重新选择原文件夹，并在浏览器弹窗中允许编辑。不支持选择本地文件夹时，请手动复制谱文自行保存。</p>
                  <p>编辑后如果和“我的谱子”里另一首曲谱逐字相同，自动保存会暂停并提示；内容仍保留在当前编辑器中，可点提示里的“保存”强制保存。另存为、移调、导入和目录恢复不受影响。</p>
                  <p>导入的备份不包含录音；选择本地文件夹时，复制整个文件夹即可连同录音一起备份。</p>
                  <p>重复导入相同曲谱会跳过；同一曲谱内容不同时，保留原谱并新增导入副本。文件夹与浏览器发生冲突时，会保留较旧内容为“冲突副本”，可核对后整理。</p>
                </Fold>
                <Fold title="开发者看板">
                  <p>开发者看板随站点部署在 `/_/dashboard/`，访问 `/_` 会自动跳转进入，页面标题为「开发者看板」，采用紧凑的深色遥测主题与自绘统计图表（站点累计趋势、每日新增、近 7 日浏览与访问趋势、社区练习趋势、练习天数与每日分布）。页面右上角提供低对比度悬浮目录（宽屏常驻，窄屏收起为小号「目录」图标按钮），可快速跳转到站点使用、产品使用和社区练习并高亮当前区块。打开后会通过 Supabase 公开只读统计 RPC 自动读取站点使用每日历史、近 7 日访问概览、社区公开练习汇总与最新结算的产品使用快照，并每 5 分钟自动重新读取更新数据（`/_/dashboard` 只是入口，不是访问控制，此处统计为公开聚合信息），不提供刷新/清空/文件导入按钮；读取失败保留当前视图并在下一次自动重试，未配置在线统计时显示提示。站点快照按北京时间日期展示累计访客、站点累计使用（起播/保存）、当日新增站点使用与站点访问转使用率（累计访客为 0 时显示「—」）；以上指标按浏览器去重，同一浏览器只计一次；相邻快照显示净增量和区间，统计起点缺失/变化或累计值回退时中断比较。站点使用明细默认开启，展示浏览量、访问次数、跳出率、平均停留时长、页面浏览、访问来源（每次访问）、新访客来源（首次触达）、站点版本、UTM、设备/浏览器/系统/屏幕/语言分组与 Web Vitals；只保存规范化枚举和分档，不保存完整 URL、查询参数、UA、IP 或地理位置，明细保留 90 天，关闭匿名使用统计后停止上报并清除本机标识。站点分组以图表展示次数与占比：页面浏览与 UTM 使用横向条形图，来源、设备、浏览器、操作系统、屏幕宽度与语言使用饼图，其中页面浏览与来源为第一行 2:1 布局、UTM 三项为第二行三列布局；页面浏览占比按浏览次数 ÷ 总浏览量计算，其余分组按分组访问次数 ÷ 总访问次数计算，所有分组直接展示实际值；悬停分组标题或图表元素时浮层显示次数、占比与总样本数量。图表支持悬停/点按显示明细，移动端长按不会选中文字；所有指标卡片、表头、图例和 Web Vitals 在悬停、键盘聚焦或点按时都会显示说明浮层，列出简短的解释与计算方式。访问转使用率不是用户留存，单曲练习人数变化只在本机保存曲谱 ID 与上次公开人数，不保存参与者资料。「产品使用」面板默认折叠并在标题旁提示「数据统计调试中」，点击标题展开；展开后展示最新结算的有效使用、留存率、来源统计、首次使用、次周留存率、回访访客和任务漏斗，并显示数据截止日与最近聚合时间；采集未满 7 天时不再显示「采集中」，缺失窗口按 0 处理：回访访客显示 0，分母为 0 的比率显示「—」；「近 7 日有效使用访客」先显示最近 7 个自然日（含今天）的滚动早期初步值并标注「早期数据 · 观察未满 7 天」，满 7 天后切换为完整结算快照，留存率仍按结算快照计算；「7 日首次使用率」先显示已观测浏览器的早期初步值并标注「观察未满 7 天」，满 7 天后切换为完整结算队列。所有公开指标直接展示实际值，不再做小样本隐藏或显示「样本不足」；缺失数据与分母为 0 显示「—」；原始事件、浏览器标识与账号资料不公开。</p>
                </Fold>
                <Fold title={productAnalyticsText.title}>
                  <p>{productAnalyticsText.description}</p>
                  <p>{productAnalyticsText.scope}</p>
                </Fold>
              </section>

              <section {...sectionProps('practice')} aria-labelledby="practice-title">
                <h2 id="practice-title" className="ui-section-title">05 <span className="ml-2">怎么练习</span></h2>
                <p className="mb-5 mt-3 leading-7 text-secondary">打开一首曲谱，在底部播放条调整。移动端点播放条右侧的上箭头展开完整设置。竹笛新手可以从首页“竹笛入门”的练习曲开始。</p>
                <dl className="divide-y divide-divider text-sm">
                  {[
                    ['慢一点练', '把练习速度调到 0.5×，熟悉后再加速。可选 0.5×～1.5×，不改变原谱速度。'],
                    ['留时间准备', '播放前选择 4、8 或 16 拍预备拍；选 0 拍则直接开始。'],
                    ['反复练一段', '先点“循环”按钮（移动端在展开面板中），再在预览中点击起点小节 A 和终点小节 B。移动端也可以长按任意小节，直接以它为起点开启循环。两端小节都会循环播放；再次点“循环”或清除选段后恢复全曲。'],
                    ['暂停或重来', '暂停后可接着播放，停止后回到开头。'],
                    ['选择跟谱方式', '移动端在展开面板中选择“平滑跟随”“整行翻页”或“手动”。手动模式不自动滚动，适合自己翻谱或双手演奏。'],
                    ['看得更清楚', '在播放条调整字号（移动端在展开面板中）。手动滚动后，点击“恢复播放跟随”继续自动跟谱。'],
                    ['按时值排版', '在播放与排版设置中选择“时值排版”，全曲采用同一拍宽，播放线匀速推进并在起音时对齐音符。密集音组会适当缩小，曲谱较宽时可横向滚动。简谱可单独开启“唱名”或“节奏线”，开启节奏线时粉色小球沿箭头跟谱。'],
                    ['换成五线谱', '在「播放与排版设置」的「谱面」中选择“五线谱”，同一播放区会显示单声部高音谱表；五线谱只支持时值排版，并可打开默认关闭的“简谱数字”对照。选择“五线谱+简谱”会在同一系统里上下对齐显示五线谱和完整简谱，共用小节线、拍点和跟谱播放线；该对照同样仅支持时值模式，并与单独五线谱使用同一套坐标。切换谱式和数字提示时保留播放进度、速度和循环；双声部、倚音或波音曲谱会继续显示简谱并在设置中说明原因。查看录音音高线或逐音核对源码时切回简谱。'],
                  ].map(([title, text]) => (
                    <div key={title} className="grid gap-1 py-4 sm:grid-cols-[7rem_1fr] sm:gap-4"><dt className="font-medium">{title}</dt><dd className="leading-7 text-secondary">{text}</dd></div>
                  ))}
                </dl>
                <Fold title="播放区快捷键">
                  <p>点击谱面空白，或按 Tab 将焦点移到「播放区」。桌面双栏中，分割线右侧的小灯亮起表示播放区已聚焦。</p>
                  <ul className="list-disc space-y-1 pl-5">
                    <li><kbd>空格</kbd> 开始播放、暂停或继续播放；在播放准备界面中按空格可直接开始播放。预备拍期间取消倒计时。</li>
                    <li><kbd>回车</kbd> 从空闲状态进入录音流程，按页面提示完成确认。准备录音、录音中或录音暂停时，按回车不会结束录音。</li>
                    <li>在「录音设置」中选择乐器和调号，试听中音 1，或点击「吹奏校准」并稳定吹奏约一秒。校准后的八度用于音高曲线和评分。杂音过滤默认开启，若长音被削弱可关闭。点击播放栏的调号可重新设置。</li>
                  </ul>
                </Fold>
                <Fold title="换音色、移调和竹笛指法">
                  <p>网页默认使用钢琴。打开“音色”菜单（移动端在展开面板中）可以切换，选项与实验室的音色试听一致。切换后再点播放，即可听到所选音色。</p>
                  <p>在编辑器打开移调，选择目标调号或筒音指法，核对结果后应用。移调会改变实际播放音高，双声部一起调整。</p>
                  <p>移调会整理谱文格式，不保留注释原文；想留原稿时，可先把谱文复制到别处保存。</p>
                </Fold>
                <Fold title="乐器跟谱：定调与跟练">
                  <p>入口：<a href="/labs/instruments" className="text-link underline">乐器跟谱实验室</a>。选择口琴、洞箫、笛子或口哨后，可在「试听」「练习」「定调」「跟练」四种模式间切换。</p>
                  <p><strong className="font-medium text-ink">定调：</strong>定调模式不显示「选择调」，也不读取或修改页面预设调；口琴、洞箫、笛子开启麦克风后按引导吹奏 3 个参考音，系统按相对音程联合判断乐器的调和整体偏差，并显示单音稳定度与各参考音的一致程度。结果只合并反映乐器本身与本次吹奏的共同影响，不拆分两项；只在本页当前会话显示，不保存，不用于移调，也不改变试听、练习、跟练的调、指法或曲谱，离开定调模式即清空。某个音相对其它音明显不符时会指出重吹该步；音高靠近半音中点时会要求再吹一次第 1 个音确认。选择口哨时，定调改为音域覆盖测试：从容易吹出的音开始逐级向低、向高吹，记录本次能稳定覆盖的音高，完成后显示最低到最高范围、覆盖的半音数、未覆盖的中间音，不推断调也不保存。</p>
                  <p><strong className="font-medium text-ink">跟练：</strong>选择曲谱后开启麦克风，按谱面顺序吹奏，高亮跟着实际吹出的音前进；不播放伴奏，也不要求节奏、时值或速度与曲谱一致。吹奏时主舞台背景会用颜色与流动方向实时提示当前音高相对目标音偏高、偏低或已对准，「实时听到」旁也有对应文字，方便边吹边调整；系统开启「减少动态效果」时背景改为静态色晕。吹错音或错八度时高亮保持不动；漏吹时，只有连续听到后面位置的音才会跳转，单个相似音不会让进度乱跳。同音反复需要断开或重新起音，也可以用「重来」「上一音」「跳过此音」手动修正。休止符不占步骤，倚音与下声部不参与跟练，双声部只取上声部，反复段按播放顺序展开。口哨没有固定调和指法图，跟练直接按实际吹奏音高识别。切曲、换乐器、切模式或页面隐藏时立即停止采集；麦克风不支持、权限拒绝、设备占用或中途断开时会给出原因，重新开始可继续。</p>
                </Fold>
              </section>

              <section {...sectionProps('faq')} aria-labelledby="faq-title">
                <h2 id="faq-title" className="mb-3 ui-section-title">06 <span className="ml-2">遇到问题</span></h2>
                <div className="mb-6 rounded-xl border border-divider bg-score-paper px-4 py-4">
                  <ProductFaqList collapsible />
                </div>
                <h3 className="mb-1 text-lg font-semibold">使用排查</h3>
                <Fold title="点击播放，为什么没有声音？">
                  <p>先检查设备和浏览器音量，以及声部是否静音。如果编辑器提示错误，先按提示修正再播放。</p>
                  <p>曲谱列表和编辑器会提前加载所选音色。点击播放后，如果采样加载失败或 2 秒内仍未就绪，本次会使用合成音。再次从头播放时，播放器会优先使用你选择的音色。</p>
                </Fold>
                <Fold title="录音时谱面上的绿虚线和彩色竖线是什么？">
                  <p>绿色虚线是曲谱每个音符的标准音高（目标音高）。实测音高用绿色虚线与实测曲线之间的半透明色带表示：色带位于虚线上方表示唱/奏得偏高，位于下方表示偏低，色带越厚表示偏离标准音越多；色带外缘用同色细线勾出实测音高轮廓。色带颜色分三档：绿色为准确（±25 音分内），琥珀色为轻微偏差（25–50 音分），红色为明显偏差（超过 50 音分）。纵向以全谱最低音对齐歌词底部（只取第一行歌词），最高音对齐该行谱面顶部，中间按音高平分。</p>
                  <p>录制过程中不显示音高色带；录制结束会立即显示完整的目标音高虚线和半透明色带，并高亮对应的录音条。点击另一条有音高数据的录音，可以切换查看它的目标音高和实测色带；点击底部常规播放会退出录音选中。试听录音时目标音高虚线始终显示，半透明色带根据播放进度逐步显示。把鼠标移到音符所在的整行区域，会显示该处的偏差竖线、绿色准确区，并用音分和音程给出专业提示，例如“偏高 20 音分（音准尚可）”或“高了一个八度”。双声部曲谱暂不显示音高线，录音仍会正常保存；单声部录音如果完全没有检测到音高，结束后会提示「本次录音未保存」并丢弃该录音，避免留下一段无法评分、无法对照的音频。完成度低于 20% 的录音视为未完成，只弹出提示且不记录分数和录音；达到 20% 后可以保存。新录音的评分同时看音准、播放完整度和演奏覆盖率。有效采样不足，或覆盖不到已播放音符的一半时，只保留录音，不写入分数或成绩趋势。旧录音沿用原来的计分方式。</p>
                  <p>{RECORDING_SCORE_RULE}{RECORDING_COMPLETENESS_RULE}例如音准 100 分、录完 20%，总分就是 20 分。成绩出现时会播放一声简短的收尾音效，并撒出彩带。结算页「调整」内可按项隐藏总分、评级和成绩折线，页面显示与下载图片同步生效，默认全部显示；把鼠标移到成绩折线的任一节点上，会以小票样式显示该次的完成度、音准和总分（多次练习合并的节点显示平均值）。</p>
                  <p>录音文件和曲谱分开保存，不会把音频写进曲谱文件。示例、公共曲库和未保存草稿只要开始播放或录音，就会自动保存到「我的谱子」并绑定当前编辑；单纯打开看谱不会保存。从「社区分享」打开社区曲谱会立即在「我的谱子」保存一份带本地 ID 的只读副本，只播放不修改时，社区原曲谱更新后再次打开会自动同步标题和谱文，本地练习记录与录音仍保留；确认修改后会保存为你自己的版本，社区原曲谱以后有更新不会覆盖你的修改，仍保留来源信息，重新分享时会发布为一首注明来源的新社区曲谱。每次起播计一遍练习并更新最近练习时间，但不会改变曲谱的编辑时间。“我的谱子”会在每条曲谱下用半透明的柱状图显示每次录音的评分变化（横轴是练习次数，纵轴是评分，没有录音的练习留空），并显示“练习于”或“更新于”的时间；曲谱名称后最多有一个提醒标记，编辑和练习取较晚发生的一项，两者都没有时显示“上次打开”；整个列表中每种标记最多出现一次。右上角「我的练习」可以集中查看所有曲谱的练习记录：左侧按曲谱名切换，右侧显示该曲谱的练习次数（含播放跟练模式的遍数与累计练习时长）、最高分、平均分、最近评分和评分趋势图，以及同时包含「播放跟练模式」与「录音」的练习记录时间线，可试听、删除或一键回到对应曲谱继续练习；录音记录按本地可试听录音从早到晚编号「第 N 条录音」，播放跟练模式记录不占录音序号且不提供单条删除。每一遍起播都会留下记录，只播放不录音也会出现在「我的练习」里；删除录音不会影响练习次数，对应练习会保留为无音频记录，最高分、平均分和趋势图按现存录音计算。播放栏的删除确认浮层和「我的练习」的删除确认里都有一个默认不勾选的小选项「同时删除分数」：不勾选时只删除录音，并在「我的谱子」的评分趋势里保留这次练习的分数；勾选后会一并清除这次练习保存的历史评分，练习次数不变。</p>
                  <p>在「社区分享」分类底部还会显示「社区练习记录」：包含参与社区统计的账号练过的所有曲谱，按设备本地日期汇总每天的去重练习人数、练习遍数和时长，在「n 人」后展示当天最多 5 个参与者头像，悬停、聚焦或点按头像可查看该参与者的昵称与头像（昵称缺失时显示「社区乐友」），超过 5 人显示 `+N` 省略徽标，任何人都能查看；每天至少有 1 个账号练习就展示当天数字，灰色表示暂无公开数据。社区曲谱卡片右上角会显示练习过该曲谱的用户头像（最多 3 个，按最近练习时间倒序排列，其余以 `+N` 徽标省略）；悬停或点按头像栈会以小票样式显示练习者昵称、人数与最近一次练习时间（北京时间）。未设置头像的社区账号会自动获取并保存一个默认随机头像，获取失败时显示通用占位头像。登录社区账号后，个人练习日历与时长会独立同步到该账号，换设备登录可恢复每日遍数、连续天数和成长提示；单曲累计遍数、趋势、评分、录音、曲谱和本地目录仍保存在本机，同一浏览器中的本地曲库继续共用。本机尚未归属的练习不会自动合并：首次登录会展示日期范围、天数和遍数，由你选择「合并到我的账号」或「暂不合并」，跳过之后仍可在社区账号弹窗中再次合并；确认只针对预览过的那批记录。旧版每日练习没有唯一 ID，两台设备的旧记录落在同一天时可能少算。登录后默认参与社区统计，已退出统计的账号保留原设置。同一条练习会话跨设备只计一次。从社区曲谱页及从社区保存的未修改副本练习，计入对应的社区曲谱摘要；修改后的个人版本不计入原社区曲谱，重新分享为新社区曲谱后计入新曲谱。可在右上角「社区账号」的「个人练习记录」中查看状态并重试。『我的谱子』中的热力图与下载读取当前视图（游客为本机未归属记录，登录后为当前账号的个人记录），悬停热力图日期格时会在卡片右上角显示该日期的日期、练习遍数与练习时长（没有时长记录时显示「时长未记录」），同时保留「过去一年练习 N 遍 · 坚持 M 天」汇总；下载仍是仅含日期和每日遍数的 JSON，离线或同步失败时会提示内容可能未包含云端全部记录。退出或切换账号会立即切换个人面板与同步队列，其他账号看不到前一个账号的云端记录。删除本机曲谱或清除本机数据不会删除账号已同步的个人历史；放弃本机存储前若仍有未上传记录会提示可能丢失。</p>
                  <p>录音前如果设置了预备拍，倒计时期间节拍器会正常发声；正式播放和录制开始时自动静音。</p>
                  <p>录音按钮左侧会显示当前乐器调号（如「G 调」），点击可打开调号确认弹窗单独切换乐器调号，确认后不会立即开始录音；即使勾选了「本曲谱今天不再提示」，当天也随时可以从这里改调。</p>
                  <p>点击录音时会建议切换到「时值排版」：它的横向间距严格按时值比例，音高色带与节奏更容易对齐。也可以在底部「排版」按钮中随时切换。</p>
                </Fold>
                <Fold title="提示“小节拍数不对”，怎么改？">
                  <p>先看拍号。4/4 拍每小节需要 4 拍：<code>1 2 3 4 |</code> 或 <code>1 2 3 - |</code> 都可以。</p>
                  <p><code>1</code> 是 1 拍，<code>1/</code> 是半拍，<code>1.</code> 是 1 拍半。6/8 拍时，<code>1</code> 占两拍，<code>1/</code> 占一拍。</p>
                  <p>按错误提示找到对应小节，再补齐或删去多余的拍数。预览可能只显示已识别的部分，修正后再练习。</p>
                </Fold>
                <Fold title="想写低音，为什么变成了长音？">
                  <p>低八度用英文逗号 <code>1,</code>。句号 <code>1.</code> 是附点，会让声音延长一半。</p>
                </Fold>
                <Fold title="歌词没有对上音符？">
                  <p>歌词从第一个发声音符开始依次对应。没有词的音符用 <code>_</code> 占位，休止符和延长线不用占位。</p>
                  <p>同一段号换行不会重新起算；另起一段请用 C2、C3。一个音对应多个字时，把这些字放在括号中。</p>
                </Fold>
                <Fold title="怎么控制曲谱换行？">
                  <p>在谱文的小节之间按回车，预览会尽量按你的换行显示。屏幕放不下时会自动在小节之间换行；单个小节过宽时可以横向滚动。</p>
                </Fold>
                <Fold title="能拍照或上传图片识谱吗？">
                  <p>可以。编辑器顶栏点「识图」，支持选择图片、拖拽图片，或直接粘贴（⌘V / Ctrl+V）截图；识别在浏览器本机完成，图片不会上传。</p>
                  <p>识别完成后可以选择替换或追加到编辑器，再对照原图手动修正。</p>
                </Fold>
              </section>

            </div>
            <a href="/labs/beat-visualizer" className="mt-8 inline-block text-link underline">节拍可视化实验室 →</a>
            <footer className="mt-12 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-divider pt-5 text-xs leading-6 text-secondary">
              <span>使用帮助 {HELP_PAGE_VERSION} · 更新于 {HELP_PAGE_UPDATED_DATE}</span>
              <span aria-hidden="true">·</span>
              <Link to="/changelog" className="font-medium text-link hover:underline">查看更新日志 →</Link>
              <span aria-hidden="true">·</span>
              <a href="https://github.com/jachy-h/hh-jianpu" target="_blank" rel="noopener noreferrer" className="font-medium text-link hover:underline">源代码（AGPL-3.0-only） →</a>
            </footer>
          </div>
        </main>
      </div>
      <BackToTop scrollRef={mainRef} focusRef={headingRef} />
    </div>
  );
};

export default HelpPage;
