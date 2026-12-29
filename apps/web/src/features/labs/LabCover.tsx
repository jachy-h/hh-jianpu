import React from 'react';

export type LabCoverKind =
  | 'accompaniment'
  | 'components'
  | 'solfege'
  | 'singing'
  | 'enhancement'
  | 'video'
  | 'reading'
  | 'staff'
  | 'artwork'
  | 'result'
  | 'instruments'
  | 'transpose'
  | 'folk'
  | 'timbres'
  | 'recognition'
  | 'layout'
  | 'beat'
  | 'symbol'
  | 'classroom'
  | 'conflicts';

interface LabCoverProps {
  readonly kind: LabCoverKind;
}

const COVER_WIDTH = 400;
const COVER_HEIGHT = 250;

/** 实验室入口的装饰封面，统一使用品牌语义色，不承载信息。 */
export const LabCover: React.FC<LabCoverProps> = ({ kind }) => (
  <div className={`labs-cover labs-cover--${kind}`} data-cover={kind} aria-hidden="true">
    <svg viewBox={`0 0 ${COVER_WIDTH} ${COVER_HEIGHT}`} preserveAspectRatio="xMidYMid slice" focusable="false">
      {renderArtwork(kind)}
    </svg>
  </div>
);

function renderArtwork(kind: LabCoverKind): React.ReactNode {
  switch (kind) {
    case 'enhancement':
      return <g stroke="var(--hh-link)" strokeWidth="9" strokeLinecap="round">
        {[12, 26, 54, 28, 68, 112, 62, 36, 92, 156, 106, 58, 36, 78, 44, 20, 10].map((height, i) =>
          <path key={i} d={`M${56 + i * 18} ${125 - height / 2}v${height}`} />)}
      </g>;
    case 'video':
      return <g>
        <rect x="142" y="22" width="116" height="206" rx="10" fill="var(--hh-link)" />
        <rect x="148" y="28" width="104" height="68" rx="5" fill="var(--hh-surface)" />
        <g textAnchor="middle" fontSize="15" fill="var(--hh-text-primary)">
          <text x="200" y="56">1 2 3 | 5 6</text><text x="200" y="80">6 5 3 | 2 1</text>
        </g>
        <path d="M187 125v38l32-19z" fill="var(--hh-surface)" />
        <path d="M62 194H338" stroke="var(--hh-border)" strokeWidth="6" strokeLinecap="round" />
        <path d="M172 180v28" stroke="var(--hh-accent)" strokeWidth="5" />
      </g>;
    case 'accompaniment':
      return <g transform="translate(200 125) rotate(-12)">
        {Array.from({ length: 12 }, (_, i) => {
          const x = Math.sin(i * .55) * 66;
          const y = (i - 5.5) * 12;
          return <g key={i} transform={`translate(0 ${y})`}>
            <path d="M-240 0H240" stroke="var(--hh-border)" strokeWidth="1.5" />
            <path d={`M${x} 0h${26 + i * 3}`} stroke="var(--hh-link)" strokeWidth="4" strokeLinecap="round" />
            <circle cx={x} r="4" fill="var(--hh-text-primary)" />
          </g>;
        })}
      </g>;
    case 'solfege':
      return <SolfegeCover />;
    case 'singing':
      return <g textAnchor="middle">
        <rect x="40" y="48" width="320" height="154" rx="14" fill="var(--hh-surface)" stroke="var(--hh-border)" />
        <path d="M64 130h19l10-20 10 40 12-62 12 76 15-50 12 16h92l12-16 15 50 12-76 12 62 10-40 10 20h19"
          fill="none" stroke="var(--hh-link)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="160" y="93" width="80" height="70" rx="12" fill="var(--hh-accent-soft)" />
        <text x="200" y="138" fontSize="30" fontWeight="700" fill="var(--hh-text-primary)">do</text>
      </g>;
    case 'components':
      return <ComponentsCover />;
    case 'reading':
      return <g fill="var(--hh-text-primary)">
        {[0,1,2,3,4].map(i => <path key={i} d={'M76 '+(48+i*13)+'h248'} stroke="currentColor" />)}
        <ellipse cx="200" cy="87" rx="9" ry="6" transform="rotate(-20 200 87)" />
        <path d="M208 86V39" stroke="currentColor" strokeWidth="2" />
        {[0,1,2,3,4,5,6].map(i => <rect key={i} x={89+i*32} y="130" width="30" height="80" rx="4" fill={i===3 ? 'var(--hh-link)' : 'var(--hh-surface)'} stroke="var(--hh-border)" />)}
        {[1,2,4,5,6].map(i => <rect key={i} x={80+i*32} y="130" width="16" height="47" rx="2" />)}
      </g>;
    case 'staff':
      return <StaffCover />;
    case 'artwork':
      return <ArtworkCover />;
    case 'result':
      return <ResultCover />;
    case 'instruments':
      return <InstrumentsCover />;
    case 'transpose':
      return <TransposeCover />;
    case 'folk':
      return <g textAnchor="middle">
        <rect width="400" height="250" fill="var(--hh-accent-soft)" />
        <path d="M58 90v86 M342 90v86" stroke="var(--hh-link)" />
        {['推弓', '拉弓', '揉弦', '轻奏'].map((name, i) =>
          <g key={name} transform={'translate(' + (96 + i * 69) + ' 0)'}>
            <text y="101" fontSize="16" fill="var(--hh-link)">{name}</text>
            <text y="156" fontSize="44" fill="var(--hh-text-primary)">{[1, 2, 5, 3][i]}</text>
          </g>)}
      </g>;
    case 'timbres':
      return <TimbresCover />;
    case 'recognition':
      return <RecognitionCover />;
    case 'layout':
      return <LayoutCover />;
    case 'beat':
      return <BeatCover />;
    case 'symbol':
      return <SymbolCover />;
    case 'classroom':
      return <ClassroomCover />;
    case 'conflicts':
      return <ConflictsCover />;
  }
}

