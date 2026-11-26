import { useState, useEffect, useRef } from 'react';
import { serverNow } from '../../firebase/database';
import { playTick, playUrgentTick, playTimeUp } from '../../utils/sounds';

interface TimerProps {
  startTime: number; // server timestamp when the question opened
  duration: number; // seconds
  onTimeUp?: () => void;
  size?: 'small' | 'large' | 'xl';
  enableSound?: boolean;
}

export function Timer({ startTime, duration, onTimeUp, size = 'large', enableSound = true }: TimerProps) {
  const [timeLeft, setTimeLeft] = useState(duration);
  const onTimeUpRef = useRef(onTimeUp);

  useEffect(() => {
    onTimeUpRef.current = onTimeUp;
  }, [onTimeUp]);

  useEffect(() => {
    const remaining = () => Math.ceil(Math.max(0, duration - (serverNow() - startTime) / 1000));
    let lastTick = duration + 1;

    const tick = () => {
      const left = remaining();
      setTimeLeft(left);

      if (enableSound && left <= 5 && left > 0 && left < lastTick) {
        lastTick = left;
        if (left <= 3) playUrgentTick();
        else playTick();
      }

      if (left <= 0) {
        clearInterval(interval);
        if (enableSound) playTimeUp();
        onTimeUpRef.current?.();
      }
    };

    const interval = setInterval(tick, 100);
    tick();
    return () => clearInterval(interval);
  }, [startTime, duration, enableSound]);

  const percentage = duration > 0 ? (timeLeft / duration) * 100 : 0;
  const sizeClasses =
    size === 'xl' ? 'w-40 h-40 text-7xl' : size === 'large' ? 'w-32 h-32 text-5xl' : 'w-16 h-16 text-2xl';
  const colorClasses = timeLeft <= 3 ? 'text-red-400' : timeLeft <= 5 ? 'text-orange-300' : 'text-[var(--accent)]';

  return (
    <div className={`relative shrink-0 ${sizeClasses} ${colorClasses}`}>
      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="4" opacity="0.2" />
        <circle
          cx="50"
          cy="50"
          r="45"
          fill="none"
          stroke="currentColor"
          strokeWidth="4"
          strokeDasharray={`${percentage * 2.83} 283`}
          strokeLinecap="round"
          className="transition-all duration-100"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-display font-bold tabular-nums">
        {timeLeft}
      </div>
    </div>
  );
}
