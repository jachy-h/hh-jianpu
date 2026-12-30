import { useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import Modal from '../../components/ui/Modal';
import { AccordionPanel } from '../../components/ui/Accordion';
import { Button, Input } from '../../components/ui/shadcn';
import { Select } from '../../components/ui/Select';
import { METERS, MODES } from './settings';
import type { BeatGrid, Mode } from './transcription';

export interface RecognitionOptions {
  mode: Mode;
  fast: boolean;
  separator?: File;
  isolate: boolean;
  bpm: string;
  meter: NonNullable<BeatGrid['meter']>;
}
interface Props {
  initial: RecognitionOptions;
  midi: boolean;
  onClose: () => void;
  onStart: (options: RecognitionOptions) => void;
}
export const RecognitionSettings: React.FC<Props> = ({ initial, midi, onClose, onStart }) => {
  const [options, setOptions] = useState(initial);
  const { mode, fast, isolate, separator, bpm, meter } = options;
  const update = (changes: Partial<RecognitionOptions>) => setOptions((prev) => ({ ...prev, ...changes }));
  const valid = !bpm || (Number.isInteger(Number(bpm)) && Number(bpm) >= 20 && Number(bpm) <= 480);
  return (
    <Modal open onClose={onClose} labelledBy="recognition-title" className="max-w-md">
      <header className="melody-heading">
        <h2 id="recognition-title">
          <SlidersHorizontal />
          识别设置
        </h2>
        <Button variant="ghost" size="icon" aria-label="关闭" onClick={onClose}>
          <X size={18} />
        </Button>
      </header>
      <div className="melody-settings">
        {midi ? (
          <p>直接读取 MIDI，无需音频模型。识别后可在简谱上方选择旋律轨、拍号和速度。</p>
        ) : (
          <>
            <div className="melody-field">
              音源类型
              <Select
                ariaLabel="识别模式"
                value={mode}
                options={MODES}
                onChange={(v) => update({ mode: v })}
              />
            </div>
            {mode !== 'mix' ? (
              <div className="melody-field">
                识别模型
                <Select
                  ariaLabel="识别模型"
                  value={fast ? 'fast' : 'basic'}
                  options={[
                    { value: 'fast', label: '快速单音 · 无伴奏' },
                    { value: 'basic', label: 'Basic Pitch' },
                  ]}
                  onChange={(v) => update({ fast: v === 'fast' })}
                />
              </div>
            ) : (
              <>
                <p>完整歌曲最长 6 分钟，可能混入伴奏。</p>
                <label className="melody-check">
                  <input
                    type="checkbox"
                    checked={isolate}
                    onChange={(e) => update({ isolate: e.target.checked })}
                  />{' '}
                  提取双声道中置人声
                </label>
                <AccordionPanel title="本地人声分离 · 可选" className="melody-fold">
                  <p>需自备单声道 22050 Hz ONNX 模型，输入输出均为 float32 [1,1,44100]。</p>
                  <input
                    type="file"
                    aria-label="人声分离 ONNX"
                    accept=".onnx"
                    onChange={(e) => {
                      update({ separator: e.target.files?.[0] });
                      e.target.value = '';
                    }}
                  />
                  {separator && (
                    <Button variant="outline" onClick={() => update({ separator: undefined })}>
                      取消人声分离
                    </Button>
                  )}
                </AccordionPanel>
              </>
            )}
            <div className="melody-lab-fields">
              <label>
                速度（BPM）
                <Input
                  type="number"
                  min={20}
                  max={480}
                  placeholder="自动估计"
                  value={bpm}
                  onChange={(e) => update({ bpm: e.target.value })}
                />
              </label>
              <div>
                拍号
                <Select
                  ariaLabel="拍号"
                  value={meter}
                  options={METERS.map((value) => ({ value, label: value }))}
                  onChange={(v) => update({ meter: v })}
                />
              </div>
            </div>
            {!valid && <p role="alert">请输入 20 至 480 的整数速度。</p>}
          </>
        )}
      </div>
      <footer className="melody-dialog-footer">
        <Button variant="outline" onClick={onClose}>
          取消
        </Button>
        <Button disabled={!midi && !valid} onClick={() => onStart(options)}>
          开始识别
        </Button>
      </footer>
    </Modal>
  );
};
