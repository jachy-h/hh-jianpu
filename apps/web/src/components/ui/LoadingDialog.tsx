import LoadingState from './LoadingState';
import React, { useId } from 'react';
import { Button } from './shadcn';
import Modal from './Modal';

interface LoadingDialogProps {
  readonly onClose: () => void;
}

const LoadingDialog: React.FC<LoadingDialogProps> = ({ onClose }) => {
  const titleId = useId();

  return (
    <Modal open onClose={onClose} labelledBy={titleId} className="max-w-[10rem]">
      <div className="flex flex-col items-center p-3">
        <div id={titleId}><LoadingState compact /></div>
        <Button type="button" variant="ghost" onClick={onClose}>关闭</Button>
      </div>
    </Modal>
  );
};

export default LoadingDialog;