const SolfegeCover: React.FC = () => (
  <>
    <rect x="44" y="42" width="312" height="166" rx="10" fill="var(--hh-surface)" stroke="var(--hh-border)" />
    <g textAnchor="middle" fontFamily="sans-serif" fontWeight="600">
      <g fill="var(--hh-link)" fontSize="16">
        <text x="96" y="88">do</text><text x="162" y="88">re</text><text x="218" y="88">mi</text><text x="298" y="88">sol</text>
      </g>
      <g fill="var(--hh-text-primary)" fontSize="34">
        <text x="96" y="132">1</text><text x="162" y="132">2</text><text x="218" y="132">3</text><text x="298" y="132">5</text>
      </g>
    </g>
    <path d="M96 158 L129 180 L162 158 L218 180 L274 158 L298 169 L322 158"
      fill="none" stroke="var(--hh-warning-text)" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
    <g fill="var(--hh-warning-text)">
      <circle cx="96" cy="158" r="4" /><circle cx="162" cy="158" r="4" />
      <circle cx="218" cy="180" r="4" /><circle cx="298" cy="169" r="4" />
    </g>
  </>
);

const StaffCover: React.FC = () => (
  <>
    <g stroke="var(--hh-border)" strokeWidth="1.2">
      <line x1="26" y1="82" x2="374" y2="82" />
      <line x1="26" y1="99" x2="374" y2="99" />
      <line x1="26" y1="116" x2="374" y2="116" />
      <line x1="26" y1="133" x2="374" y2="133" />
      <line x1="26" y1="150" x2="374" y2="150" />
    </g>
    <path
      d="M70 151 C47 134 51 100 76 92 C99 85 118 104 108 124 C99 141 74 140 70 124 C66 110 82 100 95 109"
      fill="none"
      stroke="var(--hh-link)"
      strokeWidth="3.2"
      strokeLinecap="round"
    />
    <g>
      <line x1="157" y1="139" x2="157" y2="97" stroke="var(--hh-link)" strokeWidth="2.4" />
      <ellipse cx="150" cy="139" rx="8.5" ry="6" transform="rotate(-20 150 139)" fill="var(--hh-link)" />
      <line x1="213" y1="116" x2="213" y2="74" stroke="var(--hh-text-primary)" strokeWidth="2.4" />
      <ellipse cx="206" cy="116" rx="8.5" ry="6" transform="rotate(-20 206 116)" fill="var(--hh-text-primary)" />
      <line x1="269" y1="99" x2="269" y2="57" stroke="var(--hh-text-primary)" strokeWidth="2.4" />
      <ellipse cx="262" cy="99" rx="8.5" ry="6" transform="rotate(-20 262 99)" fill="var(--hh-text-primary)" />
      <line x1="325" y1="133" x2="325" y2="91" stroke="var(--hh-text-primary)" strokeWidth="2.4" />
      <ellipse cx="318" cy="133" rx="8.5" ry="6" transform="rotate(-20 318 133)" fill="var(--hh-text-primary)" />
      <path d="M213 74 L269 57 L269 72 L213 89 Z" fill="var(--hh-text-primary)" />
    </g>
  </>
);

