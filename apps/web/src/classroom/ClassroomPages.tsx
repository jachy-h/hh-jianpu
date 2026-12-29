import React from 'react';
import { SYMBOL_GROUPS } from '../components/Help/symbol-reference-data';
import { HarmonicaDiagram } from '../components/InstrumentFollow/HarmonicaDiagram';
import { getXiaoFingering } from '../utils/xiaoFingering';
import {
  ClassroomDemo, ClassroomLayout, ClassroomPageHeader, CopyCodeButton,
} from './ClassroomLayout';
import { ClassroomGameBoardMount, ClassroomQuizMount } from './ClassroomGameStatic';

export const ClassroomHomePage: React.FC = () => (
  <ClassroomLayout currentSlug="">
    <ClassroomPageHeader
      eyebrow="零基础也能读懂"
      title="简谱教室"
      description="从数字、音高和时值开始，学会看简谱、唱简谱，再用编辑器写下来、听一听。"
    />

    <section className="classroom-section" aria-labelledby="learn-title">
      <h2 id="learn-title">先学怎么看谱</h2>
      <div className="classroom-grid">
        <a className="classroom-card classroom-card-link" href="/classroom/basics/">
          <span className="classroom-card-kicker">基础</span>
          <h3>零基础学简谱</h3>
          <p>认识 1–7、唱名、高低音点、小节线、休止和歌词，配可直接试听的短示例。</p>
          <span className="classroom-card-arrow">进入 →</span>
        </a>
        <a className="classroom-card classroom-card-link" href="/classroom/symbols/">
          <span className="classroom-card-kicker">速查</span>
          <h3>简谱符号大全</h3>
          <p>按音符与音高、节奏与连线、小节与反复、演奏与装饰分类，查写法、意思与输入方式。</p>
          <span className="classroom-card-arrow">进入 →</span>
        </a>
        <a className="classroom-card classroom-card-link" href="/classroom/rhythm/">
          <span className="classroom-card-kicker">节奏</span>
          <h3>音符时值与节拍</h3>
          <p>看懂延长线、减时线、附点、休止与拍号，用示例感受每一拍的长短。</p>
          <span className="classroom-card-arrow">进入 →</span>
        </a>
        <a className="classroom-card classroom-card-link" href="/classroom/staff/">
          <span className="classroom-card-kicker">对照</span>
          <h3>五线谱与简谱对照</h3>
          <p>音名、唱名、八度与调号怎么对应，适合在两种记谱法之间切换时查阅。</p>
          <span className="classroom-card-arrow">进入 →</span>
        </a>
      </div>
    </section>

    <section className="classroom-section" aria-labelledby="instrument-title">
      <h2 id="instrument-title">乐器教室</h2>
      <div className="classroom-grid classroom-grid--two">
        <a className="classroom-card classroom-card-link" href="/classroom/harmonica/">
          <span className="classroom-card-kicker">口琴</span>
          <h3>口琴教室</h3>
          <p>12 孔半音阶口琴的吹吸、推键、孔位图与音准练习，配跟谱工具。</p>
          <span className="classroom-card-arrow">进入 →</span>
        </a>
        <a className="classroom-card classroom-card-link" href="/classroom/xiao/">
          <span className="classroom-card-kicker">洞箫</span>
          <h3>洞箫教室</h3>
          <p>八孔 G 调洞箫的指法、背孔、长音与音准练习，配跟谱工具。</p>
          <span className="classroom-card-arrow">进入 →</span>
        </a>
      </div>
    </section>

    <ClassroomGameBoardMount />

    <section className="classroom-section" aria-labelledby="next-title">
      <h2 id="next-title">接下来做什么</h2>
      <ol className="classroom-steps">
        <li><strong className="classroom-step-title">选一首曲子</strong><a href="/">在首页选一首示例或新建曲谱</a>，或打开<strong>我的谱子 → 示例曲谱</strong>选择熟悉的儿歌。</li>
        <li><strong className="classroom-step-title">查看谱面</strong>把简谱文本贴进<a href="/score">在线简谱编辑器</a>，实时查看谱面。</li>
        <li><strong className="classroom-step-title">跟谱练习</strong>点击播放，慢放、选段循环，跟着高亮和指法练习。</li>
      </ol>
    </section>
  </ClassroomLayout>
);

