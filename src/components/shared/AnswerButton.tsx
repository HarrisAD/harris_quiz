// One answer tile. Each option has its own colour and shape, the same on
// the phones and on the host screen.
export const TILE_SHAPES = ['▲', '◆', '●', '■'];
export const tileClass = (index: number) => `tile tile-${'abcd'[index] ?? 'a'}`;

interface AnswerButtonProps {
  index: number;
  text: string;
  onClick: () => void;
  disabled?: boolean;
  selected?: boolean;
  correct?: boolean;
  showResult?: boolean;
}

export function AnswerButton({
  index,
  text,
  onClick,
  disabled = false,
  selected = false,
  correct,
  showResult = false,
}: AnswerButtonProps) {
  let state = '';
  if (showResult) state = correct ? 'is-correct' : selected ? 'is-wrong animate-shake' : 'is-dim';
  else if (selected) state = 'is-selected';
  else if (disabled) state = 'is-dim';

  return (
    <button onClick={onClick} disabled={disabled} className={`${tileClass(index)} ${state} flex-1 min-h-[4.5rem]`}>
      <span className="tile-shape">{TILE_SHAPES[index]}</span>
      <span className="flex-1">{text}</span>
      {showResult && correct && <span className="text-3xl">✓</span>}
      {showResult && selected && !correct && <span className="text-3xl">✗</span>}
    </button>
  );
}
