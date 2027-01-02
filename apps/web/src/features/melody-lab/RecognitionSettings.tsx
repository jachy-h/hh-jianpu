import { useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import { Button } from '../../components/ui/shadcn';
import { RecognitionSettingsFields, type RecognitionOptions } from './RecognitionSettingsFields';

export type { RecognitionOptions } from './RecognitionSettingsFields';

interface Props {
  initial: RecognitionOptions;
  midi: boolean;
  onClose: () => void;
  onStart: (options: RecognitionOptions) => void;
}

export const RecognitionSettings: React.FC<Props> = ({ initial, midi, onClose, onStart }) => {
  const [options, setOptions] = useState(initial);
  const valid = !options.bpm || (Number.isInteger(Number(options.bpm)) && Number(options.bpm) >= 20 && Number(options.bpm) <= 480);
  return (
    <Modal open onClose={onClose} labelledBy="recognition-title" className="max-w-lg">
      <div className="flex max-h-[calc(100dvh-4rem)] min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-barline bg-paper px-6 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-selection text-link" aria-hidden="true">
              <SlidersHorizontal size={19} />
            </span>
            <div className="min-w-0">
              <h2 id="recognition-title" className="text-lg font-semibold text-ink">识别设置</h2>
              <p className="mt-0.5 text-xs text-secondary">
                {midi ? '直接读取 MIDI 音轨，无需选择音频模型' : '选择识别模型、音源类型和节奏信息'}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" type="button" aria-label="关闭" onClick={onClose}>
            <X size={18} />
          </Button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:px-6 sm:py-5">
          <RecognitionSettingsFields value={options} onChange={setOptions} midi={midi} />
        </div>
        <footer className="flex shrink-0 justify-end gap-2 border-t border-divider bg-paper px-6 py-4">
          <Button variant="outline" type="button" onClick={onClose}>取消</Button>
          <Button type="button" disabled={!midi && !valid} onClick={() => onStart(options)}>开始识别</Button>
        </footer>
      </div>
    </Modal>
  );
};
