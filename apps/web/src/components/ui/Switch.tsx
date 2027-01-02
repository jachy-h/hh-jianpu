import React from 'react';

export interface SwitchProps {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly 'aria-label': string;
  readonly id?: string;
  readonly className?: string;
}

/** 统一开关控件：按钮语义 role="switch"，支持键盘空格 / 回车切换。 */
const Switch: React.FC<SwitchProps> = ({
  checked, onCheckedChange, disabled = false, 'aria-label': ariaLabel, id, className = '',
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={() => onCheckedChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 ${
      checked ? 'border-link bg-link' : 'border-divider bg-selection'
    } ${className}`}
  >
    <span
      aria-hidden="true"
      className={`pointer-events-none inline-block size-3.5 rounded-full bg-paper shadow-sm transition-transform ${
        checked ? 'translate-x-[18px]' : 'translate-x-0.5'
      }`}
    />
  </button>
);

export default Switch;