const ArtworkCover: React.FC = () => (
  <>
    <circle cx="286" cy="88" r="76" fill="var(--hh-accent)" opacity="0.13" />
    <circle cx="286" cy="88" r="46" fill="var(--hh-accent)" />
    <g fill="var(--hh-on-dark)" opacity="0.6">
      <circle cx="96" cy="58" r="1.6" />
      <circle cx="142" cy="42" r="1.2" />
      <circle cx="182" cy="76" r="1.8" />
      <circle cx="332" cy="42" r="1.4" />
      <circle cx="358" cy="98" r="1.2" />
      <circle cx="68" cy="108" r="1.2" />
    </g>
    <g fill="none" stroke="var(--hh-dark-muted)" strokeWidth="1.3" strokeLinecap="round" opacity="0.65">
      <path d="M138 66 Q150 58 162 66" />
      <path d="M172 52 Q182 46 192 52" />
    </g>
    <path
      d="M0 250 L0 206 C62 168 126 184 194 204 C258 222 324 178 400 192 L400 250 Z"
      fill="var(--hh-dark-hover)"
    />
    <path
      d="M0 250 L0 222 C48 216 86 204 116 186 C132 200 154 206 178 202 C190 216 212 222 236 218 L236 250 Z"
      fill="var(--hh-dark-surface)"
    />
    <path
      d="M26 222 C66 218 94 206 116 188 C112 204 118 214 136 220 L26 226 Z"
      fill="var(--hh-dark-muted)"
      opacity="0.55"
    />
    <path d="M150 250 L150 206" stroke="var(--hh-dark-muted)" strokeWidth="2" opacity="0.45" />
    <path d="M150 218 Q132 204 120 208" fill="none" stroke="var(--hh-dark-muted)" strokeWidth="1.4" opacity="0.45" />
    <path d="M150 228 Q168 216 182 218" fill="none" stroke="var(--hh-dark-muted)" strokeWidth="1.4" opacity="0.45" />
  </>
);

const ResultCover: React.FC = () => (
  <>
    <g transform="rotate(-7 200 125)">
      <rect x="72" y="52" width="224" height="146" rx="10" fill="var(--hh-accent-warm)" opacity="0.55" />
    </g>
    <g transform="rotate(4 200 125)">
      <rect x="98" y="44" width="224" height="154" rx="10" fill="var(--hh-surface)" stroke="var(--hh-border)" />
      <line x1="118" y1="72" x2="202" y2="72" stroke="var(--hh-text-secondary)" strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
      <line x1="118" y1="84" x2="172" y2="84" stroke="var(--hh-border)" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M118 138 L144 128 L170 134 L196 112 L222 118 L248 98 L274 102"
        fill="none"
        stroke="var(--hh-link)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="274" cy="102" r="4" fill="var(--hh-link)" />
      <line x1="118" y1="170" x2="218" y2="170" stroke="var(--hh-border)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="274" cy="160" r="27" fill="var(--hh-link)" />
      <text
        x="274"
        y="167"
        textAnchor="middle"
        fill="var(--hh-primary-foreground)"
        fontFamily="Georgia, serif"
        fontSize="22"
      >
        92
      </text>
    </g>
  </>
);

