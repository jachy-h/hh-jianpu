import type { FC } from 'react';
import type { RecordingResultPoint } from '../recordingResultHistory';
import { RESULT_RECEIPT_COPY, resultPointReceiptRows } from '../recordingResultConfig';

interface ResultPointReceiptProps {
  readonly point: RecordingResultPoint;
}

/** 结算折线节点的小票式提示：完成度、音准、总分逐行对齐。 */
export const ResultPointReceipt: FC<ResultPointReceiptProps> = ({ point }) => {
  const rows = resultPointReceiptRows(point);
  return (
    <div className="moonlit-receipt">
      <div className="moonlit-receipt-head">
        <span>{point.average ? RESULT_RECEIPT_COPY.averageTitle : RESULT_RECEIPT_COPY.title}</span>
      </div>
      <div className="moonlit-receipt-rule" aria-hidden="true" />
      <dl className="moonlit-receipt-rows">
        {rows.map(row => (
          <div key={row.label} className="moonlit-receipt-row">
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <div className="moonlit-receipt-rule" aria-hidden="true" />
    </div>
  );
};
