import { useEffect, useMemo, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSession } from '../../hooks/useSession';
import { useQuiz } from '../../hooks/useQuiz';
import { usePlayers } from '../../hooks/usePlayers';
import { useAnswers } from '../../hooks/useAnswers';
import { submitAnswer, playJoker, serverNow } from '../../firebase/database';
import { Timer } from '../shared/Timer';
import { AnswerButton } from '../shared/AnswerButton';
import { Leaderboard } from '../shared/Leaderboard';
import { Confetti } from '../shared/Confetti';
import { playSelect, playCorrect, playWrong, playRoundComplete, playGameStart } from '../../utils/sounds';
import { buildRows, computeScores, qKey, scoreQuestion } from '../../utils/scoring';

// Which player this tab is. sessionStorage is per tab; localStorage lets a
// phone pick its team back up after a refresh or a closed tab.
function resolvePlayerId(sessionCode: string): string {
  const fromTab = sessionStorage.getItem(`player_${sessionCode}`);
  if (fromTab) return fromTab;
  const lastId = localStorage.getItem('lastPlayerId');
  if (localStorage.getItem('lastSessionCode') === sessionCode && lastId) {
    sessionStorage.setItem(`player_${sessionCode}`, lastId);
    return lastId;
  }
  return '';
}

export function PlayerGame() {
  const { sessionCode = '' } = useParams<{ sessionCode: string }>();
  const navigate = useNavigate();
  const { session, loading: sessionLoading, error: sessionError } = useSession(sessionCode || null);
  const { quiz } = useQuiz(session?.quizId || null);
  const { players, loading: playersLoading } = usePlayers(sessionCode || null);
  const answers = useAnswers(sessionCode || null);

  const [odUserId] = useState(() => resolvePlayerId(sessionCode));
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const [numberInput, setNumberInput] = useState('');
  const [timeUp, setTimeUp] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const prevPhaseRef = useRef<string | null>(null);
  const prevStatusRef = useRef<string | null>(null);

  const myPlayer = odUserId ? players[odUserId] : undefined;
  const round = session?.currentRound ?? 0;
  const questionIndex = session?.currentQuestion ?? 0;
  const currentRound = quiz?.rounds[round];
  const currentQuestion = currentRound?.questions[questionIndex];
  const key = qKey(round, questionIndex);
  const myAnswer = answers[key]?.[odUserId];
  const status = session?.status;
  const phase = session?.questionPhase;
  const speedBonus = session?.speedBonus ?? 'light';

  const scores = useMemo(
    () => (quiz && session ? computeScores(quiz, session, answers, players) : {}),
    [quiz, session, answers, players]
  );
  const myResult = useMemo(
    () =>
      currentQuestion
        ? scoreQuestion(currentQuestion, answers[key], session?.questionStarts?.[key], speedBonus)[odUserId]
        : undefined,
    [currentQuestion, answers, key, session?.questionStarts, speedBonus, odUserId]
  );
  const myCorrect = !!myResult?.correct;
  const iAnswered = !!myAnswer;

  // Sounds on game events
  useEffect(() => {
    if (!status) return;
    if (prevStatusRef.current === 'lobby' && status === 'playing') playGameStart();
    if (prevPhaseRef.current === 'answering' && phase === 'revealed' && iAnswered) {
      if (myCorrect) playCorrect();
      else playWrong();
    }
    if (prevPhaseRef.current && prevPhaseRef.current !== 'round_end' && phase === 'round_end') playRoundComplete();
    prevPhaseRef.current = phase || null;
    prevStatusRef.current = status;
  }, [status, phase, myCorrect, iAnswered]);

  // Fresh state for each question
  useEffect(() => {
    setPendingIndex(null);
    setNumberInput('');
    setTimeUp(false);
    setSubmitError('');
  }, [round, questionIndex, session?.questionStartedAt]);

  const outOfTime = () =>
    !session?.questionStartedAt ||
    !currentQuestion ||
    serverNow() - session.questionStartedAt > currentQuestion.timeLimit * 1000;

  const send = async (answer: { answerIndex: number } | { value: number }) => {
    if (!session || session.questionPhase !== 'answering' || timeUp || outOfTime()) {
      setTimeUp(true);
      return;
    }
    playSelect();
    setSubmitError('');
    try {
      await submitAnswer(sessionCode, round, questionIndex, odUserId, answer);
    } catch (err) {
      console.error('Failed to submit answer:', err);
      setPendingIndex(null);
      setSubmitError('That did not send. Tap again.');
    }
  };

  const handleChoice = (index: number) => {
    setPendingIndex(index);
    send({ answerIndex: index });
  };

  const handleNumber = (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(numberInput.replace(/,/g, ''));
    if (numberInput.trim() === '' || !Number.isFinite(value)) {
      setSubmitError('Enter a number');
      return;
    }
    send({ value });
  };

  const messageCard = (title: string, body: string, button: string) => (
    <div className="min-h-screen bg-play flex items-center justify-center p-4">
      <div className="card p-8 text-center max-w-sm w-full">
        <h2 className="text-2xl font-bold mb-3">{title}</h2>
        {body && <p className="text-gray-600 mb-5">{body}</p>}
        <button onClick={() => navigate(`/play?code=${sessionCode}`)} className="btn btn-accent w-full">
          {button}
        </button>
      </div>
    </div>
  );

  if (!sessionCode || !odUserId) {
    return messageCard('Join the game first', 'This phone is not in the game yet.', 'Join the game');
  }

  if (sessionLoading || playersLoading) {
    return (
      <div className="min-h-screen bg-play flex items-center justify-center">
        <div className="text-xl">Loading...</div>
      </div>
    );
  }

  if (sessionError || !session) {
    return messageCard('Game not found', 'Check the code on the big screen.', 'Try again');
  }

  if (!myPlayer) {
    return messageCard('You are not in this game', 'The host may have removed your team. Join again to play.', 'Join again');
  }

  const mascot = myPlayer.emoji || '🙂';
  const overallRows = buildRows(players, scores);
  const myRank = overallRows.findIndex((r) => r.id === odUserId) + 1;
  const myTotal = scores[odUserId]?.total || 0;
  const roundTitle = currentRound?.name || `Round ${round + 1}`;
  const isLastRound = !!quiz && round >= quiz.rounds.length - 1;

  const header = (right?: React.ReactNode) => (
    <div className="flex justify-between items-center gap-3 mb-4 pt-5">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-3xl">{mascot}</span>
        <div className="min-w-0">
          <p className="font-display font-semibold truncate leading-tight">{myPlayer.teamName}</p>
          <p className="text-sm text-white/70 leading-tight">
            {myTotal.toLocaleString()} pts{myPlayer.jokerRound === round ? ' • 🃏 double round' : ''}
          </p>
        </div>
      </div>
      {right}
    </div>
  );

  // ---------- Lobby ----------
  if (session.status === 'lobby') {
    return (
      <div className="min-h-screen bg-play flex items-center justify-center p-4">
        <div className="text-center max-w-sm w-full">
          <div className="text-8xl mb-4 animate-bob">{mascot}</div>
          <h1 className="text-4xl font-bold mb-1">You're in!</h1>
          <p className="text-accent font-display text-2xl mb-8">{myPlayer.teamName}</p>
          <div className="panel p-4">
            <p className="text-white/80 animate-pulse">Look at the big screen. The host will start soon.</p>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Finale ----------
  if (session.status === 'finished') {
    const n = overallRows.length;
    const revealCount = session.revealCount || 0;
    const allRevealed = revealCount >= n;
    const mineRevealed = myRank > 0 && myRank - 1 >= n - revealCount;

    return (
      <div className="min-h-screen bg-final flex flex-col items-center justify-center p-4">
        {mineRevealed && myRank === 1 && <Confetti />}
        <div className="text-center mb-6">
          {mineRevealed ? (
            <div className="animate-pop">
              <div className="text-8xl animate-bob">{['🏆', '🥈', '🥉'][myRank - 1] ?? mascot}</div>
              <h1 className="text-4xl font-bold mt-3">{myRank === 1 ? 'You won!' : `You came #${myRank}`}</h1>
              <p className="text-accent font-display text-2xl mt-1">{myTotal.toLocaleString()} points</p>
            </div>
          ) : (
            <>
              <div className="text-8xl animate-bob">🥁</div>
              <h1 className="text-4xl font-bold mt-3">The results...</h1>
              <p className="text-white/80 text-xl mt-2 animate-pulse">Watch the big screen</p>
            </>
          )}
        </div>

        {allRevealed && (
          <div className="w-full max-w-md">
            <Leaderboard rows={overallRows} title="Final standings" highlightId={odUserId} />
          </div>
        )}
      </div>
    );
  }

  // ---------- End of round ----------
  if (session.questionPhase === 'round_end') {
    const myRoundScore = scores[odUserId]?.rounds[round] || 0;

    return (
      <div className="min-h-screen bg-roundend flex flex-col items-center justify-center p-4">
        <div className="text-center mb-5">
          <h1 className="text-3xl font-bold">{roundTitle}</h1>
          <p className="text-accent font-display text-4xl mt-2">+{myRoundScore.toLocaleString()}</p>
          <p className="text-white/80">
            this round{myPlayer.jokerRound === round ? ' 🃏 doubled' : ''} • #{myRank} overall
          </p>
        </div>

        <div className="w-full max-w-md">
          <Leaderboard rows={overallRows} title="Overall" highlightId={odUserId} />
        </div>
      </div>
    );
  }

  // ---------- Waiting for the next question ----------
  if (session.questionPhase === 'waiting') {
    const jokerUsed = myPlayer.jokerRound !== undefined;
    const canPlayJoker = !jokerUsed && questionIndex === 0;

    return (
      <div className="min-h-screen bg-play flex flex-col p-4">
        {header()}
        <div className="flex-1 flex flex-col items-center justify-center text-center max-w-md w-full mx-auto">
          <p className="text-accent font-display text-xl">{roundTitle}</p>
          <h2 className="text-4xl font-bold mt-1">Question {questionIndex + 1}</h2>
          <p className="text-white/80 text-lg mt-2 animate-pulse">Get ready...</p>

          {canPlayJoker && (
            <div className="panel p-4 mt-8 w-full">
              <p className="text-white/90 mb-3">
                {isLastRound
                  ? 'Last round! Use your joker now or lose it. It doubles your points for this round.'
                  : 'You have one joker for the whole quiz. Play it now to double your points for this round.'}
              </p>
              <button onClick={() => playJoker(sessionCode, odUserId, round)} className="btn btn-accent w-full text-xl">
                🃏 Play my joker on this round
              </button>
            </div>
          )}
          {myPlayer.jokerRound === round && (
            <p className="mt-8 text-accent font-display text-xl animate-pop">🃏 Joker played. This round counts double!</p>
          )}
        </div>
      </div>
    );
  }

  // ---------- Answering / revealed ----------
  if (!currentQuestion) {
    return (
      <div className="min-h-screen bg-play flex items-center justify-center">
        <div className="text-xl">Loading question...</div>
      </div>
    );
  }

  const showResults = session.questionPhase === 'revealed';
  const locked = showResults || timeUp;
  const isNumber = currentQuestion.type === 'number';
  const selectedIndex = pendingIndex ?? myAnswer?.answerIndex ?? null;

  return (
    <div className="min-h-screen bg-play flex flex-col p-4">
      {header(
        session.questionPhase === 'answering' && session.questionStartedAt ? (
          <Timer
            startTime={session.questionStartedAt}
            duration={currentQuestion.timeLimit}
            size="small"
            onTimeUp={() => setTimeUp(true)}
          />
        ) : undefined
      )}

      <div className="card p-5 mb-4">
        <h2 className="text-xl md:text-2xl font-semibold text-center leading-snug">{currentQuestion.question}</h2>
        {currentQuestion.image && (
          <img
            src={currentQuestion.image}
            alt=""
            className="max-h-52 mx-auto rounded-xl mt-4"
            onError={(e) => (e.currentTarget.style.display = 'none')}
          />
        )}
      </div>

      {showResults ? (
        <div className={`rounded-2xl p-4 mb-4 text-center animate-pop ${myCorrect ? 'bg-green-600' : 'bg-black/40'}`}>
          <p className="font-display font-bold text-3xl">
            {myCorrect
              ? `✓ +${(myResult?.points || 0).toLocaleString()}`
              : !iAnswered
              ? 'No answer'
              : myResult?.late
              ? 'Too late!'
              : isNumber
              ? 'Not the closest'
              : '✗ Not this time'}
          </p>
          {myCorrect && myPlayer.jokerRound === round && (
            <p className="text-accent font-semibold mt-1">
              🃏 Joker doubles it to {((myResult?.points || 0) * 2).toLocaleString()}
            </p>
          )}
          {isNumber && (
            <p className="text-white/90 mt-1">
              The answer was {currentQuestion.correctNumber?.toLocaleString()}
              {typeof myAnswer?.value === 'number' ? `. You said ${myAnswer.value.toLocaleString()}` : ''}
            </p>
          )}
        </div>
      ) : (
        (iAnswered || timeUp) && (
          <div className={`rounded-2xl px-4 py-3 mb-4 text-center ${timeUp ? 'bg-black/40' : 'bg-white/15'}`}>
            <p className="font-display font-semibold text-lg">
              {timeUp ? (iAnswered ? "Time's up. Answer locked in." : "Time's up!") : 'Answer in! Tap another to change it.'}
            </p>
          </div>
        )
      )}

      {submitError && <p className="text-accent text-center font-semibold mb-3">{submitError}</p>}

      {isNumber ? (
        <form onSubmit={handleNumber} className="flex flex-col gap-3">
          <p className="text-white/80 text-center">🎯 Closest guess wins</p>
          <input
            type="text"
            inputMode="decimal"
            value={numberInput}
            onChange={(e) => setNumberInput(e.target.value)}
            disabled={locked}
            placeholder={typeof myAnswer?.value === 'number' ? String(myAnswer.value) : 'Your guess'}
            className="w-full px-4 py-4 text-4xl text-center font-display rounded-2xl bg-[var(--paper)] text-gray-900 disabled:opacity-50"
          />
          <button type="submit" disabled={locked} className="btn btn-go w-full text-2xl py-4">
            {iAnswered ? 'Change my guess' : 'Send my guess'}
          </button>
        </form>
      ) : (
        <div className="flex-1 flex flex-col gap-3 pb-2">
          {(currentQuestion.options || []).map((option, index) => (
            <AnswerButton
              key={index}
              index={index}
              text={option}
              onClick={() => handleChoice(index)}
              disabled={locked}
              selected={selectedIndex === index}
              correct={index === currentQuestion.correctIndex}
              showResult={showResults}
            />
          ))}
        </div>
      )}
    </div>
  );
}
