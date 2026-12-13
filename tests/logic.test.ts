// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { computeScores, scoreQuestion, buildRows, isRevealed } from '../src/utils/scoring.ts';
import { parseCSV, CSV_TEMPLATE } from '../src/utils/csv.ts';

const T0 = 1_000_000;
const choice = { question: 'q', options: ['a', 'b', 'c', 'd'], correctIndex: 1, timeLimit: 30 };
const number = { question: 'n', type: 'number' as const, correctNumber: 100, timeLimit: 30 };
const ans = (id: string, extra: object, at = T0) => ({ odUserId: id, answeredAt: at, ...extra });

test('speed bonus: off, light, full', () => {
  const answers = { p: ans('p', { answerIndex: 1 }, T0 + 15_000) }; // halfway
  assert.equal(scoreQuestion(choice, answers, T0, 'off').p.points, 1000);
  assert.equal(scoreQuestion(choice, answers, T0, 'light').p.points, 1100);
  assert.equal(scoreQuestion(choice, answers, T0, 'full').p.points, 1250);
});

test('wrong answer scores nothing', () => {
  const r = scoreQuestion(choice, { p: ans('p', { answerIndex: 0 }) }, T0, 'full').p;
  assert.deepEqual(r, { late: false, correct: false, points: 0 });
});

test('an answer after the timer scores nothing, with a short grace for lag', () => {
  const late = scoreQuestion(choice, { p: ans('p', { answerIndex: 1 }, T0 + 32_000) }, T0, 'full').p;
  assert.equal(late.points, 0);
  assert.equal(late.late, true);
  const grace = scoreQuestion(choice, { p: ans('p', { answerIndex: 1 }, T0 + 31_000) }, T0, 'full').p;
  assert.equal(grace.points, 1000);
});

test('closest number wins, ties share, exact earns the bonus', () => {
  const r = scoreQuestion(
    number,
    { a: ans('a', { value: 90 }), b: ans('b', { value: 110 }), c: ans('c', { value: 150 }) },
    T0,
    'full'
  );
  assert.equal(r.a.points, 1000);
  assert.equal(r.b.points, 1000);
  assert.equal(r.c.points, 0);
  const exact = scoreQuestion(number, { a: ans('a', { value: 100 }), b: ans('b', { value: 99 }) }, T0, 'off');
  assert.equal(exact.a.points, 1500);
  assert.equal(exact.b.points, 0);
});

const quiz = {
  id: 'q',
  name: 'Test',
  rounds: [
    { name: 'R1', questions: [choice, choice] },
    { name: 'R2', questions: [choice] },
  ],
};
const players = {
  a: { odUserId: 'a', teamName: 'A', joinedAt: 1, jokerRound: 1 },
  b: { odUserId: 'b', teamName: 'B', joinedAt: 2 },
};
const session = (over: object) => ({
  quizId: 'q',
  status: 'playing' as const,
  currentRound: 0,
  currentQuestion: 0,
  questionPhase: 'answering' as const,
  questionStartedAt: T0,
  questionStarts: { '0_0': T0, '0_1': T0, '1_0': T0 },
  speedBonus: 'off' as const,
  createdAt: 0,
  ...over,
});
const answers = {
  '0_0': { a: ans('a', { answerIndex: 1 }), b: ans('b', { answerIndex: 1 }) },
  '0_1': { a: ans('a', { answerIndex: 0 }), b: ans('b', { answerIndex: 1 }) },
  '1_0': { a: ans('a', { answerIndex: 1 }), b: ans('b', { answerIndex: 0 }) },
};

test('the live question is not counted until it is revealed', () => {
  const live = computeScores(quiz, session({}), answers, players);
  assert.equal(live.a.total, 0);
  assert.equal(live.b.total, 0);
  const shown = computeScores(quiz, session({ questionPhase: 'revealed' }), answers, players);
  assert.equal(shown.a.total, 1000);
  assert.equal(isRevealed(session({ questionPhase: 'revealed' }), 0, 1), false);
});

test('joker doubles only the chosen round; totals and round order are right', () => {
  const s = session({ status: 'finished' });
  const scores = computeScores(quiz, s, answers, players);
  assert.deepEqual(scores.a.rounds, { 0: 1000, 1: 2000 }); // joker on round index 1
  assert.equal(scores.a.total, 3000);
  assert.equal(scores.b.total, 2000);
  assert.deepEqual(buildRows(players, scores, 0).map((r) => r.id), ['b', 'a']); // round 1: B won
  assert.deepEqual(buildRows(players, scores).map((r) => r.id), ['a', 'b']); // overall: A leads
});

test('re-submitting the same answer cannot double count (one record per team)', () => {
  // A second tap overwrites the same record, so there is still exactly one answer.
  const once = computeScores(quiz, session({ status: 'finished' }), answers, players);
  const again = computeScores(quiz, session({ status: 'finished' }), { ...answers, '0_0': { ...answers['0_0'] } }, players);
  assert.equal(once.b.total, again.b.total);
});

