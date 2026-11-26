// Quiz content types
export type QuestionType = 'choice' | 'number';

export interface Question {
  question: string;
  type?: QuestionType; // default 'choice'
  options?: string[]; // 2-4 options for 'choice' (2 = true/false)
  correctIndex?: number; // for 'choice'
  correctNumber?: number; // for 'number' (closest guess wins)
  timeLimit: number; // seconds
  image?: string; // optional picture URL
}

export interface Round {
  name: string;
  questions: Question[];
}

export interface Quiz {
  id: string;
  name: string;
  rounds: Round[];
}

// Game session types
export type SessionStatus = 'lobby' | 'playing' | 'finished';
export type QuestionPhase = 'waiting' | 'answering' | 'revealed' | 'round_end';
export type SpeedBonus = 'off' | 'light' | 'full';

export interface Session {
  quizId: string;
  status: SessionStatus;
  currentRound: number;
  currentQuestion: number;
  questionPhase: QuestionPhase;
  questionStartedAt: number | null; // server timestamp of the live question
  questionStarts?: Record<string, number>; // "round_question" -> server timestamp
  speedBonus?: SpeedBonus;
  revealCount?: number; // how many places the finale has revealed, from last place up
  createdAt: number;
}

export interface Player {
  odUserId: string;
  teamName: string;
  emoji?: string;
  jokerRound?: number; // round index this team doubled
  joinedAt: number;
}

export interface Answer {
  odUserId: string;
  answerIndex?: number; // 'choice' questions
  value?: number; // 'number' questions
  answeredAt: number; // server timestamp
}

export type PlayersMap = Record<string, Player>;
// "round_question" -> playerId -> Answer
export type AnswersTree = Record<string, Record<string, Answer>>;
