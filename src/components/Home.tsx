import { useNavigate } from 'react-router-dom';
import { appName, isChristmas } from '../utils/theme';

export function Home() {
  const navigate = useNavigate();
  const christmas = isChristmas();

  return (
    <div className="min-h-screen bg-main flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center">
        <div className="text-7xl mb-3 animate-bob">{christmas ? '🎄' : '🎉'}</div>
        <h1 className="text-5xl font-bold mb-2 drop-shadow-lg">{appName()}</h1>
        <p className="text-white/75 text-lg mb-10">One big screen, everyone on their phones</p>

        <div className="space-y-4">
          <button onClick={() => navigate('/play')} className="btn btn-accent w-full text-2xl py-5">
            <span>{christmas ? '🎁' : '🎮'}</span> Join a Game
          </button>
          <button onClick={() => navigate('/admin')} className="btn btn-ghost w-full text-lg">
            <span>🎤</span> Host a Quiz
          </button>
        </div>
      </div>
    </div>
  );
}
