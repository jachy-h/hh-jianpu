import type { FC } from 'react';
import { Receipt, ReceiptRows } from '../../ui/Receipt';
import type { RecordingResultPoint } from '../recordingResultHistory';
import { RESULT_RECEIPT_COPY, resultPointReceiptRows } from '../recordingResultConfig';

interface ResultPointReceiptProps {
  readonly point: RecordingResultPoint;
}

/** 结算折线节点的小票式提示：完成度、音准、总分逐行对齐。 */
export const ResultPointReceipt: FC<ResultPointReceiptProps> = ({ point }) => {
  const rows = resultPointReceiptRows(point);
  return (
    <Receipt title={point.average ? RESULT_RECEIPT_COPY.averageTitle : RESULT_RECEIPT_COPY.title}>
      <ReceiptRows rows={rows} />
    </Receipt>
  );
};
