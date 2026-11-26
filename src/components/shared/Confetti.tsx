import { useState } from 'react';

const COLOURS = ['#f6c453', '#e23d4e', '#1f9d67', '#2f7de1', '#ffffff'];

// Falling confetti for the winner's reveal. Pure CSS animation.
export function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: 80 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 5,
      duration: 3.5 + Math.random() * 3.5,
      size: 7 + Math.random() * 9,
      colour: COLOURS[i % COLOURS.length],
    }))
  );

  return (
    <div className="confetti">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 0.55,
            background: p.colour,
            animationDelay: `-${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        />
      ))}
    </div>
  );
}
