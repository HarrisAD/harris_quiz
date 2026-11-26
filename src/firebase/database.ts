import { ref, set, get, push, update, remove, onValue, serverTimestamp } from 'firebase/database';
import { database, isFirebaseConfigured } from './config';
import type { Quiz, Session, Player, PlayersMap, AnswersTree } from '../types';
import { qKey } from '../utils/scoring';

const getDb = () => {
  if (!database) {
    throw new Error('Firebase is not configured. Please set up your .env.local file.');
  }
  return database;
};

// Firebase rejects undefined values, so strip them before writing.
const clean = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

// ============ Server clock ============
// Every device times questions against Firebase's clock, not its own,
// so a phone whose clock is a few seconds out gains or loses nothing.
let serverOffset = 0;
if (database) {
  onValue(ref(database, '.info/serverTimeOffset'), (snap) => {
    serverOffset = snap.val() || 0;
  });
}
export const serverNow = () => Date.now() + serverOffset;

export const generateSessionCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

export const generatePlayerId = (): string => {
  if (!database) return `player_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
  return push(ref(database)).key || `player_${Date.now()}`;
};

// ============ Quizzes ============

export const saveQuiz = async (quiz: Quiz): Promise<void> => {
  await set(ref(getDb(), `quizzes/${quiz.id}`), clean(quiz));
};

// Firebase drops empty lists and can hand arrays back as objects. Tidy a
// stored quiz so a half-saved or old-format one cannot crash a game.
const asList = <T,>(value: unknown): T[] =>
  Array.isArray(value) ? value.filter((v) => v != null) : value && typeof value === 'object' ? Object.values(value) : [];

function normaliseQuiz(raw: Quiz | null): Quiz | null {
  if (!raw || !raw.id) return null;
  const rounds = asList<Quiz['rounds'][number]>(raw.rounds)
    .map((round, i) => ({
      name: round.name || `Round ${i + 1}`,
      questions: asList<Quiz['rounds'][number]['questions'][number]>(round.questions)
        .filter((q) => q && q.question)
        .map((q) => ({
          ...q,
          timeLimit: Number(q.timeLimit) > 0 ? Number(q.timeLimit) : 30,
          ...(q.type === 'number' ? {} : { options: asList<string>(q.options).map(String) }),
        })),
    }))
    .filter((round) => round.questions.length > 0);
  return { id: raw.id, name: raw.name || 'Untitled quiz', rounds };
}

export const getQuiz = async (quizId: string): Promise<Quiz | null> => {
  const snapshot = await get(ref(getDb(), `quizzes/${quizId}`));
  const quiz = normaliseQuiz(snapshot.val());
  return quiz && quiz.rounds.length > 0 ? quiz : null;
};

export const listQuizzes = async (): Promise<Quiz[]> => {
  const snapshot = await get(ref(getDb(), 'quizzes'));
  const all: Record<string, Quiz> = snapshot.val() || {};
  return Object.values(all)
    .map(normaliseQuiz)
    .filter((q): q is Quiz => !!q && q.rounds.length > 0)
    .sort((a, b) => b.id.localeCompare(a.id)); // ids are time based: newest first
};

export const deleteQuiz = async (quizId: string): Promise<void> => {
  await remove(ref(getDb(), `quizzes/${quizId}`));
};

// ============ Sessions ============

export const createSession = async (quizId: string): Promise<string> => {
  const sessionCode = generateSessionCode();
  const session: Session = {
    quizId,
    status: 'lobby',
    currentRound: 0,
    currentQuestion: 0,
    questionPhase: 'waiting',
    questionStartedAt: null,
    speedBonus: 'light',
    revealCount: 0,
    createdAt: Date.now(),
  };
  // In the unlikely case the code was used before, clear that game's leftovers
  await remove(ref(getDb(), `players/${sessionCode}`));
  await remove(ref(getDb(), `answers/${sessionCode}`));
  await set(ref(getDb(), `sessions/${sessionCode}`), session);
  return sessionCode;
};

export const getSession = async (sessionCode: string): Promise<Session | null> => {
  const snapshot = await get(ref(getDb(), `sessions/${sessionCode}`));
  return snapshot.val();
};

export const updateSession = async (sessionCode: string, updates: Partial<Session>): Promise<void> => {
  await update(ref(getDb(), `sessions/${sessionCode}`), updates);
};

// Open a question for answers, stamped with the server's time.
export const startQuestion = async (sessionCode: string, round: number, question: number): Promise<void> => {
  await update(ref(getDb(), `sessions/${sessionCode}`), {
    questionPhase: 'answering',
    questionStartedAt: serverTimestamp(),
    [`questionStarts/${qKey(round, question)}`]: serverTimestamp(),
  });
};

// Play again with the same teams: clears answers and jokers, keeps players.
export const resetSession = async (sessionCode: string): Promise<void> => {
  const db = getDb();
  const players: PlayersMap = (await get(ref(db, `players/${sessionCode}`))).val() || {};
  await Promise.all(
    Object.keys(players).map((id) => remove(ref(db, `players/${sessionCode}/${id}/jokerRound`)))
  );
  await remove(ref(db, `answers/${sessionCode}`));
  await update(ref(db, `sessions/${sessionCode}`), {
    status: 'lobby',
    currentRound: 0,
    currentQuestion: 0,
    questionPhase: 'waiting',
    questionStartedAt: null,
    questionStarts: null,
    revealCount: 0,
  });
};

export const subscribeToSession = (
  sessionCode: string,
  callback: (session: Session | null) => void
): (() => void) => onValue(ref(getDb(), `sessions/${sessionCode}`), (snap) => callback(snap.val()));

// ============ Players ============

export const joinSession = async (
  sessionCode: string,
  odUserId: string,
  teamName: string,
  emoji: string
): Promise<void> => {
  const player: Player = { odUserId, teamName, emoji, joinedAt: Date.now() };
  await set(ref(getDb(), `players/${sessionCode}/${odUserId}`), player);
};

export const getPlayer = async (sessionCode: string, odUserId: string): Promise<Player | null> => {
  const snapshot = await get(ref(getDb(), `players/${sessionCode}/${odUserId}`));
  return snapshot.val();
};

export const getPlayers = async (sessionCode: string): Promise<PlayersMap> => {
  const snapshot = await get(ref(getDb(), `players/${sessionCode}`));
  return snapshot.val() || {};
};

export const removePlayer = async (sessionCode: string, odUserId: string): Promise<void> => {
  await remove(ref(getDb(), `players/${sessionCode}/${odUserId}`));
};

export const playJoker = async (sessionCode: string, odUserId: string, round: number): Promise<void> => {
  await set(ref(getDb(), `players/${sessionCode}/${odUserId}/jokerRound`), round);
};

export const subscribeToPlayers = (
  sessionCode: string,
  callback: (players: PlayersMap | null) => void
): (() => void) => onValue(ref(getDb(), `players/${sessionCode}`), (snap) => callback(snap.val()));

// ============ Answers ============
// One record per team per question. Re-submitting overwrites it, so a
// double tap changes nothing and scores cannot drift.

export const submitAnswer = async (
  sessionCode: string,
  round: number,
  question: number,
  odUserId: string,
  answer: { answerIndex: number } | { value: number }
): Promise<void> => {
  await set(ref(getDb(), `answers/${sessionCode}/${qKey(round, question)}/${odUserId}`), {
    odUserId,
    ...answer,
    answeredAt: serverTimestamp(),
  });
};

export const subscribeToAnswers = (
  sessionCode: string,
  callback: (answers: AnswersTree | null) => void
): (() => void) => onValue(ref(getDb(), `answers/${sessionCode}`), (snap) => callback(snap.val()));

export { isFirebaseConfigured };
