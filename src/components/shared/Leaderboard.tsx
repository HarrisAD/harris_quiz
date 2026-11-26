import type { LeaderboardRow } from '../../utils/scoring';

interface LeaderboardProps {
  rows: LeaderboardRow[]; // already sorted by the score shown
  title?: string;
  maxDisplay?: number;
  highlightId?: string;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export function Leaderboard({ rows, title = 'Leaderboard', maxDisplay = 12, highlightId }: LeaderboardProps) {
  const shown = rows.slice(0, maxDisplay);

  return (
    <div className="panel p-5">
      <h2 className="text-2xl font-semibold text-center mb-4 text-accent">{title}</h2>

      {shown.length === 0 ? (
        <p className="text-white/60 text-center">No teams yet</p>
      ) : (
        <div className="space-y-2">
          {shown.map((row, index) => (
            <div
              key={row.id}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl ${
                highlightId === row.id
                  ? 'bg-white/25 ring-2 ring-[var(--accent)]'
                  : index === 0
                  ? 'bg-white/15'
                  : 'bg-white/5'
              } ${index < 3 ? 'text-lg font-bold' : 'font-semibold'}`}
            >
              <span className="w-8 text-center shrink-0">{MEDALS[index] ?? index + 1}</span>
              <span className="text-2xl shrink-0">{row.emoji || '🙂'}</span>
              <span className="flex-1 truncate">
                {row.name}
                {row.joker ? ' 🃏' : ''}
              </span>
              <span className="font-display tabular-nums">{row.score.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}

      {rows.length > maxDisplay && (
        <p className="text-white/50 text-center text-sm mt-3">+{rows.length - maxDisplay} more teams</p>
      )}
    </div>
  );
}
