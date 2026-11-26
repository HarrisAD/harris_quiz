import { useState, useEffect } from 'react';
import { subscribeToPlayers } from '../firebase/database';
import type { PlayersMap } from '../types';

export function usePlayers(sessionCode: string | null) {
  const [players, setPlayers] = useState<PlayersMap>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!sessionCode) return;
    return subscribeToPlayers(sessionCode, (data) => {
      setPlayers(data || {});
      setLoading(false);
    });
  }, [sessionCode]);

  return { players, playerCount: Object.keys(players).length, loading };
}