const InstrumentsCover: React.FC = () => (
  <>
    <path
      d="M96 67 C136 48 186 48 226 64"
      fill="none"
      stroke="var(--hh-link)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeDasharray="4 8"
      opacity="0.6"
    />
    <path
      d="M116 52 C148 38 184 38 214 48"
      fill="none"
      stroke="var(--hh-link)"
      strokeWidth="1.4"
      strokeLinecap="round"
      opacity="0.35"
    />
    <rect x="58" y="88" width="284" height="78" rx="18" fill="var(--hh-text-primary)" />
    <rect x="72" y="101" width="256" height="52" rx="10" fill="var(--hh-accent-warm)" />
    <g>
      {Array.from({ length: 10 }, (_, index) => {
        const x = 84 + index * 24;
        const active = index === 4;
        return (
          <rect
            key={index}
            x={x}
            y={112}
            width="16"
            height="30"
            rx="6"
            fill={active ? 'var(--hh-link)' : 'var(--hh-dark-surface)'}
            stroke={active ? 'var(--hh-surface)' : 'none'}
            strokeWidth="1.5"
          />
        );
      })}
    </g>
    <circle cx="66" cy="127" r="2" fill="var(--hh-dark-muted)" opacity="0.7" />
    <circle cx="334" cy="127" r="2" fill="var(--hh-dark-muted)" opacity="0.7" />
  </>
);

const TransposeCover: React.FC = () => (
  <>
    <text x="78" y="84" fill="var(--hh-text-secondary)" fontFamily="sans-serif" fontSize="12" letterSpacing="2">
      1 = C
    </text>
    <text x="298" y="84" fill="var(--hh-link)" fontFamily="sans-serif" fontSize="12" letterSpacing="2">
      1 = G
    </text>
    <text x="72" y="164" fill="var(--hh-text-primary)" fontFamily="Georgia, 'Songti SC', serif" fontSize="78">
      C
    </text>
    <text x="300" y="164" fill="var(--hh-link)" fontFamily="Georgia, 'Songti SC', serif" fontSize="78">
      G
    </text>
    <path d="M164 134 H236" stroke="var(--hh-link)" strokeWidth="3" strokeLinecap="round" />
    <path
      d="M224 119 L241 134 L224 149"
      fill="none"
      stroke="var(--hh-link)"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <line x1="78" y1="192" x2="322" y2="192" stroke="var(--hh-border)" strokeWidth="1.5" />
    <g fill="var(--hh-link)" opacity="0.5">
      <circle cx="138" cy="192" r="3" />
      <circle cx="186" cy="192" r="3" />
      <circle cx="234" cy="192" r="3" />
      <circle cx="282" cy="192" r="3" />
    </g>
  </>
);

const TimbresCover: React.FC = () => (
  <>
    <g fill="none" stroke="var(--hh-dark-border)">
      <circle cx="200" cy="125" r="32" strokeWidth="1.5" opacity="0.55" />
      <circle cx="200" cy="125" r="58" strokeWidth="1.5" opacity="0.38" />
      <circle cx="200" cy="125" r="84" strokeWidth="1.4" opacity="0.24" />
      <circle cx="200" cy="125" r="108" strokeWidth="1.2" strokeDasharray="3 8" opacity="0.2" />
    </g>
    <circle cx="200" cy="125" r="23" fill="var(--hh-accent)" />
    <g fill="var(--hh-text-primary)">
      <rect x="190" y="116" width="4" height="18" rx="2" />
      <rect x="198" y="110" width="4" height="30" rx="2" />
      <rect x="206" y="119" width="4" height="15" rx="2" />
    </g>
    <circle cx="248" cy="91" r="4" fill="var(--hh-link)" />
    <circle cx="142" cy="159" r="3.5" fill="var(--hh-accent)" opacity="0.85" />
    <circle cx="284" cy="152" r="2.8" fill="var(--hh-dark-muted)" opacity="0.75" />
  </>
);

