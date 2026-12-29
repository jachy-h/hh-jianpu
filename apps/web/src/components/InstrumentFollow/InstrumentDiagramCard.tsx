import type { FC, ReactNode } from 'react';
import type { FollowPitch } from '../../utils/instrumentFollow';
import type { FollowInstrumentKind, FollowTuning } from '../../utils/followInstruments';
import { DiziDiagram } from './DiziDiagram';
import { HarmonicaDiagram } from './HarmonicaDiagram';
import { WhistleInfo } from './WhistleInfo';
import { XiaoDiagram } from './XiaoDiagram';

interface InstrumentDiagramCardProps {
  readonly titleId: string;
  readonly instrument: FollowInstrumentKind;
  readonly tuning: FollowTuning;
  readonly title: string;
  readonly offset?: number;
  readonly note: FollowPitch | null;
  readonly playing?: boolean;
  readonly busy?: boolean;
  readonly practicing?: boolean;
  readonly cardNote?: ReactNode;
  readonly whistleTargetPitch?: string | null;
  /** 跟练完成等场景下没有可展示目标音时，用说明替代指法图。 */
  readonly emptyText?: string;
  readonly harmonicaCaption?: string;
}

/** 乐器跟谱统一指法/说明卡片，试听、练习、定调、跟练共用一套卡片外壳与口哨替代说明。 */
export const InstrumentDiagramCard: FC<InstrumentDiagramCardProps> = ({
  offset, titleId, instrument, tuning, title, note,
  playing = false, busy = false, practicing = false,
  cardNote, whistleTargetPitch = null, emptyText, harmonicaCaption,
}) => (
  <section className="instrument-follow-card instrument-diagram-card" aria-labelledby={titleId}>
    <h2 id={titleId}>{title}</h2>
    {instrument === 'whistle' ? (
      <WhistleInfo targetPitch={whistleTargetPitch} />
    ) : emptyText && note === null ? (
      <p className="follow-diagram-empty">{emptyText}</p>
    ) : instrument === 'harmonica' ? (
      <HarmonicaDiagram offset={offset} note={note} playing={playing} caption={harmonicaCaption} />
    ) : instrument === 'xiao' ? (
      <XiaoDiagram offset={offset} note={note} playing={playing} busy={busy} practicing={practicing} tuning={tuning} />
    ) : (
      <DiziDiagram offset={offset} note={note} playing={playing} busy={busy} practicing={practicing} tuning={tuning} />
    )}
    {cardNote && <p className="calibration-card-note">{cardNote}</p>}
  </section>
);