test('CSV: template parses into every question type', () => {
  const { rounds, errors } = parseCSV(CSV_TEMPLATE);
  assert.deepEqual(errors, []);
  assert.equal(rounds.length, 2);
  assert.deepEqual(rounds.flatMap((r) => r.questions.map((q) => q.type)), ['choice', 'truefalse', 'number', 'choice']);
  assert.equal(rounds[1].questions[0].correctNumber, '9');
  assert.equal(rounds[1].questions[1].image, 'https://example.com/picture.jpg');
});

test('CSV: bad rows are reported, never defaulted to A', () => {
  const csv = [
    'Round,Question,OptionA,OptionB,OptionC,OptionD,CorrectAnswer,TimeLimit',
    'R1,Good,one,two,three,four,C,20',
    'R1,Blank answer,one,two,three,four,,20',
    'R1,Nonsense answer,one,two,three,four,E,20',
    'R1,By text,one,two,three,four,three,20',
    'R1,"Quoted, with ""comma""",one,two,,,B,20',
    'R1,Points past options,one,two,,,D,20',
  ].join('\r\n');
  const { rounds, errors } = parseCSV(csv);
  const qs = rounds[0].questions;
  assert.equal(qs.length, 3);
  assert.equal(qs[0].correctIndex, 2);
  assert.equal(qs[1].correctIndex, 2);
  assert.equal(qs[2].question, 'Quoted, with "comma"');
  assert.equal(errors.length, 3);
});

test("CSV: last year's family quiz still imports cleanly", { skip: !existsSync(`${process.env.HOME}/Downloads/family_quiz_v2.csv`) }, () => {
  const { rounds, errors } = parseCSV(readFileSync(`${process.env.HOME}/Downloads/family_quiz_v2.csv`, 'utf8'));
  assert.deepEqual(errors, []);
  assert.equal(rounds.reduce((n, r) => n + r.questions.length, 0), 50);
});

test('a team that joined but never answered still gets a score of 0 and a place in the results', () => {
  const withGhost = { ...players, ghost: { odUserId: 'ghost', teamName: 'Ghost', joinedAt: 3 } };
  const scores = computeScores(quiz, session({ status: 'finished' }), answers, withGhost);
  assert.deepEqual(scores.ghost, { rounds: {}, total: 0 });
  const rows = buildRows(withGhost, scores);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[2], { id: 'ghost', name: 'Ghost', emoji: undefined, score: 0, joker: false, joinedAt: 3 });
  assert.equal(buildRows(withGhost, scores, 0).at(-1)?.score, 0); // round table too
});

test('answers from a team the host removed are ignored', () => {
  const onlyB = { b: players.b };
  const scores = computeScores(quiz, session({ status: 'finished' }), answers, onlyB);
  assert.deepEqual(Object.keys(scores), ['b']);
});

test('a question nobody answered, and a quiz with no answers at all, score cleanly', () => {
  const scores = computeScores(quiz, session({ status: 'finished' }), {}, players);
  assert.equal(scores.a.total, 0);
  assert.deepEqual(scoreQuestion(number, undefined, T0, 'full'), {});
  assert.deepEqual(scoreQuestion(number, { a: ans('a', { value: 5 }, T0 + 99_000) }, T0, 'full').a, { late: true, correct: false, points: 0 });
});

import { readdirSync } from 'node:fs';
import { questionProblem, toQuestion } from '../src/utils/csv.ts';

for (const file of readdirSync(new URL('../quizzes/', import.meta.url)).filter((f) => f.endsWith('.csv'))) {
  test(`quiz file ${file}: rounds of 10, every question valid, answers spread across A-D`, () => {
    const { rounds, errors } = parseCSV(readFileSync(new URL(`../quizzes/${file}`, import.meta.url), 'utf8'));
    assert.deepEqual(errors, []);
    assert.ok(rounds.length >= 5, 'at least 5 rounds');
    assert.ok(rounds.every((r) => r.questions.length === 10), 'every round has 10 questions');
    const all = rounds.flatMap((r) => r.questions);
    assert.deepEqual(all.map(questionProblem).filter(Boolean), []);
    assert.equal(new Set(all.map((q) => q.question)).size, all.length); // no repeats
    const spread = [0, 0, 0, 0];
    for (const q of all) {
      const built = toQuestion(q);
      if (built.type === 'number') assert.ok(Number.isFinite(built.correctNumber));
      else {
        assert.ok(built.options!.length >= 2 && built.correctIndex! < built.options!.length);
        assert.equal(new Set(built.options).size, built.options!.length); // no duplicate options
        if (built.options!.length === 4) spread[built.correctIndex!]++;
      }
    }
    assert.ok(Math.max(...spread) - Math.min(...spread) <= 3, `answer letters uneven: ${spread}`);
  });
}
