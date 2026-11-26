export function Watermark() {
  return (
    <div className="fixed bottom-0 left-0 right-0 h-7 flex items-center pointer-events-none z-50 overflow-hidden bg-black/55 border-t border-white/10">
      <div className="whitespace-nowrap font-display font-semibold text-sm animate-marquee text-accent">
        {Array(12).fill('Made by the AI master Alex Harris').join('  ★  ')}
      </div>
    </div>
  );
}