export const ClassroomBasicsPage: React.FC = () => (
  <ClassroomLayout currentSlug="basics">
    <ClassroomPageHeader
      eyebrow="第一课"
      title="零基础学简谱"
      description="不用一次记住所有符号。先看懂数字、音高和时值，就能把一段旋律读出来、唱出来。"
    />

    <section className="classroom-section" aria-labelledby="basics-digits">
      <h2 id="basics-digits">1. 认识数字 1–7 和唱名</h2>
      <p>简谱用数字表示音级，依次读作：</p>
      <div className="classroom-scale" aria-label="简谱音级与唱名">
        {[['1', 'do'], ['2', 're'], ['3', 'mi'], ['4', 'fa'], ['5', 'sol'], ['6', 'la'], ['7', 'si']].map(([digit, solfege]) => (
          <div key={digit}><strong>{digit}</strong><span>{solfege}</span></div>
        ))}
      </div>
      <p><code>0</code> 是休止符，表示这一拍不发声；<code>-</code> 是延长线，每条让前一个音多唱一拍。</p>
      <ClassroomDemo demoId="scale" caption="1 2 3 4 5 6 7 1' 每个音一拍" />
    </section>

    <section className="classroom-section" aria-labelledby="basics-octave">
      <h2 id="basics-octave">2. 高音点和低音点</h2>
      <p>数字后面的 <code>'</code> 表示高八度，<code>1'</code> 比中音 <code>1</code> 高一个八度；数字后面的 <code>,</code> 表示低八度，<code>5,</code> 比中音 <code>5</code> 低一个八度。两个点表示再高或再低一个八度。</p>
      <div className="classroom-callout">
        <p><strong>易错：</strong>低八度写 <code>1,</code>，不是 <code>1.</code>。<code>1.</code> 是附点，延长一半时值。</p>
      </div>
      <ClassroomDemo demoId="octave" caption="中音、低音与高音的排列" />
    </section>

    <section className="classroom-section" aria-labelledby="basics-rhythm">
      <h2 id="basics-rhythm">3. 时值：唱长还是唱短</h2>
      <p>默认一个数字是一拍（4/4 拍）。数字后面的 <code>-</code> 每加一个延长一拍；<code>/</code> 表示减时线，让音变短：</p>
      <ul className="classroom-list">
        <li><code>1</code>：四分音符，1 拍。</li>
        <li><code>1/</code>：八分音符，半拍；<code>1//</code> 是十六分音符，四分之一拍。</li>
        <li><code>1 -</code>：两拍；<code>1 - -</code>：三拍。</li>
        <li><code>1.</code>：附点四分音符，1 拍半。</li>
      </ul>
      <ClassroomDemo demoId="rhythm" caption="每个小节都占 4 拍" />
    </section>

    <section className="classroom-section" aria-labelledby="basics-measure">
      <h2 id="basics-measure">4. 小节、小节线和拍号</h2>
      <p>小节线 <code>|</code> 把旋律分成小节。4/4 拍表示以四分音符为一拍，每小节四拍；3/4 拍每小节三拍。要核对拍数，先看每小节是否刚好凑满。</p>
      <p>中途换拍号写 <code>@3/4@</code>；双竖线 <code>||</code> 表示结束。</p>
      <ClassroomDemo demoId="meter" caption="前两小节 4/4，中间 3/4，再回到 4/4" />
    </section>

    <section className="classroom-section" aria-labelledby="basics-lyrics">
      <h2 id="basics-lyrics">5. 歌词怎么写</h2>
      <p>旋律行以 <code>Q</code> 开头（单声部可以省略），歌词行以 <code>C</code> 开头，一个字对应一个音符。没有歌词的音符写 <code>_</code> 占位；休止符和延长线不需要配词。</p>
      <ClassroomDemo demoId="lyric" caption="C 行与上方 Q 行逐音对齐" />
      <p>更完整的写法可以查看<a href="/help">使用帮助</a>，或直接到<a href="/score">编辑器</a>里试写。</p>
    </section>

    <ClassroomQuizMount quizId="basics" />

    <section className="classroom-section" aria-labelledby="basics-next">
      <h2 id="basics-next">下一步</h2>
      <ul className="classroom-next-links">
        <li><a href="/classroom/symbols/"><strong>简谱符号大全</strong><span>遇到不认识的符号随时查。</span></a></li>
        <li><a href="/classroom/rhythm/"><strong>音符时值与节拍</strong><span>把节奏看得更清楚。</span></a></li>
        <li><a href="/classroom/staff/"><strong>五线谱与简谱对照</strong><span>认识两种谱的区别。</span></a></li>
        <li><a href="/labs/solfege"><strong>唱名与节奏实验室</strong><span>跟着唱名和节奏线唱一遍。</span></a></li>
      </ul>
    </section>
  </ClassroomLayout>
);

