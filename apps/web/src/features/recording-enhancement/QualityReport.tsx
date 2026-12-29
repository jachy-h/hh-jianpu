import { compare, criteria, type Quality } from './quality';

const colors = ['var(--original)', 'var(--processed)'];
const names = ['原声', '增强'];
const bands = ['0–250', '250–500', '500–1k', '1–2k', '2–4k', '4–8k', '8k+'];
const delta = (n: number, digits = 1) => (Number(n.toFixed(digits)) > 0 ? '+' : '') + n.toFixed(digits);

function point(i: number, radius: number) {
  const angle = i * Math.PI / 3;
  return [160 + radius * Math.sin(angle), 113 - radius * Math.cos(angle)];
}

export function QualityReport({ before, after }: { before: Quality; after: Quality }) {
  const pair = [before, after];
  const valid = before.total !== null && after.total !== null;
  const tips = [];
  const effects = compare(before, after);
  const complete = pair.every(q => q.scores.every(v => v !== null));
  if (effects.noise !== null && effects.noise > 2) tips.push(`静段电平降低 ${effects.noise.toFixed(1)} dB，试听尾音是否也被削弱。`);
  if (after.bands[5] + after.bands[6] < (before.bands[5] + before.bands[6]) * 0.8)
    tips.push('4 kHz 以上能量占比下降超过两成，留意气声和泛音是否自然。');
  if (after.values[3] < before.values[3] - 3) tips.push('动态范围缩小超过 3 dB，留意强弱层次。');
  if (after.values[4] > 0.01) tips.push('增强版仍有近满幅样本，建议检查强音处是否破音。');
  return (
    <section className="quality">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">音质分析 · 实验评分</h2>
        {before.total !== null && after.total !== null && (
          <strong className="text-lg">原声 {before.total.toFixed(1)} → 增强 {after.total.toFixed(1)} / 100</strong>
        )}
      </div>
      <p className="text-sm text-secondary">两版独立评分。每 50 毫秒计算一次电平，高于第 95 百分位减 25 dB 且高于 −70 dBFS 的片段视为有效段。评分未经听感校准。</p>
      {!complete && <p>— 表示没有足够静段或稳态片段。缺失项不计分，其余权重按比例分配。两版缺失项不同时请谨慎比较总分。</p>}
      {valid && <section className="rounded-xl border p-4">
        <h3 className="font-semibold">增强效果 · 不计入总分</h3>
        <dl className="my-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <div><dt>估计底噪降低</dt><dd>{effects.noise === null ? '—' : delta(effects.noise) + ' dB'}</dd></div>
          <div><dt>谐波保留率</dt><dd>{effects.harmonic === null ? '—' : effects.harmonic.toFixed(1) + '%'}</dd></div>
          <div><dt>瞬态保留率</dt><dd>{effects.transient === null ? '—' : effects.transient.toFixed(1) + '%'}</dd></div>
          <div><dt>频谱变化</dt><dd>{effects.shift.toFixed(1)}%</dd></div>
        </dl>
        <details className="text-sm"><summary className="cursor-pointer">这些变化怎么算？</summary>
          <p>底噪降低取原声与增强版低电平段中位值之差，正值表示更安静。谐波保留率估计最强峰二至八倍频附近的谱峰能量保留比例，复音或低音可能不准。</p>
          <p>瞬态保留率比较同一位置的明显起音（50 毫秒内上升至少 6 dB）的增幅，逐次以原增幅封顶。频谱变化为七个频带能量占比差绝对值之和的一半。找不到对应特征时显示 —。</p>
        </details>
      </section>}
      {!valid && <p role="status">有效声音不足约 0.5 秒，仅显示测量值，暂不评分。</p>}
      <div className="flex justify-center gap-6 text-sm">
        {names.map((name, i) => <span key={name}><b style={{ color: colors[i] }}>● </b>{name}</span>)}
      </div>
      <div className="grid items-center gap-5 md:grid-cols-2">
        {valid && !complete && <figure>
          <figcaption>各项得分 · 未计分项留空</figcaption>
          {criteria.map(([label], i) => <div key={label} className="my-2 grid grid-cols-[6rem_1fr] items-center gap-2 text-xs">
            <span>{label}</span>
            <div>{pair.map((q, j) => <div key={j} className="my-0.5 h-1.5 rounded" style={{ background: colors[j], width: (q.scores[i] ?? 0) + '%' }} />)}</div>
          </div>)}
        </figure>}
        {valid && complete && <figure>
          <figcaption>各项得分 · 越靠外分数越高</figcaption>
          <svg viewBox="0 0 320 226" className="mx-auto w-full max-w-sm" role="img" aria-label="六项得分雷达图，详细分数见下表">
            {[20, 40, 60, 80].map(r => <polygon key={r} points={criteria.map((_, i) => point(i, r).join(',')).join(' ')}
              fill="none" stroke="currentColor" opacity=".16" />)}
            {pair.map((item, j) => <polygon key={j} points={item.scores.map((v, i) => point(i, (v ?? 0) * 0.8).join(',')).join(' ')}
              stroke={colors[j]} strokeWidth="2" fill={colors[j]} fillOpacity=".1" strokeDasharray={j ? undefined : '5 3'} />)}
            {criteria.map(([name], i) => {
              const [x, y] = point(i, 100);
              return <text key={name} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fill="currentColor" fontSize="11">{name}</text>;
            })}
          </svg>
        </figure>}
        <figure>
          <figcaption>频谱 · 各频带能量占比</figcaption>
          {bands.map((band, i) => <div key={band} className="my-2 grid grid-cols-[5rem_1fr_6rem] items-center gap-2 text-xs">
            <span>{band} Hz</span>
            <div>{pair.map((q, j) => <div key={j} className="my-0.5 h-1.5 rounded" style={{ background: colors[j], width: q.bands[i] + '%' }} />)}</div>
            <span className="text-right">{before.bands[i].toFixed(1)} → {after.bands[i].toFixed(1)}%</span>
          </div>)}
        </figure>
      </div>
      <h3 className="font-semibold">测量明细</h3>
      <p className="text-xs text-secondary">每项上行为实测值，下行为单项得分。末列为该项加权后对总分的影响，正值表示增强版得分更高。展开指标查看评分规则。</p>
      <table className="w-full text-right text-sm">
        <thead><tr><th className="text-left">指标 / 权重</th><th>原声</th><th>增强</th><th>总分影响</th></tr></thead>
        <tbody>{criteria.map(([name, unit, weight, rule], i) => {
          const digits = i === 4 ? 3 : 1;
          return <tr key={name}>
            <th className="w-2/5 text-left font-normal">
              <details><summary className="cursor-pointer font-medium">{name} · {weight}%</summary>
                <p className="py-2 text-xs leading-relaxed">{rule} 单项得分限制在 0–100。</p>
              </details>
              <small>{unit}</small>
            </th>
            {pair.map((q, j) => <td key={j}>{q.values[i]?.toFixed(digits) ?? '—'}
              {valid && <small>{q.scores[i] === null ? '未计分' : q.scores[i]?.toFixed(1) + ' 分'}</small>}</td>)}
            <td>{valid ? delta(after.contributions[i] - before.contributions[i], 2) + ' 分' : '—'}</td>
          </tr>;
        })}</tbody>
      </table>
      <p className="text-xs text-secondary">综合分为单项得分的加权平均。电平下限为 −120 dBFS。频谱按声道汇总，最多抽取 600 个 1024 点窗口，忽略直流分量。</p>
      <aside className="rounded-lg border p-4 text-sm leading-relaxed">
        <strong>试听建议</strong>
        <p>{valid && tips.length ? tips.join(' ') : '对比起音、长音和尾音，留意背景沙声、金属感和细节损失。'}</p>
      </aside>
    </section>
  );
}
