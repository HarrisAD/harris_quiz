import { useState, useEffect } from 'react';
import { subscribeToAnswers } from '../firebase/database';
import type { AnswersTree } from '../types';

// Live answers for a session: "round_question" -> playerId -> Answer
export function useAnswers(sessionCode: string | null) {
  const [answers, setAnswers] = useState<AnswersTree>({});

  useEffect(() => {
    if (!sessionCode) return;
    return subscribeToAnswers(sessionCode, (data) => setAnswers(data || {}));
  }, [sessionCode]);

  return answers;
}
