import { Button } from '../ui/shadcn';
import React, { type PropsWithChildren } from 'react';
import Tooltip from '../ui/Tooltip';

const RecordingScoreTip: React.FC<PropsWithChildren> = ({ children }) => (
  <Tooltip content={children} tone="light" trigger="click" placement="top">
    <Button variant="unstyled" size={null} type="button">评分说明</Button>
  </Tooltip>
);

export default RecordingScoreTip;
