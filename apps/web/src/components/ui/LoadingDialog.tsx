import React, { useId } from 'react';
import { Button } from './shadcn';
import Modal from './Modal';

interface LoadingDialogProps {
  readonly onClose: () => void;
}

const LoadingDialog: React.FC<LoadingDialogProps> = ({ onClose }) => {
  const titleId = useId();

  return (
    <Modal open onClose={onClose} labelledBy={titleId} className="max-w-sm">
      <div className="flex items-center justify-between gap-4 p-4">
        <p id={titleId} role="status" className="text-sm text-played">加载中…</p>
        <Button type="button" variant="ghost" onClick={onClose}>关闭</Button>
      </div>
    </Modal>
  );
};

export default LoadingDialog;