const formatInput = (input: string): string => {
  if (input === ' ') return '空格';
  if (input === '\t') return 'Tab';
  if (input === '\n') return '回车';
  return input;
};

export const ClassroomSymbolsPage: React.FC = () => (
  <ClassroomLayout currentSlug="symbols">
    <ClassroomPageHeader
      eyebrow="速查表"
      title="简谱符号大全"
      description="按类别查简谱符号的写法、意思和输入方式。写谱时遇到不认识的符号，先看它属于音符、节奏还是反复/演奏记号。"
    />

    <div className="classroom-callout">
      <p><strong>输入提示：</strong>符号请用英文输入法；音符之间留空格；组合写法按顺序输入。键盘位置可在<a href="/help">使用帮助</a>的符号速查里查看。</p>
    </div>

    <div className="classroom-symbol-groups">
      {SYMBOL_GROUPS.map(group => (
        <section className="classroom-section" key={group.title} aria-labelledby={`symbol-${group.title}`}>
          <h2 id={`symbol-${group.title}`}>{group.title}</h2>
          <div className="classroom-symbol-table-wrap">
            <table className="classroom-symbol-table">
              <thead>
                <tr><th scope="col">符号</th><th scope="col">名称</th><th scope="col">意思</th><th scope="col">示例</th><th scope="col">输入</th></tr>
              </thead>
              <tbody>
                {group.symbols.map(symbol => (
                  <tr key={`${group.title}-${symbol.symbol}`}>
                    <th scope="row"><code>{symbol.symbol}</code></th>
                    <td>{symbol.name}</td>
                    <td>
                      {symbol.description}
                      {symbol.tip && <p className="classroom-symbol-tip">{symbol.tip}</p>}
                    </td>
                    <td><div className="classroom-copy-row">
                      <code className="classroom-code-block">{symbol.example}</code>
                      <CopyCodeButton value={symbol.example} />
                    </div></td>
                    <td><code>{formatInput(symbol.input)}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>

    <section className="classroom-section" aria-labelledby="symbols-notes">
      <h2 id="symbols-notes">几个容易混淆的写法</h2>
      <ul className="classroom-list">
        <li><code>1,</code> 是低八度，<code>1.</code> 是附点；两者意思完全不同。</li>
        <li><code>(5 3)</code> 是圆滑线，括号内全部同音如 <code>(1 1)</code> 或单个括号音延续前音如 <code>1 (1)</code> 会自动成为同音连线；<code>[5 6 7 1']</code> 是前奏/尾奏记号，不占歌词位。</li>
        <li><code>/</code> 写在数字后面表示减时线；<code>1/ 2/</code> 留空格时各有一条减时线，<code>1/2/</code> 连写时共用减时线。</li>
        <li><code>#4</code> 是升半音，<code>b7</code> 是降半音；升降号写在数字前面。</li>
      </ul>
      <p>想边改边看谱面，可以打开<a href="/score">在线简谱编辑器</a>。</p>
    </section>

    <ClassroomQuizMount quizId="symbols" />
  </ClassroomLayout>
);

export const ClassroomRhythmPage: React.FC = () => (
  <ClassroomLayout currentSlug="rhythm">
    <ClassroomPageHeader
      eyebrow="节奏"
      title="音符时值与节拍"
      description="以 4/4 拍为例，把常见的时值、附点、休止和小节凑拍方式放进几段短旋律里看清楚。"
    />

    <section className="classroom-section" aria-labelledby="rhythm-table-title">
      <h2 id="rhythm-table-title">一个数字几拍？</h2>
      <div className="classroom-table-wrap">
        <table className="classroom-table">
          <thead><tr><th>写法</th><th>名称</th><th>4/4 拍中的时长</th><th>怎么理解</th></tr></thead>
          <tbody>
            <tr><td><code>1</code></td><td>四分音符</td><td>1 拍</td><td>一拍一个音</td></tr>
            <tr><td><code>1/</code></td><td>八分音符</td><td>半拍</td><td>一拍里平均放两个</td></tr>
            <tr><td><code>1//</code></td><td>十六分音符</td><td>四分之一拍</td><td>一拍里平均放四个</td></tr>
            <tr><td><code>1 -</code></td><td>延音</td><td>2 拍</td><td>每条 <code>-</code> 延长一拍</td></tr>
            <tr><td><code>1.</code></td><td>附点四分音符</td><td>1 拍半</td><td>原时值加一半</td></tr>
            <tr><td><code>0</code></td><td>休止符</td><td>1 拍</td><td>这一拍不发声</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section className="classroom-section" aria-labelledby="rhythm-demo-title">
      <h2 id="rhythm-demo-title">听一听节奏</h2>
      <ClassroomDemo demoId="rhythm" caption="1 2 3 4 | 5/6/ 7 1' 2 | 1. 2/ 3/ 4/ 5 | 0 0 1 -" />
      <ClassroomDemo demoId="dotted" caption="附点节奏：前一个音稍长，后一个音补上短音" />
    </section>

    <section className="classroom-section" aria-labelledby="rhythm-meter-title">
      <h2 id="rhythm-meter-title">拍号与小节</h2>
      <p>拍号写在曲谱开头的设置区域，例如 <code>拍号：4/4</code>。4/4 每小节四拍；3/4 每小节三拍；6/8 每小节六个八分音符，速度仍按每分钟四分音符数计算。</p>
      <p>写完后发现某小节提示拍数不对，通常是漏了音符、延长线或休止符。先数每小节是否凑满，再听一听停在哪里。</p>
      <ClassroomDemo demoId="repeat" caption="反复记号也会影响播放顺序" />
    </section>

    <ClassroomQuizMount quizId="rhythm" />

    <section className="classroom-section" aria-labelledby="rhythm-next-title">
      <h2 id="rhythm-next-title">继续练习</h2>
      <ul className="classroom-next-links">
        <li><a href="/labs/solfege"><strong>唱名与节奏</strong><span>跟着节奏线看每一拍的长短。</span></a></li>
        <li><a href="/classroom/symbols/"><strong>简谱符号大全</strong><span>查看减时线、连音线和反复写法。</span></a></li>
        <li><a href="/score"><strong>打开编辑器</strong><span>自己写一段 4 拍节奏试试。</span></a></li>
      </ul>
    </section>
  </ClassroomLayout>
);

export const ClassroomStaffPage: React.FC = () => (
  <ClassroomLayout currentSlug="staff">
    <ClassroomPageHeader
      eyebrow="对照"
      title="五线谱与简谱对照"
      description="两种记谱法记录的是同一段旋律。先看音名、唱名和八度如何对应，再学会在两种谱之间读懂同一首曲子。"
    />

    <section className="classroom-section" aria-labelledby="staff-pitch-title">
      <h2 id="staff-pitch-title">音名与简谱数字</h2>
      <p>简谱的数字是首调唱名，数字前写 <code>1=C</code>（或设置“调号：C”）时，1 对应音名 C。C 大调中对应关系是：</p>
      <div className="classroom-table-wrap">
        <table className="classroom-table">
          <thead><tr><th>简谱</th><th>唱名</th><th>音名（1=C）</th><th>五线谱位置</th></tr></thead>
          <tbody>
            <tr><td><code>1</code></td><td>do</td><td>C</td><td>高音谱表下加一线</td></tr>
            <tr><td><code>2</code></td><td>re</td><td>D</td><td>下加一间</td></tr>
            <tr><td><code>3</code></td><td>mi</td><td>E</td><td>第一线</td></tr>
            <tr><td><code>4</code></td><td>fa</td><td>F</td><td>第一间</td></tr>
            <tr><td><code>5</code></td><td>sol</td><td>G</td><td>第二线</td></tr>
            <tr><td><code>6</code></td><td>la</td><td>A</td><td>第二间</td></tr>
            <tr><td><code>7</code></td><td>si</td><td>B</td><td>第三线</td></tr>
            <tr><td><code>1'</code></td><td>高音 do</td><td>C（高八度）</td><td>第三间</td></tr>
          </tbody>
        </table>
      </div>
      <p className="classroom-note">上表以 C 大调和固定高音谱表为例；不同调号时，简谱数字对应的音名会随调移动，但唱名仍是 1=do、2=re。</p>
    </section>

    <section className="classroom-section" aria-labelledby="staff-reading-title">
      <h2 id="staff-reading-title">五线谱视谱练习</h2>
      <div className="reading-inline" data-reading-practice>
        <p>请启用 JavaScript 进行视谱练习。</p>
      </div>
    </section>

    <section className="classroom-section" aria-labelledby="staff-octave-title">
      <h2 id="staff-octave-title">八度与音区</h2>
      <p>简谱用高/低音点表示八度：<code>1</code> 与 <code>1'</code> 相差一个八度，<code>1,</code> 比中音 1 低一个八度。五线谱则用音符在谱表上的位置表示高低。</p>
      <ClassroomDemo demoId="staff" caption="同一段旋律可以用简谱或五线谱表示" />
    </section>

    <section className="classroom-section" aria-labelledby="staff-tool-title">
      <h2 id="staff-tool-title">在工具里查看对照</h2>
      <ul className="classroom-list">
        <li>打开<a href="/score">曲谱编辑器</a>，在播放与排版设置中切换到“五线谱”或“五线谱+简谱”，可查看同一份简谱的五线谱显示。</li>
        <li>在<a href="/labs/staff">五线谱实验室</a>中可以直接试听和对照音级。</li>
      </ul>
      <div className="classroom-callout">
        <p><strong>说明：</strong>本页是基础对照教学；目前项目未提供完整五线谱或 MusicXML/MIDI 与简谱的互转工具。</p>
      </div>
    </section>

    <ClassroomQuizMount quizId="staff" />
  </ClassroomLayout>
);

const XIAO_BASIC_NOTES = [
  [62, '低音 5（筒音 · D4）'],
  [64, '低音 6'],
  [65, '低音 7'],
  [67, '中音 1（G4）'],
  [69, '中音 2'],
  [72, '中音 3（C5 · 叉指）'],
  [74, '中音 4（超吹）'],
  [79, '中音 6（超吹）'],
] as const;

export const ClassroomHarmonicaPage: React.FC = () => (
  <ClassroomLayout currentSlug="harmonica">
    <ClassroomPageHeader
      eyebrow="乐器教室"
      title="口琴教室"
      description="围绕 12 孔半音阶口琴：认识吹吸与推键，跟着孔位图找音，再用跟谱和音准练习把音吹准。"
    />

    <section className="classroom-section" aria-labelledby="harmonica-intro-title">
      <h2 id="harmonica-intro-title">认识 12 孔半音阶口琴</h2>
      <p>当前教室使用 <strong>12 孔半音阶口琴（C 调）</strong>。每个孔有吹、吸两种发声，按下推键会让音升高半音；孔位图里上面一行是吹，下面一行是吸。</p>
      <ul className="classroom-list">
        <li><strong>吹 / 吸：</strong>吹气或吸气发声，不是把简谱数字当孔号。</li>
        <li><strong>推键：</strong>按下后音高升半音，例如 C 升到 C♯。</li>
        <li><strong>孔位：</strong>从低音到高音排列第 1 到第 12 孔，先找第 5 孔作为入门基准。</li>
      </ul>
      <div className="classroom-diagram-card">
        <HarmonicaDiagram chromatic note={null} playing={false} />
      </div>
    </section>

    <section className="classroom-section" aria-labelledby="harmonica-first-title">
      <h2 id="harmonica-first-title">第一课：认识第 5 孔</h2>
      <p>听下面的示例，跟谱时留意第 5 孔的吹吸变化；播放时会同步高亮当前孔位。示例只在 12 孔半音阶口琴的 C 调音位下工作。</p>
      <ClassroomDemo demoId="harmonica" caption="1' 2' #2' 0 | 3' 4' #4' 0" />
      <ol className="classroom-steps">
        <li><strong className="classroom-step-title">找到第 5 孔</strong>先不吹，跟着<strong>试听</strong>和孔位图找到第 5 孔。</li>
        <li><strong className="classroom-step-title">跟谱吹吸</strong>打开下方跟谱工具的<strong>练习</strong>模式，按提示吹吸并观察音准提示。</li>
        <li><strong className="classroom-step-title">练准再提速</strong>20 音分以内会判定为“音准”；先求吹准，再逐渐加快速度。</li>
      </ol>
    </section>

    <section className="classroom-section" aria-labelledby="harmonica-practice-title">
      <h2 id="harmonica-practice-title">练习曲与工具</h2>
      <p>下方工具可以在“试听”和“练习”之间切换，支持选择内置练习、我的曲谱或曲库曲目（例如示例曲谱里的公版儿歌）。练习模式会请求麦克风权限，只在本机分析音高。</p>
      <div className="classroom-instrument-tool-wrap">
        <div id="instrument-classroom-root" data-instrument="harmonica">
          <p><a href="/labs/instruments">在实验室打开口琴跟谱工具</a></p>
        </div>
      </div>
    </section>

    <ClassroomQuizMount quizId="harmonica" />

    <section className="classroom-section" aria-labelledby="harmonica-faq-title">
      <h2 id="harmonica-faq-title">常见问题</h2>
      <div className="classroom-faq">
        <details><summary>怎么吹准孔？</summary><p>在练习模式里看当前音符的孔位与吹吸提示，吹奏后等待音准读数稳定；偏高时放松气流，偏低时保持孔位并适当集中气流，反复对照孔位图和音准尺。</p></details>
        <details><summary>吹和吸怎么分？</summary><p>孔位图上面一行是吹、下面一行是吸；简谱数字本身只表示音阶，具体孔位和吹吸要查指法图。</p></details>
        <details><summary>推键什么时候按？</summary><p>音高前面有 <code>#</code> 或孔位图显示“按推键”时按住推键；不需要升半音时松开。</p></details>
        <details><summary>支持 10 孔或 24 孔口琴吗？</summary><p>当前只支持 12 孔半音阶口琴（C 调）。10 孔、24 孔或其他口琴的指法尚未收录。</p></details>
      </div>
    </section>
  </ClassroomLayout>
);

export const ClassroomXiaoPage: React.FC = () => (
  <ClassroomLayout currentSlug="xiao">
    <ClassroomPageHeader
      eyebrow="乐器教室"
      title="洞箫教室"
      description="围绕八孔 G 调洞箫：认识筒音、正面音孔与背孔，跟着指法图练习长音、音准和简单旋律。"
    />

    <section className="classroom-section" aria-labelledby="xiao-intro-title">
      <h2 id="xiao-intro-title">认识八孔 G 调洞箫</h2>
      <p>当前教室使用 <strong>八孔 G 调洞箫（筒音作 5）</strong>：正面七孔加背面第 8 孔（背孔）。<code>1=G</code> 时，全按筒音是低音 5（D4）。</p>
      <ul className="classroom-list">
        <li><strong>正面孔：</strong>图上的 1–7 号孔，从上往下看；<code>打开</code>表示松开手指，<code>按住</code>表示按严。</li>
        <li><strong>背面第 8 孔：</strong>由拇指控制，图里单独标出。</li>
        <li><strong>超吹音区：</strong>部分高音用同一指法改变气流进入高一个八度，指法图会标注“超吹音区”。</li>
      </ul>
      <div className="classroom-table-wrap">
        <table className="classroom-table classroom-xiao-table">
          <caption>八孔 G 调洞箫基础音与打开孔位</caption>
          <thead><tr><th>简谱音区</th><th>打开孔位（其余按住）</th><th>音区</th></tr></thead>
          <tbody>
            {XIAO_BASIC_NOTES.map(([midi, label]) => {
              const fingering = getXiaoFingering(midi);
              const open = fingering?.openHoles.length ? fingering.openHoles.join('、') : '全按';
              return (
                <tr key={midi}>
                  <td>{label}</td>
                  <td>{open}</td>
                  <td>{fingering?.overblow ? '超吹' : '基础音区'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="classroom-note">高音参考指法可能随箫型不同而变化；本教室只覆盖已收入项目的八孔 G 调洞箫，大 G 调低音笛（七孔）暂未收录。</p>
    </section>

    <section className="classroom-section" aria-labelledby="xiao-first-title">
      <h2 id="xiao-first-title">第一课：长音与指法</h2>
      <p>先听一遍下面的基础练习，再在跟谱工具里切换到练习模式。跟谱播放时，当前音符会自动对应到指法图。</p>
      <ClassroomDemo demoId="xiao" caption="筒音、基础音区与超吹" />
      <ol className="classroom-steps">
        <li><strong className="classroom-step-title">吹稳长音</strong>从全按筒音开始，吹一个平稳长音，看音准提示是否落在 20 音分内。</li>
        <li><strong className="classroom-step-title">逐孔练习</strong>按指法表逐个打开孔，注意背孔和半孔的开合。</li>
        <li><strong className="classroom-step-title">对照音准</strong>打开下方练习模式，按目标音吹奏，错音时看孔位与气息提示调整。</li>
      </ol>
    </section>

    <section className="classroom-section" aria-labelledby="xiao-practice-title">
      <h2 id="xiao-practice-title">练习曲与工具</h2>
      <p>下方工具支持试听、练习、选择内置示例或我的曲谱；练习模式会请求麦克风权限，只在本机分析音高。</p>
      <div className="classroom-instrument-tool-wrap">
        <div id="instrument-classroom-root" data-instrument="xiao">
          <p><a href="/labs/instruments">在实验室打开洞箫跟谱工具</a></p>
        </div>
      </div>
    </section>

    <ClassroomQuizMount quizId="xiao" />

    <section className="classroom-section" aria-labelledby="xiao-faq-title">
      <h2 id="xiao-faq-title">常见问题</h2>
      <div className="classroom-faq">
        <details><summary>八孔洞箫和六孔笛子有什么区别？</summary><p>洞箫通常用八孔（七孔正面、一孔背面），笛子多为六孔；两者的指法、吹口和音色不同，教室里的指法图不能混用。</p></details>
        <details><summary>筒音作 5 是什么意思？</summary><p>八个音孔全部按住时的筒音，在简谱 <code>1=G</code> 中对应低音 5（D4）。</p></details>
        <details><summary>背孔怎么按？</summary><p>背面的第 8 孔由拇指按住或打开，指法图用数字 8 标出；先把背孔和正面孔的位置对应清楚，再看图练习。</p></details>
        <details><summary>为什么有些高音要超吹？</summary><p>高音区继续使用较低音区的指法，通过气息和风口控制进入高八度；每个音的具体指法以指法图和练习提示为准。</p></details>
        <details><summary>支持大 G 调低音笛或其他调吗？</summary><p>当前只支持八孔 G 调洞箫；其他调性和大 G 调七孔低音笛暂未收录。</p></details>
      </div>
    </section>
  </ClassroomLayout>
);
