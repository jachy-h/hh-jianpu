import { useEffect, useId, useRef, useState, type PropsWithChildren } from 'react';

const RecordingScoreTip: React.FC<PropsWithChildren> = ({ children }) => {
  const tooltipId = useId();
  const tipRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !tipRef.current?.contains(event.target)) setOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointer, true);
    document.addEventListener('keydown', handleEscape, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer, true);
      document.removeEventListener('keydown', handleEscape, true);
    };
  }, [open]);

  return (
    <div
      ref={tipRef}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setOpen(true); }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setOpen(false); }}
    >
      <button
        type="button"
        aria-describedby={open ? tooltipId : undefined}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setOpen(true); }}
        onBlur={() => setOpen(false)}
        onClick={event => {
          if (event.detail === 0 || !window.matchMedia('(hover: hover)').matches) setOpen(value => !value);
          else setOpen(true);
        }}
      >
        评分说明
      </button>
      {open && <div id={tooltipId} className="practice-result-tooltip" role="tooltip">{children}</div>}
    </div>
  );
};

export default RecordingScoreTip;