const RecognitionCover: React.FC = () => (
  <>
    <rect
      x="66"
      y="40"
      width="268"
      height="170"
      rx="12"
      fill="none"
      stroke="var(--hh-border)"
      strokeWidth="1.2"
      strokeDasharray="4 8"
    />
    <g fill="none" stroke="var(--hh-link)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M66 76 V40 H102" />
      <path d="M298 40 H334 V76" />
      <path d="M66 174 V210 H102" />
      <path d="M298 210 H334 V174" />
    </g>
    <g
      fill="var(--hh-text-primary)"
      fontFamily="Georgia, 'Songti SC', serif"
      fontSize="50"
      textAnchor="middle"
    >
      <text x="122" y="152">1</text>
      <text x="174" y="152">2</text>
      <text x="226" y="152">3</text>
      <text x="278" y="152">5</text>
    </g>
    <g stroke="var(--hh-text-primary)" strokeWidth="2.4" strokeLinecap="round">
      <line x1="156" y1="163" x2="192" y2="163" />
      <line x1="208" y1="163" x2="244" y2="163" />
    </g>
    <circle cx="122" cy="164" r="2.5" fill="var(--hh-link)" />
    <circle cx="278" cy="164" r="2.5" fill="var(--hh-link)" />
    <rect x="66" y="102" width="268" height="18" fill="var(--hh-link)" opacity="0.12" />
    <line x1="66" y1="111" x2="334" y2="111" stroke="var(--hh-link)" strokeWidth="2.5" />
  </>
);

const LayoutCover: React.FC = () => {
  const rows = [
    { y: 64, widths: [70, 70, 70] },
    { y: 106, widths: [106, 106] },
    { y: 148, widths: [70, 70, 70] },
    { y: 190, widths: [106, 106] },
  ] as const;

  return (
    <>
      <rect x="62" y="34" width="276" height="186" rx="8" fill="var(--hh-surface)" stroke="var(--hh-border)" />
      <g stroke="var(--hh-text-secondary)" strokeWidth="1" opacity="0.45">
        {Array.from({ length: 8 }, (_, index) => (
          <line key={index} x1={78 + index * 34} y1="34" x2={78 + index * 34} y2="43" />
        ))}
      </g>
      <line x1="86" y1="54" x2="86" y2="210" stroke="var(--hh-link)" strokeWidth="1.2" strokeDasharray="3 5" opacity="0.55" />
      {rows.map((row, rowIndex) => {
        let x = 88;
        return (
          <g key={rowIndex}>
            {row.widths.map((width, cellIndex) => {
              const highlighted = rowIndex === 1 && cellIndex === 1;
              const cellX = x;
              x += width;
              return (
                <g key={cellIndex}>
                  <rect
                    x={cellX}
                    y={row.y}
                    width={width}
                    height="30"
                    rx="3"
                    fill={highlighted ? 'var(--hh-primary-soft)' : 'none'}
                    stroke={highlighted ? 'var(--hh-link)' : 'var(--hh-border)'}
                    strokeWidth="1.2"
                  />
                  <g stroke="var(--hh-text-secondary)" strokeWidth="1.6" strokeLinecap="round" opacity="0.55">
                    <line x1={cellX + 14} y1={row.y + 15} x2={cellX + 26} y2={row.y + 15} />
                    <line x1={cellX + 36} y1={row.y + 15} x2={cellX + 44} y2={row.y + 15} />
                  </g>
                </g>
              );
            })}
          </g>
        );
      })}
      <line x1="194" y1="52" x2="194" y2="210" stroke="var(--hh-link)" strokeWidth="1.2" strokeDasharray="3 5" opacity="0.4" />
      <circle cx="86" cy="56" r="3" fill="var(--hh-accent)" />
    </>
  );
};

const BeatCover: React.FC = () => (
  <>
    <g fill="none" stroke="var(--hh-dark-border)">
      <circle cx="200" cy="125" r="92" strokeWidth="1.2" strokeDasharray="2 9" opacity="0.28" />
      <circle cx="200" cy="125" r="66" strokeWidth="1.4" opacity="0.35" />
      <circle cx="200" cy="125" r="38" strokeWidth="1.5" opacity="0.5" />
    </g>
    <circle cx="200" cy="125" r="24" fill="var(--hh-link)" opacity="0.22" />
    <line x1="200" y1="10" x2="200" y2="125" stroke="var(--hh-dark-muted)" strokeWidth="1.2" opacity="0.35" />
    <circle cx="200" cy="12" r="3" fill="var(--hh-dark-muted)" opacity="0.6" />
    <circle cx="247" cy="78" r="10" fill="var(--hh-link)" />
    <circle cx="178" cy="191" r="7" fill="var(--hh-accent)" />
    <circle cx="140" cy="102" r="6" fill="var(--hh-dark-muted)" opacity="0.85" />
    <circle cx="261" cy="147" r="8" fill="var(--hh-on-dark)" opacity="0.72" />
  </>
);

