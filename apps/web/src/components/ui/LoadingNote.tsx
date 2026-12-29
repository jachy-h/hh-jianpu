/** 加载时只旋转圆环，保持中央音符静止。 */
export default function LoadingNote({ small = false }: { small?: boolean }) {
  return (
    <span className={`relative grid shrink-0 place-items-center ${small ? 'size-5 text-xs' : 'size-10 text-base text-link'}`} aria-hidden="true">
      <span className="absolute inset-0 rounded-full border-2 border-current opacity-15" />
      <span className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-current motion-reduce:animate-none" />
      <span className="leading-none">♪</span>
    </span>
  );
}
