import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { useSession } from '../../hooks/useSession';
import { useQuiz } from '../../hooks/useQuiz';
import { usePlayers } from '../../hooks/usePlayers';
import { useAnswers } from '../../hooks/useAnswers';
import { updateSession, resetSession, startQuestion, removePlayer } from '../../firebase/database';
import { Timer } from '../shared/Timer';
import { Leaderboard } from '../shared/Leaderboard';
import { Confetti } from '../shared/Confetti';
import { TILE_SHAPES, tileClass } from '../shared/AnswerButton';
import { playGameStart, playRoundComplete } from '../../utils/sounds';
import { BONUS_LABEL, buildRows, computeScores, qKey, scoreQuestion } from '../../utils/scoring';
import type { SpeedBonus } from '../../types';

const MEDALS = ['🥇', '🥈', '🥉'];

export function AdminGame() {
  const { sessionCode = '' } = useParams<{ sessionCode: string }>();
  const navigate = useNavigate();
  const { session, loading: sessionLoading } = useSession(sessionCode || null);
  const { quiz, error: quizError } = useQuiz(session?.quizId || null);
  const { players, playerCount } = usePlayers(sessionCode || null);
  const answers = useAnswers(sessionCode || null);
  const [modal, setModal] = useState<'answers' | 'teams' | 'reset' | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevRevealRef = useRef(0);
  const busyRef = useRef(false);

  const scores = useMemo(
    () => (quiz && session ? computeScores(quiz, session, answers, players) : {}),
    [quiz, session, answers, players]
  );

  const status = session?.status;
  const phase = session?.questionPhase;
  const revealCount = session?.revealCount || 0;

  // Sounds on game events
  useEffect(() => {
    if (!status) return;
    if (prevStatusRef.current === 'lobby' && status === 'playing') playGameStart();
    if (prevPhaseRef.current && prevPhaseRef.current !== 'round_end' && phase === 'round_end') playRoundComplete();
    if (status === 'finished' && revealCount > prevRevealRef.current) {
      if (revealCount >= playerCount) playGameStart();
      else playRoundComplete();
    }
    prevStatusRef.current = status;
    prevPhaseRef.current = phase || null;
    prevRevealRef.current = revealCount;
  }, [status, phase, revealCount, playerCount]);

  if (sessionLoading) {
    return (
      <div className="min-h-screen bg-main flex items-center justify-center">
        <div className="text-xl">Loading...</div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-main flex items-center justify-center p-4">
        <div className="card p-8 text-center">
          <h2 className="text-xl font-bold mb-4">Game not found</h2>
          <button onClick={() => navigate('/admin')} className="btn btn-accent">
            Host a new game
          </button>
        </div>
      </div>
    );
  }

  if (quizError) {
    return (
      <div className="min-h-screen bg-main flex items-center justify-center p-4">
        <div className="card p-8 text-center">
          <h2 className="text-xl font-bold mb-2">This game's quiz could not be loaded</h2>
          <p className="text-gray-600 mb-4">It may have been deleted. Pick another quiz to host.</p>
          <button onClick={() => navigate('/admin')} className="btn btn-accent">
            Host a new game
          </button>
        </div>
      </div>
    );
  }

  // A fast double click must not skip a question or a round
  const act = (fn: () => Promise<unknown>) => async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await fn();
    } finally {
      setTimeout(() => (busyRef.current = false), 500);
    }
  };

  const round = session.currentRound;
  const questionIndex = session.currentQuestion;
  const currentRound = quiz?.rounds[round];
  const currentQuestion = currentRound?.questions[questionIndex];
  const totalQuestions = currentRound?.questions.length || 0;
  const totalRounds = quiz?.rounds.length || 0;
  const isLastQuestion = questionIndex >= totalQuestions - 1;
  const isLastRound = round >= totalRounds - 1;
  const speedBonus: SpeedBonus = session.speedBonus ?? 'light';
  const roundTitle = currentRound?.name || `Round ${round + 1}`;

  const currentKey = qKey(round, questionIndex);
  const currentAnswers = answers[currentKey] || {};
  const answeredIds = Object.keys(currentAnswers).filter((id) => players[id]);
  const overallRows = buildRows(players, scores);
  const answersGiven = (id: string) => Object.values(answers).filter((perQuestion) => perQuestion[id]).length;

  const joinUrl = `${window.location.origin}${window.location.pathname}#/play?code=${sessionCode}`;

  const handleStartQuiz = act(() => updateSession(sessionCode, { status: 'playing', questionPhase: 'waiting' }));
  const handleStartQuestion = act(() => startQuestion(sessionCode, round, questionIndex));
  const revealAnswer = () => updateSession(sessionCode, { questionPhase: 'revealed' });
  const handleShowRoundLeaderboard = act(() => updateSession(sessionCode, { questionPhase: 'round_end' }));
  const handleNextQuestion = act(() =>
    updateSession(sessionCode, { currentQuestion: questionIndex + 1, questionPhase: 'waiting', questionStartedAt: null })
  );
  const handleNextRound = act(() =>
    updateSession(sessionCode, {
      currentRound: round + 1,
      currentQuestion: 0,
      questionPhase: 'waiting',
      questionStartedAt: null,
    })
  );
  const handleFinishQuiz = act(() =>
    updateSession(sessionCode, { status: 'finished', questionPhase: 'waiting', revealCount: 0 })
  );
  const handleResetGame = async () => {
    await resetSession(sessionCode);
    setModal(null);
  };
  const handleRemove = (id: string, name: string) => {
    if (window.confirm(`Remove ${name} from the game? Their answers will no longer count.`)) removePlayer(sessionCode, id);
  };

  const modalShell = (title: string, body: React.ReactNode) => (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50" onClick={() => setModal(null)}>
      <div className="card max-w-3xl w-full max-h-[88vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-black/10 flex justify-between items-center">
          <h2 className="text-2xl font-bold">{title}</h2>
          <button onClick={() => setModal(null)} className="text-gray-500 hover:text-gray-800 text-3xl leading-none">
            &times;
          </button>
        </div>
        <div className="p-6 overflow-y-auto max-h-[72vh]">{body}</div>
      </div>
    </div>
  );

  // Every answer so far, grouped by round and question
  const renderAnswers = () => {
    const blocks: React.ReactNode[] = [];
    quiz?.rounds.forEach((r, ri) => {
      const questions: React.ReactNode[] = [];
      r.questions.forEach((question, qi) => {
        const key = qKey(ri, qi);
        const given = answers[key];
        if (!given) return;
        // Never show right or wrong for the question still being answered
        const live = ri === round && qi === questionIndex && session.status === 'playing' && session.questionPhase === 'answering';
        const results = scoreQuestion(question, given, session.questionStarts?.[key], speedBonus);
        questions.push(
          <div key={key} className="mb-4 bg-black/5 rounded-xl p-4">
            <h4 className="font-bold mb-2">
              Q{qi + 1}: {question.question}
            </h4>
            <div className="space-y-1">
              {Object.keys(given)
                .filter((id) => players[id])
                .map((id) => {
                  const a = given[id];
                  const res = results[id];
                  const text =
                    question.type === 'number'
                      ? String(a.value)
                      : question.options?.[a.answerIndex ?? -1] || 'Unknown';
                  const tone = live ? 'bg-gray-200 text-gray-700' : res?.correct ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800';
                  return (
                    <div key={id} className={`p-2 rounded-lg text-sm flex justify-between items-center ${tone}`}>
                      <div>
                        <span className="font-bold">
                          {players[id].emoji} {players[id].teamName}
                        </span>
                        <span className="mx-2">→</span>
                        <span>{live ? 'answered' : text}</span>
                        {!live && res?.late && <span className="ml-2 text-xs">(too late)</span>}
                      </div>
                      {!live && <span className="text-xs font-mono">{res?.points || 0} pts</span>}
                    </div>
                  );
                })}
            </div>
          </div>
        );
      });
      if (questions.length > 0) {
        blocks.push(
          <div key={ri} className="mb-6">
            <h3 className="text-lg font-bold mb-3">{r.name}</h3>
            {questions}
          </div>
        );
      }
    });
    return modalShell('Answers so far', blocks.length === 0 ? <p className="text-gray-500 text-center">No answers yet</p> : blocks);
  };

  // Remove a team at any point, e.g. someone who joined twice or never played
  const renderTeams = () =>
    modalShell(
      'Teams',
      <div className="space-y-2">
        <p className="text-gray-600 text-sm mb-3">
          A team that joined but is not playing can be removed here so it does not sit in the results.
        </p>
        {overallRows.map((row) => {
          const given = answersGiven(row.id);
          return (
            <div key={row.id} className="flex items-center gap-3 bg-black/5 rounded-xl p-3">
              <span className="text-2xl">{row.emoji || '🙂'}</span>
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">{row.name}</p>
                <p className={`text-sm ${given === 0 ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>
                  {given === 0 ? 'Has not answered anything yet' : `${given} answer${given !== 1 ? 's' : ''}`} •{' '}
                  {row.score.toLocaleString()} pts
                </p>
              </div>
              <button onClick={() => handleRemove(row.id, row.name)} className="btn btn-dark py-2 px-3 text-sm">
                Remove
              </button>
            </div>
          );
        })}
        {overallRows.length === 0 && <p className="text-gray-500 text-center">No teams in the game</p>}
      </div>
    );

  const renderReset = () =>
    modalShell(
      'Play again?',
      <div>
        <p className="text-gray-700 mb-6">
          This clears all answers, scores and jokers. The same teams stay in the game with code{' '}
          <strong>{sessionCode}</strong>, so nobody needs to rejoin.
        </p>
        <div className="flex gap-3">
          <button onClick={() => setModal(null)} className="btn btn-dark flex-1">
            Cancel
          </button>
          <button onClick={handleResetGame} className="btn btn-go flex-1">
            Reset and play again
          </button>
        </div>
      </div>
    );

  const modals = (
    <>
      {modal === 'answers' && renderAnswers()}
      {modal === 'teams' && renderTeams()}
      {modal === 'reset' && renderReset()}
    </>
  );

  const toolbar = (
    <div className="flex items-center gap-2 text-sm">
      <button onClick={() => setModal('teams')} className="panel px-3 py-2 hover:bg-white/20">
        Teams ({playerCount})
      </button>
      <button onClick={() => setModal('answers')} className="panel px-3 py-2 hover:bg-white/20">
        Answers
      </button>
      <div className="panel px-3 py-2">
        Join: <span className="code">{sessionCode}</span>
      </div>
    </div>
  );

  // ---------- Lobby ----------
  if (session.status === 'lobby') {
    return (
      <div className="min-h-screen bg-main p-4 pt-10">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-4xl md:text-6xl font-bold text-center mb-8 drop-shadow-lg">{quiz?.name || 'Quiz'}</h1>

          <div className="grid md:grid-cols-2 gap-6 mb-6">
            <div className="card p-6 flex flex-col items-center text-center">
              <p className="font-display text-2xl font-semibold mb-3">Scan to join</p>
              <QRCodeSVG value={joinUrl} size={220} bgColor="transparent" />
              <p className="text-gray-500 text-sm mt-4">or open</p>
              <p className="text-sm break-all font-semibold">{joinUrl.split('?')[0]}</p>
              <p className="text-gray-500 text-sm mt-3">and enter the code</p>
              <p className="code text-6xl text-gray-900">{sessionCode}</p>
            </div>

            <div className="panel p-6 flex flex-col">
              <h2 className="text-2xl font-semibold mb-4">
                {playerCount === 0 ? 'Waiting for teams...' : `${playerCount} team${playerCount !== 1 ? 's' : ''} in`}
              </h2>
              <div className="flex flex-wrap gap-2 content-start flex-1">
                {overallRows.map((row) => (
                  <span key={row.id} className="chip text-lg animate-pop">
                    <span className="text-2xl">{row.emoji || '🙂'}</span>
                    <span className="truncate">{row.name}</span>
                    <button
                      onClick={() => handleRemove(row.id, row.name)}
                      className="text-white/50 hover:text-white ml-1"
                      aria-label={`Remove ${row.name}`}
                    >
                      ✕
                    </button>
                  </span>
                ))}
                {playerCount === 0 && <p className="text-white/60">Point a phone camera at the code.</p>}
              </div>
            </div>
          </div>

          <div className="panel p-6 mb-6">
            <div className="flex flex-col md:flex-row md:items-center gap-4">
              <div className="flex-1">
                <h2 className="text-xl font-semibold">Speed bonus</h2>
                <p className="text-white/70 text-sm">
                  A right answer is worth 1,000. Faster answers can earn extra. Off is fairest for the youngest and
                  oldest players.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 md:w-[26rem]">
                {(Object.keys(BONUS_LABEL) as SpeedBonus[]).map((option) => (
                  <button
                    key={option}
                    onClick={() => updateSession(sessionCode, { speedBonus: option })}
                    className={`btn py-3 ${speedBonus === option ? 'btn-accent' : 'btn-ghost'}`}
                  >
                    {BONUS_LABEL[option]}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-white/70 text-sm mt-4">
              🃏 Every team has one joker. They play it on their phone just before a round starts, and that round scores
              double.
            </p>
          </div>

          <button onClick={handleStartQuiz} disabled={playerCount === 0} className="btn btn-go w-full text-3xl py-5">
            {playerCount === 0 ? 'Waiting for teams...' : 'Start the quiz!'}
          </button>
        </div>
      </div>
    );
  }

  // ---------- Finale: reveal from last place up ----------
  if (session.status === 'finished') {
    const n = overallRows.length;
    const allRevealed = revealCount >= n;
    const nextPlace = n - revealCount;
    const winner = overallRows[0];

    return (
      <div className="min-h-screen bg-final p-4 pt-10">
        {modals}
        {allRevealed && n > 0 && <Confetti />}
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-8">
            {allRevealed && winner ? (
              <div className="animate-pop">
                <div className="text-8xl mb-2 animate-bob">{winner.emoji || '🏆'}</div>
                <h1 className="text-5xl md:text-7xl font-bold text-accent drop-shadow-lg">{winner.name} wins!</h1>
                <p className="text-white/80 text-2xl mt-2">{winner.score.toLocaleString()} points</p>
              </div>
            ) : (
              <>
                <h1 className="text-5xl md:text-6xl font-bold drop-shadow-lg">The results...</h1>
                <p className="text-white/80 text-xl mt-2">From last place to first</p>
              </>
            )}
          </div>

          <div className="panel p-5 space-y-2">
            {overallRows.map((row, index) => {
              const shown = index >= n - revealCount;
              return (
                <div
                  key={`${row.id}-${shown}`}
                  className={`flex items-center gap-4 px-4 py-3 rounded-xl ${shown ? 'animate-pop' : ''} ${
                    shown && index === 0
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] text-3xl font-bold'
                      : shown
                      ? 'bg-white/15 text-2xl font-semibold'
                      : 'bg-white/5 text-2xl text-white/40'
                  }`}
                >
                  <span className="w-10 text-center shrink-0">{MEDALS[index] ?? index + 1}</span>
                  <span className="shrink-0">{shown ? row.emoji || '🙂' : '🎁'}</span>
                  <span className="flex-1 truncate font-display">{shown ? row.name : '? ? ?'}</span>
                  <span className="font-display tabular-nums">{shown ? row.score.toLocaleString() : ''}</span>
                </div>
              );
            })}
          </div>

          <div className="mt-6 space-y-3">
            {!allRevealed && (
              <>
                <button
                  onClick={act(() => updateSession(sessionCode, { revealCount: revealCount + 1 }))}
                  className="btn btn-accent w-full text-3xl py-5"
                >
                  {nextPlace === 1 ? 'Reveal the winner!' : `Reveal place ${nextPlace}`}
                </button>
                <button
                  onClick={() => updateSession(sessionCode, { revealCount: n })}
                  className="w-full text-white/70 hover:text-white py-2"
                >
                  Skip to the full results
                </button>
              </>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <button onClick={() => setModal('answers')} className="btn btn-ghost">
                View all answers
              </button>
              <button onClick={() => setModal('teams')} className="btn btn-ghost">
                Teams
              </button>
              <button onClick={() => setModal('reset')} className="btn btn-go">
                Play again (same quiz)
              </button>
              <button onClick={() => navigate('/admin')} className="btn btn-ghost">
                Host a different quiz
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- End of round ----------
  if (session.questionPhase === 'round_end') {
    const remaining = totalRounds - round - 1;
    return (
      <div className="min-h-screen bg-roundend p-4 pt-10">
        {modals}
        <div className="max-w-5xl mx-auto">
          <div className="flex justify-end mb-2">{toolbar}</div>
          <div className="text-center mb-8">
            <h1 className="text-4xl md:text-6xl font-bold drop-shadow-lg">{roundTitle}</h1>
            <p className="text-accent text-2xl font-display mt-2">
              {isLastRound ? 'That was the final round!' : `Round complete. ${remaining} to go.`}
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <Leaderboard rows={buildRows(players, scores, round)} title="This round" />
            <Leaderboard rows={overallRows} title="Overall" />
          </div>

          <div className="mt-6">
            {isLastRound ? (
              <button onClick={handleFinishQuiz} className="btn btn-accent w-full text-3xl py-5">
                On to the final results
              </button>
            ) : (
              <button onClick={handleNextRound} className="btn btn-go w-full text-3xl py-5">
                Start round {round + 2}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------- Playing ----------
  const revealed = session.questionPhase === 'revealed';
  const answering = session.questionPhase === 'answering';
  const isNumber = currentQuestion?.type === 'number';
  // The question stays hidden until the clock starts, so nobody gets a head start from the big screen
  const hidden = session.questionPhase === 'waiting';
  const results =
    revealed && currentQuestion
      ? scoreQuestion(currentQuestion, currentAnswers, session.questionStarts?.[currentKey], speedBonus)
      : {};
  const jokersThisRound = Object.values(players).filter((p) => p.jokerRound === round);
  const optionCounts = (currentQuestion?.options || []).map(
    (_, i) => answeredIds.filter((id) => currentAnswers[id].answerIndex === i).length
  );
  const target = currentQuestion?.correctNumber ?? 0;
  const guesses = isNumber
    ? answeredIds
        .filter((id) => typeof currentAnswers[id].value === 'number')
        .map((id) => ({ id, name: players[id].teamName, emoji: players[id].emoji, value: currentAnswers[id].value as number }))
        .sort((a, b) => Math.abs(a.value - target) - Math.abs(b.value - target))
    : [];

  return (
    <div className="min-h-screen bg-main p-4 pt-10">
      {modals}
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
          <div>
            <h2 className="text-2xl md:text-3xl font-semibold">{roundTitle}</h2>
            <p className="text-accent font-display text-lg">
              Question {questionIndex + 1} of {totalQuestions}
            </p>
          </div>
          {toolbar}
        </div>

        <div className="grid lg:grid-cols-[1fr_20rem] gap-6">
          <div>
            <div className="card p-6 md:p-10 mb-5">
              <h3 className="text-3xl md:text-5xl font-semibold leading-tight text-center">
                {hidden ? `Question ${questionIndex + 1}. Get ready...` : currentQuestion?.question}
              </h3>
              {!hidden && currentQuestion?.image && (
                <img
                  src={currentQuestion.image}
                  alt=""
                  className="max-h-[40vh] mx-auto rounded-xl mt-6"
                  onError={(e) => (e.currentTarget.style.display = 'none')}
                />
              )}
            </div>

            {hidden ? null : isNumber ? (
              <div className="panel p-6 text-center">
                {revealed ? (
                  <>
                    <p className="text-white/70 text-xl">The answer is</p>
                    <p className="text-7xl font-bold font-display text-accent mb-5 animate-pop">{target.toLocaleString()}</p>
                    <div className="space-y-2 max-w-xl mx-auto">
                      {guesses.map((g) => (
                        <div
                          key={g.id}
                          className={`flex justify-between px-4 py-2 rounded-xl text-xl ${
                            results[g.id]?.correct ? 'bg-green-600 font-bold' : 'bg-white/10'
                          }`}
                        >
                          <span>
                            {g.emoji} {g.name}
                          </span>
                          <span className="font-display tabular-nums">{g.value.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-3xl font-display">🎯 Type your best guess. Closest wins!</p>
                )}
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {currentQuestion?.options?.map((option, index) => {
                  const isCorrect = index === currentQuestion.correctIndex;
                  return (
                    <div
                      key={index}
                      className={`${tileClass(index)} md:text-3xl md:py-6 ${
                        revealed ? (isCorrect ? 'is-correct animate-pop' : 'is-dim') : ''
                      }`}
                    >
                      <span className="tile-shape">{TILE_SHAPES[index]}</span>
                      <span className="flex-1">{option}</span>
                      {revealed && <span className="text-xl opacity-90">{optionCounts[index]}</span>}
                      {revealed && isCorrect && <span className="text-4xl">✓</span>}
                    </div>
                  );
                })}
              </div>
            )}

            {session.questionPhase === 'waiting' && questionIndex === 0 && (
              <p className="panel p-3 text-center mt-5 text-lg">
                🃏 {isLastRound ? 'Last chance to play a joker! ' : 'Jokers can be played now. '}
                {jokersThisRound.length > 0
                  ? `Doubling this round: ${jokersThisRound.map((p) => p.teamName).join(', ')}`
                  : 'Nobody is doubling this round yet.'}
              </p>
            )}

            <div className="mt-6">
              {session.questionPhase === 'waiting' && (
                <button onClick={handleStartQuestion} className="btn btn-go w-full text-3xl py-5">
                  Show the question and start the clock
                </button>
              )}
              {answering && (
                <button onClick={act(revealAnswer)} className="btn btn-accent w-full text-2xl py-4">
                  {answeredIds.length >= playerCount && playerCount > 0 ? 'Everyone is in. Reveal the answer' : 'Reveal the answer now'}
                </button>
              )}
              {revealed && (
                <button
                  onClick={isLastQuestion ? handleShowRoundLeaderboard : handleNextQuestion}
                  className="btn btn-info w-full text-3xl py-5"
                >
                  {isLastQuestion ? 'Show the round scores' : 'Next question'}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-5">
            <div className="panel p-5 flex flex-col items-center">
              {answering && session.questionStartedAt && currentQuestion ? (
                <Timer
                  startTime={session.questionStartedAt}
                  duration={currentQuestion.timeLimit}
                  size="xl"
                  onTimeUp={revealAnswer}
                />
              ) : (
                <div className="w-40 h-40 rounded-full border-4 border-white/20 grid place-items-center text-5xl">
                  {revealed ? '✅' : '⏱️'}
                </div>
              )}
              <p className="font-display text-xl mt-3">
                {answeredIds.length} of {playerCount} answered
              </p>
              <div className="flex flex-wrap gap-1.5 justify-center mt-3">
                {overallRows.map((row) => {
                  const answered = answeredIds.includes(row.id);
                  const state = revealed
                    ? results[row.id]?.correct
                      ? 'is-right'
                      : 'is-wrong'
                    : answered
                    ? 'is-in'
                    : '';
                  return (
                    <span key={row.id} className={`chip text-sm ${state}`}>
                      <span>{row.emoji || '🙂'}</span>
                      <span className="truncate max-w-[7rem]">{row.name}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
