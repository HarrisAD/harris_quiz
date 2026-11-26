import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getSession, joinSession, generatePlayerId, getPlayer, getPlayers } from '../../firebase/database';
import { TEAM_EMOJIS } from '../../utils/theme';

const clearSaved = () => {
  localStorage.removeItem('lastSessionCode');
  localStorage.removeItem('lastPlayerId');
  localStorage.removeItem('lastTeamName');
};

export function JoinGame() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // The host's QR code opens /play?code=XXXXXX with the code filled in
  const [sessionCode, setSessionCode] = useState((params.get('code') || '').toUpperCase());
  const [teamName, setTeamName] = useState('');
  const [emoji, setEmoji] = useState(() => TEAM_EMOJIS[Math.floor(Math.random() * TEAM_EMOJIS.length)]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [reconnectInfo, setReconnectInfo] = useState<{ code: string; name: string; odUserId: string } | null>(null);
  // A team with this name is already in the game: is it the same people on a new phone?
  const [takeover, setTakeover] = useState<{ code: string; name: string; odUserId: string } | null>(null);
  const urlCode = (params.get('code') || '').toUpperCase();

  // Offer to rejoin if this phone was already in a game that is still running
  useEffect(() => {
    const code = localStorage.getItem('lastSessionCode');
    const odUserId = localStorage.getItem('lastPlayerId');
    const name = localStorage.getItem('lastTeamName');
    if (!code || !odUserId || !name) return;
    // Scanning a new game's QR code must not offer an old game back
    if (urlCode && urlCode !== code) return;

    (async () => {
      try {
        const session = await getSession(code);
        const fresh = session && session.status !== 'finished' && Date.now() - session.createdAt < 24 * 60 * 60 * 1000;
        const player = fresh ? await getPlayer(code, odUserId) : null;
        if (player) setReconnectInfo({ code, name, odUserId });
        else clearSaved();
      } catch {
        // offline or rules problem: just show the normal form
      }
    })();
  }, [urlCode]);

  // Become this player on this phone and go to the game
  const enter = (info: { code: string; name: string; odUserId: string }) => {
    sessionStorage.setItem(`player_${info.code}`, info.odUserId);
    sessionStorage.setItem(`teamName_${info.code}`, info.name);
    localStorage.setItem('lastSessionCode', info.code);
    localStorage.setItem('lastPlayerId', info.odUserId);
    localStorage.setItem('lastTeamName', info.name);
    navigate(`/play/${info.code}`);
  };

  const handleReconnect = () => {
    if (reconnectInfo) enter(reconnectInfo);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const code = sessionCode.toUpperCase().trim();
    const name = teamName.trim();
    if (!code || !name) {
      setError('Please enter both a game code and team name');
      return;
    }

    setLoading(true);
    try {
      const session = await getSession(code);
      if (!session) {
        setError('Game not found. Check your code and try again.');
        setLoading(false);
        return;
      }
      if (session.status === 'finished') {
        setError('This game has already ended.');
        setLoading(false);
        return;
      }

      // Same name already in the game? Offer to carry on as that team rather
      // than create a second one that never plays and clutters the results.
      const existing = Object.values(await getPlayers(code)).find(
        (p) => p.teamName.trim().toLowerCase() === name.toLowerCase()
      );
      if (existing) {
        setTakeover({ code, name: existing.teamName, odUserId: existing.odUserId });
        setLoading(false);
        return;
      }

      const odUserId = generatePlayerId();
      await joinSession(code, odUserId, name, emoji);
      enter({ code, name, odUserId });
    } catch {
      setError('Failed to join game. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-play flex items-center justify-center p-4">
      <div className="card p-7 max-w-md w-full">
        <h1 className="text-4xl font-bold text-center mb-1">Join the quiz</h1>
        <p className="text-gray-500 text-center mb-6">Enter the code from the big screen</p>

        {takeover && (
          <div className="mb-6 bg-amber-50 border-2 border-amber-300 rounded-xl p-4 text-center">
            <p className="font-bold text-lg mb-1">"{takeover.name}" is already in this game</p>
            <p className="text-gray-600 text-sm mb-3">Is that you? Carry on with your score, or pick a different name.</p>
            <button onClick={() => enter(takeover)} className="btn btn-go w-full mb-2">
              Yes, carry on as {takeover.name}
            </button>
            <button onClick={() => { setTakeover(null); setTeamName(''); }} className="w-full text-gray-600 underline text-sm py-1">
              No, I will pick another name
            </button>
          </div>
        )}

        {reconnectInfo && (
          <div className="mb-6 bg-green-50 border-2 border-green-200 rounded-xl p-4">
            <p className="text-green-800 font-medium text-center mb-3">Rejoin as "{reconnectInfo.name}"?</p>
            <button
              onClick={handleReconnect}
              className="btn btn-go w-full"
            >
              Rejoin Game ({reconnectInfo.code})
            </button>
            <button
              onClick={() => {
                setReconnectInfo(null);
                clearSaved();
              }}
              className="w-full mt-2 text-green-600 hover:text-green-800 text-sm"
            >
              Join as someone else
            </button>
          </div>
        )}

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Game Code</label>
            <input
              type="text"
              value={sessionCode}
              onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
              placeholder="ABCD12"
              maxLength={6}
              autoCapitalize="characters"
              autoCorrect="off"
              className="w-full px-4 py-3 text-3xl text-center code border-2 border-gray-300 rounded-xl bg-white focus:border-amber-500 focus:outline-none uppercase"
              autoFocus={!sessionCode}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Team Name</label>
            <input
              type="text"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="The Quizzards"
              maxLength={30}
              autoFocus={!!sessionCode}
              className="w-full px-4 py-3 text-xl border-2 border-gray-300 rounded-xl bg-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Team Mascot</label>
            <div className="grid grid-cols-8 gap-1">
              {TEAM_EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setEmoji(e)}
                  className={`text-2xl rounded-lg py-1 ${emoji === e ? 'bg-amber-100 ring-2 ring-amber-500 scale-110' : 'hover:bg-black/5'}`}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-red-500 text-sm text-center">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="btn btn-accent w-full text-2xl py-4"
          >
            {loading ? 'Joining...' : 'Join the game'}
          </button>
        </form>

        <button
          onClick={() => navigate('/')}
          className="w-full mt-4 text-gray-500 hover:text-gray-700 font-medium py-2"
        >
          ← Back to Home
        </button>
      </div>
    </div>
  );
}
