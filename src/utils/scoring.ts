import type { Answer, AnswersTree, PlayersMap, Question, Quiz, Session, SpeedBonus } from '../types';

// Scores are never stored. They are worked out from the answers every time,
// so a double tap or a changed answer cannot double count.

export const BASE_POINTS = 1000;
export const EXACT_BONUS = 500; // 'number' questions: spot-on guess
export const BONUS_MAX: Record<SpeedBonus, number> = { off: 0, light: 200, full: 500 };
export const BONUS_LABEL: Record<SpeedBonus, string> = {
  off: 'Off',
  light: 'Light (+200)',
  full: 'Full (+500)',
};
const GRACE_MS = 1500; // allowance for network lag at the buzzer

export const qKey = (round: number, question: number) => `${round}_${question}`;

export interface QuestionResult {
  points: number;
  correct: boolean;
  late: boolean;
}

const isLate = (question: Question, answer: Answer, startedAt?: number) =>
  startedAt !== undefined &&
  answer.answeredAt - startedAt > question.timeLimit * 1000 + GRACE_MS;

// Points for every team on one question.
export function scoreQuestion(
  question: Question,
  answers: Record<string, Answer> | undefined,
  startedAt: number | undefined,
  speedBonus: SpeedBonus
): Record<string, QuestionResult> {
  const results: Record<string, QuestionResult> = {};
  if (!answers) return results;

  if (question.type === 'number') {
    const target = question.correctNumber ?? 0;
    let best = Infinity;
    for (const id in answers) {
      const a = answers[id];
      if (isLate(question, a, startedAt) || typeof a.value !== 'number') continue;
      best = Math.min(best, Math.abs(a.value - target));
    }
    for (const id in answers) {
      const a = answers[id];
      const late = isLate(question, a, startedAt);
      const diff = typeof a.value === 'number' ? Math.abs(a.value - target) : Infinity;
      const correct = !late && diff === best && best !== Infinity;
      results[id] = {
        late,
        correct,
        points: correct ? BASE_POINTS + (diff === 0 ? EXACT_BONUS : 0) : 0,
      };
    }
    return results;
  }

  for (const id in answers) {
    const a = answers[id];
    const late = isLate(question, a, startedAt);
    const correct = !late && a.answerIndex === question.correctIndex;
    let points = 0;
    if (correct) {
      const elapsed = startedAt !== undefined ? Math.max(0, a.answeredAt - startedAt) : Infinity;
      const fraction = Math.max(0, 1 - elapsed / (question.timeLimit * 1000));
      points = BASE_POINTS + Math.floor(BONUS_MAX[speedBonus] * fraction);
    }
    results[id] = { late, correct, points };
  }
  return results;
}

// A question only counts once its answer has been revealed, so the
// leaderboard cannot give away who got the live question right.
export function isRevealed(session: Session, round: number, question: number): boolean {
  if (session.status === 'finished') return true;
  if (session.status === 'lobby') return false;
  if (round !== session.currentRound) return round < session.currentRound;
  if (question !== session.currentQuestion) return question < session.currentQuestion;
  return session.questionPhase === 'revealed' || session.questionPhase === 'round_end';
}

export interface PlayerScore {
  rounds: Record<number, number>;
  total: number;
}

export function computeScores(
  quiz: Quiz,
  session: Session,
  answers: AnswersTree,
  players: PlayersMap
): Record<string, PlayerScore> {
  const scores: Record<string, PlayerScore> = {};
  for (const id in players) scores[id] = { rounds: {}, total: 0 };
  const bonus = session.speedBonus ?? 'light';

  quiz.rounds.forEach((round, r) => {
    round.questions.forEach((question, q) => {
      if (!isRevealed(session, r, q)) return;
      const key = qKey(r, q);
      const results = scoreQuestion(question, answers[key], session.questionStarts?.[key], bonus);
      for (const id in results) {
        if (!scores[id]) continue;
        scores[id].rounds[r] = (scores[id].rounds[r] || 0) + results[id].points;
      }
    });
  });

  for (const id in scores) {
    const joker = players[id]?.jokerRound;
    if (joker !== undefined && scores[id].rounds[joker]) scores[id].rounds[joker] *= 2;
    scores[id].total = Object.values(scores[id].rounds).reduce((a, b) => a + b, 0);
  }
  return scores;
}

export interface LeaderboardRow {
  id: string;
  name: string;
  emoji?: string;
  score: number;
  joker?: boolean;
}

// Rows sorted by the score being shown: one round's score, or the total.
export function buildRows(
  players: PlayersMap,
  scores: Record<string, PlayerScore>,
  round?: number
): LeaderboardRow[] {
  return Object.values(players)
    .map((p) => ({
      id: p.odUserId,
      name: p.teamName,
      emoji: p.emoji,
      score: round === undefined ? scores[p.odUserId]?.total || 0 : scores[p.odUserId]?.rounds[round] || 0,
      joker: round !== undefined && p.jokerRound === round,
      joinedAt: p.joinedAt,
    }))
    .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
}
