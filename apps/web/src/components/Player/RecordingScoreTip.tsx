import React, { type PropsWithChildren } from 'react';
import Tooltip from '../ui/Tooltip';

const RecordingScoreTip: React.FC<PropsWithChildren> = ({ children }) => (
  <Tooltip content={children} tone="light" trigger="click" placement="top">
    <button type="button">评分说明</button>
  </Tooltip>
);

export default RecordingScoreTip;
