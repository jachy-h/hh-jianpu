import { Button } from './shadcn';
import React from 'react';
import { REAUTHORIZE_LABEL } from '../../services/myScores';

interface DirectoryPermissionHintProps {
  message: string;
  onReauthorize: () => void;
}

/**
 * 把提示里的“重新授权”渲染成行内按钮，让说明和操作在同一句话里。
 * 文案不含动作词时按普通文字显示。
 */
const DirectoryPermissionHint: React.FC<DirectoryPermissionHintProps> = ({ message, onReauthorize }) => {
  const [before, after] = message.split(REAUTHORIZE_LABEL);
  if (after === undefined) return <>{message}</>;
  return (
    <>
      {before}
      <Button variant="unstyled" size={null}
        type="button"
        onClick={onReauthorize}
        className="font-medium underline hover:no-underline"
      >
        {REAUTHORIZE_LABEL}
      </Button>
      {after}
    </>
  );
};

export default DirectoryPermissionHint;
