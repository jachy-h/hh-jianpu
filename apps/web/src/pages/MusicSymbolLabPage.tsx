import React from 'react';
import { Link } from 'react-router-dom';
import {
  BeamedNotes,
  MusicSymbol,
  MUSIC_SYMBOL_GLYPHS,
  type BeamedNoteValue,
  type MusicSymbolType,
} from '../components/MusicSymbol';
import './music-symbol-lab.css';

const TYPES: readonly MusicSymbolType[] = [
  'whole',
  'half',
  'quarter',
  'eighth',
  'sixteenth',
  'thirtySecond',
];

const SIZES = [24, 48, 64, '3rem'] as const;

const COLORS = ['#1C1917', '#2563EB', 'tomato', '#15803D'] as const;

interface BeamedExample {
  readonly label: string;
  readonly notes: readonly BeamedNoteValue[];
  readonly spacing?: number;
}

const BEAMED_EXAMPLES: readonly BeamedExample[] = [
  { label: '两个八分音符', notes: ['eighth', 'eighth'] },
  { label: '四个八分音符', notes: ['eighth', 'eighth', 'eighth', 'eighth'] },
  { label: '两个十六分音符', notes: ['sixteenth', 'sixteenth'] },
  { label: '混合时值', notes: ['eighth', 'sixteenth', 'sixteenth', 'eighth'] },
  { label: '三十二分音符', notes: ['thirtySecond', 'thirtySecond', 'thirtySecond'] },
  { label: '较宽间距', notes: ['eighth', 'sixteenth', 'eighth'], spacing: 4.2 },
];

const MusicSymbolLabPage: React.FC = () => (
  <main className="music-symbol-lab">
    <header className="music-symbol-lab-header">
      <Link to="/labs">← 返回实验室</Link>
      <span>HH JIANPU / LAB 04</span>
    </header>

    <section className="music-symbol-lab-intro">
      <p>NOTATION / SMuFL GLYPHS</p>
      <h1>音符符号</h1>
      <div>基于 SMuFL 标准与 Bravura 字体的轻量符号组件。<br />支持单个音符与可配置连音符组，可以自由调整大小、间距与颜色。</div>
    </section>

    <section className="music-symbol-lab-section">
      <div className="music-symbol-lab-heading">
        <h2>六种基本音符</h2>
        <span>BRAVURA / STEM UP</span>
      </div>
      <div className="music-symbol-lab-grid">
        {TYPES.map(type => {
          const glyph = MUSIC_SYMBOL_GLYPHS[type];
          return (
            <article className="music-symbol-lab-card" key={type}>
              <div className="music-symbol-lab-stage">
                <MusicSymbol type={type} size={64} />
              </div>
              <div className="music-symbol-lab-meta">
                <strong>{glyph.label}</strong>
                <code>{type}</code>
              </div>
              <span className="music-symbol-lab-codepoint">
                U+{glyph.codepoint.toString(16).toUpperCase()}
              </span>
            </article>
          );
        })}
      </div>
      <p className="music-symbol-lab-caption">六种音符共用同一基线，符头在视觉上保持对齐。</p>
    </section>

    <section className="music-symbol-lab-section">
      <div className="music-symbol-lab-heading">
        <h2>连音符组</h2>
        <span>BEAMED NOTES / STEM UP</span>
      </div>
      <div className="music-symbol-lab-beamed">
        {BEAMED_EXAMPLES.map(example => (
          <article className="music-symbol-lab-beamed-card" key={example.label}>
            <div className="music-symbol-lab-stage">
              <BeamedNotes
                notes={example.notes}
                size={64}
                spacing={example.spacing}
              />
            </div>
            <div className="music-symbol-lab-meta">
              <strong>{example.label}</strong>
              <code>{example.notes.join(' + ')}</code>
            </div>
          </article>
        ))}
      </div>
      <p className="music-symbol-lab-caption">
        支持混合时值：十六分与三十二分音符会自动生成次级符杠；默认同音高、符干向上、水平符杠。
      </p>
    </section>

    <section className="music-symbol-lab-section">
      <div className="music-symbol-lab-heading">
        <h2>尺寸</h2>
        <span>SIZE PROP</span>
      </div>
      <div className="music-symbol-lab-row">
        {SIZES.map(size => (
          <div className="music-symbol-lab-size" key={size}>
            <div className="music-symbol-lab-stage">
              <MusicSymbol type="eighth" size={size} />
            </div>
            <code>{typeof size === 'number' ? `${size}px` : size}</code>
          </div>
        ))}
      </div>
    </section>

    <section className="music-symbol-lab-section">
      <div className="music-symbol-lab-heading">
        <h2>颜色</h2>
        <span>COLOR PROP</span>
      </div>
      <div className="music-symbol-lab-row music-symbol-lab-row--colors">
        {COLORS.map(color => (
          <div className="music-symbol-lab-color" key={color}>
            <MusicSymbol type="quarter" size={56} color={color} />
            <code>{color}</code>
          </div>
        ))}
        <div className="music-symbol-lab-color">
          <span className="music-symbol-lab-inherit">
            <MusicSymbol type="quarter" size={56} />
          </span>
          <code>currentColor</code>
        </div>
      </div>
    </section>

    <section className="music-symbol-lab-section">
      <div className="music-symbol-lab-heading">
        <h2>行内使用</h2>
        <span>INLINE</span>
      </div>
      <p className="music-symbol-lab-inline">
        基本时值：
        <MusicSymbol type="whole" size="1.25em" /> 全音符、
        <MusicSymbol type="half" size="1.25em" /> 二分音符、
        <MusicSymbol type="quarter" size="1.25em" /> 四分音符、
        <MusicSymbol type="eighth" size="1.25em" /> 八分音符、
        <MusicSymbol type="sixteenth" size="1.25em" /> 十六分音符、
        <MusicSymbol type="thirtySecond" size="1.25em" /> 三十二分音符。
      </p>
      <p className="music-symbol-lab-inline">
        连音符：
        <BeamedNotes notes={['eighth', 'eighth']} size="1.5em" /> 两个八分音符、
        <BeamedNotes notes={['sixteenth', 'sixteenth', 'sixteenth']} size="1.5em" /> 三个十六分音符、
        <BeamedNotes notes={['eighth', 'sixteenth', 'eighth']} size="1.5em" /> 混合时值。
      </p>
      <pre className="music-symbol-lab-code">{`<MusicSymbol type="quarter" />

<MusicSymbol
  type="eighth"
  size={48}
  color="#333333"
/>

<BeamedNotes notes={['eighth', 'eighth']} />

<BeamedNotes
  notes={['eighth', 'sixteenth', 'sixteenth', 'eighth']}
  size={48}
  spacing={3.2}
  color="#333333"
/>`}</pre>
    </section>

    <footer className="music-symbol-lab-footer">
      <span>BRAVURA · SIL OPEN FONT LICENSE 1.1</span>
      <span>SIX GLYPHS · STEM UP</span>
    </footer>
  </main>
);

export default MusicSymbolLabPage;
