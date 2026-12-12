import React, { useId } from 'react';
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
        <button type="button" onClick={onClose} className="rounded-md px-3 py-2 text-sm hover:bg-stone-100">关闭</button>
      </div>
    </Modal>
  );
};

export default LoadingDialog;