const ComponentsCover: React.FC = () => (
  <>
    <rect x="58" y="38" width="284" height="174" rx="12" fill="var(--hh-surface)" stroke="var(--hh-border)" />
    <g>
      <rect x="76" y="56" width="96" height="26" rx="8" fill="var(--hh-text-primary)" />
      <path d="M90 82 L98 90 L106 82 Z" fill="var(--hh-text-primary)" />
      <line x1="88" y1="65" x2="140" y2="65" stroke="var(--hh-surface)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      <line x1="88" y1="73" x2="122" y2="73" stroke="var(--hh-surface)" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
    </g>
    <g>
      <rect x="188" y="56" width="136" height="26" rx="6" fill="var(--hh-background)" stroke="var(--hh-control-border)" />
      <line x1="198" y1="69" x2="272" y2="69" stroke="var(--hh-text-secondary)" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
      <path d="m306 65 5 6 5-6" fill="none" stroke="var(--hh-text-secondary)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    <g>
      <rect x="76" y="100" width="40" height="20" rx="10" fill="var(--hh-link)" />
      <circle cx="106" cy="110" r="7" fill="var(--hh-surface)" />
      <line x1="128" y1="105" x2="192" y2="105" stroke="var(--hh-text-primary)" strokeWidth="2.4" strokeLinecap="round" opacity="0.75" />
      <line x1="128" y1="116" x2="168" y2="116" stroke="var(--hh-text-secondary)" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
    </g>
    <g>
      <rect x="76" y="136" width="64" height="20" rx="4" fill="var(--hh-surface)" stroke="var(--hh-border)" />
      <rect x="76" y="136" width="13" height="20" rx="3" fill="var(--hh-text-primary)" />
      <line x1="97" y1="146" x2="130" y2="146" stroke="var(--hh-text-primary)" strokeWidth="2" strokeLinecap="round" opacity="0.75" />
      <rect x="148" y="136" width="52" height="20" rx="4" fill="none" stroke="var(--hh-link)" strokeWidth="1.3" strokeDasharray="3 4" opacity="0.7" />
      <path d="M156 146 H164 M160 142 V150" stroke="var(--hh-link)" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="170" y1="146" x2="190" y2="146" stroke="var(--hh-link)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <rect x="208" y="136" width="70" height="20" rx="4" fill="var(--hh-surface)" stroke="var(--hh-border)" />
      <rect x="208" y="136" width="13" height="20" rx="3" fill="var(--hh-text-primary)" />
      <line x1="229" y1="146" x2="268" y2="146" stroke="var(--hh-text-primary)" strokeWidth="2" strokeLinecap="round" opacity="0.75" />
    </g>
    <g>
      <rect x="76" y="166" width="112" height="28" rx="6" fill="var(--hh-background)" stroke="var(--hh-border)" />
      <circle cx="92" cy="180" r="6" fill="none" stroke="var(--hh-link)" strokeWidth="2" opacity="0.7" />
      <line x1="106" y1="176" x2="166" y2="176" stroke="var(--hh-text-secondary)" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
      <line x1="106" y1="184" x2="142" y2="184" stroke="var(--hh-text-secondary)" strokeWidth="1.6" strokeLinecap="round" opacity="0.35" />
    </g>
    <g>
      <circle cx="292" cy="180" r="13" fill="none" stroke="var(--hh-border)" strokeWidth="2.4" />
      <path d="M292 167 A13 13 0 0 1 304 176" fill="none" stroke="var(--hh-link)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="292" cy="180" r="3" fill="var(--hh-link)" />
    </g>
    <circle cx="338" cy="46" r="4" fill="var(--hh-accent)" />
  </>
);

const SymbolCover: React.FC = () => (
  <>
    <line x1="82" y1="192" x2="318" y2="192" stroke="var(--hh-accent-warm)" strokeWidth="2" opacity="0.7" />
    <g>
      <line x1="164" y1="166" x2="164" y2="84" stroke="var(--hh-text-primary)" strokeWidth="6" />
      <line x1="256" y1="152" x2="256" y2="70" stroke="var(--hh-text-primary)" strokeWidth="6" />
      <path d="M164 84 L256 70 L256 94 L164 108 Z" fill="var(--hh-text-primary)" />
      <ellipse cx="146" cy="168" rx="22" ry="16" transform="rotate(-20 146 168)" fill="var(--hh-text-primary)" />
      <ellipse cx="238" cy="154" rx="22" ry="16" transform="rotate(-20 238 154)" fill="var(--hh-link)" />
    </g>
    <circle cx="318" cy="82" r="4" fill="var(--hh-accent-warm)" />
    <circle cx="92" cy="112" r="2.5" fill="var(--hh-text-secondary)" opacity="0.55" />
  </>
);

const ConflictsCover: React.FC = () => (
  <>
    <rect x="46" y="40" width="308" height="170" rx="12" fill="var(--hh-surface)" stroke="var(--hh-border)" />
    <line x1="200" y1="40" x2="200" y2="210" stroke="var(--hh-border)" strokeWidth="1.5" />
    <g fill="var(--hh-text-primary)" opacity="0.16">
      <rect x="64" y="60" width="104" height="13" rx="4" />
      <rect x="64" y="86" width="118" height="13" rx="4" />
      <rect x="64" y="138" width="98" height="13" rx="4" />
      <rect x="64" y="164" width="110" height="13" rx="4" />
      <rect x="218" y="60" width="104" height="13" rx="4" />
      <rect x="218" y="86" width="112" height="13" rx="4" />
      <rect x="218" y="138" width="102" height="13" rx="4" />
      <rect x="218" y="164" width="110" height="13" rx="4" />
    </g>
    <rect x="60" y="110" width="126" height="19" rx="5" fill="var(--hh-error-soft)" stroke="var(--hh-error-text)" strokeWidth="1" />
    <rect x="210" y="112" width="132" height="19" rx="5" fill="var(--hh-success-soft)" stroke="var(--hh-success-text)" strokeWidth="1" />
    <g stroke="var(--hh-error-text)" strokeWidth="3" strokeLinecap="round">
      <line x1="74" y1="119.5" x2="92" y2="119.5" />
      <line x1="104" y1="119.5" x2="120" y2="119.5" />
      <line x1="132" y1="119.5" x2="162" y2="119.5" />
    </g>
    <g stroke="var(--hh-success-text)" strokeWidth="3" strokeLinecap="round">
      <line x1="224" y1="121.5" x2="244" y2="121.5" />
      <line x1="252" y1="121.5" x2="282" y2="121.5" />
      <line x1="292" y1="121.5" x2="324" y2="121.5" />
    </g>
    <circle cx="200" cy="120" r="13" fill="var(--hh-link)" />
    <path d="M193 120h14 M200 113v14" stroke="var(--hh-surface)" strokeWidth="2" strokeLinecap="round" />
  </>
);

const ClassroomCover: React.FC = () => (
  <>
    <rect x="62" y="42" width="276" height="172" rx="14" fill="var(--hh-surface)" stroke="var(--hh-border)" strokeWidth="2" />
    <rect x="62" y="42" width="18" height="172" rx="8" fill="var(--hh-link)" />
    <g fill="var(--hh-text-primary)" fontFamily="sans-serif" fontWeight="700" fontSize="26">
      <text x="108" y="104">1</text><text x="152" y="104">2</text><text x="196" y="104">3</text><text x="240" y="104">5</text><text x="284" y="104">6</text>
    </g>
    <g fill="var(--hh-link)" fontSize="15" fontFamily="sans-serif">
      <text x="108" y="126">do</text><text x="152" y="126">re</text><text x="196" y="126">mi</text><text x="240" y="126">sol</text><text x="284" y="126">la</text>
    </g>
    <path d="M108 168h188M108 186h148" stroke="var(--hh-border)" strokeWidth="4" strokeLinecap="round" />
    <circle cx="312" cy="66" r="10" fill="var(--hh-accent)" />
  </>
);
