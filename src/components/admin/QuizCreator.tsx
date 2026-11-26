import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { saveQuiz, createSession } from '../../firebase/database';
import { parseCSV, emptyQuestion, questionProblem, toQuestion, CSV_TEMPLATE } from '../../utils/csv';
import type { FormType, QuestionForm, RoundForm } from '../../utils/csv';
import type { Quiz } from '../../types';

const emptyRound = (): RoundForm => ({ name: '', questions: [emptyQuestion()] });
const LABELS = ['A', 'B', 'C', 'D'];
const TYPE_LABEL: Record<FormType, string> = {
  choice: 'Multiple choice',
  truefalse: 'True / False',
  number: 'Closest number',
};

export function QuizCreator() {
  const navigate = useNavigate();
  const [quizName, setQuizName] = useState('');
  const [rounds, setRounds] = useState<RoundForm[]>([emptyRound()]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [questionIdx, setQuestionIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentRound = rounds[roundIdx];
  const currentQuestion = currentRound?.questions[questionIdx];

  const updateRound = (patch: (round: RoundForm) => RoundForm) =>
    setRounds((all) => all.map((r, i) => (i === roundIdx ? patch(r) : r)));

  const updateQuestion = (patch: Partial<QuestionForm>) =>
    updateRound((r) => ({
      ...r,
      questions: r.questions.map((q, i) => (i === questionIdx ? { ...q, ...patch } : q)),
    }));

  const handleCSVUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const { rounds: parsed, errors } = parseCSV(String(e.target?.result || ''));
      setCsvErrors(errors);
      if (parsed.length === 0) {
        setError('No valid questions found in that CSV');
        return;
      }
      setRounds(parsed);
      setRoundIdx(0);
      setQuestionIdx(0);
      setError('');
      if (!quizName.trim()) setQuizName(file.name.replace(/\.csv$/i, '').replace(/[_-]+/g, ' '));
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quiz_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const addQuestion = () => {
    updateRound((r) => ({ ...r, questions: [...r.questions, emptyQuestion()] }));
    setQuestionIdx(currentRound.questions.length);
  };

  const removeQuestion = (index: number) => {
    if (currentRound.questions.length <= 1) return;
    updateRound((r) => ({ ...r, questions: r.questions.filter((_, i) => i !== index) }));
    setQuestionIdx((i) => Math.min(i > index ? i - 1 : i, currentRound.questions.length - 2));
  };

  const addRound = () => {
    setRounds((all) => [...all, emptyRound()]);
    setRoundIdx(rounds.length);
    setQuestionIdx(0);
  };

  const removeRound = (index: number) => {
    if (rounds.length <= 1) return;
    setRounds((all) => all.filter((_, i) => i !== index));
    setRoundIdx((i) => Math.min(i > index ? i - 1 : i, rounds.length - 2));
    setQuestionIdx(0);
  };

  const validateQuiz = (): string | null => {
    if (!quizName.trim()) return 'Please enter a quiz name';
    for (let r = 0; r < rounds.length; r++) {
      if (!rounds[r].name.trim()) return `Round ${r + 1} needs a name`;
      for (let q = 0; q < rounds[r].questions.length; q++) {
        const problem = questionProblem(rounds[r].questions[q]);
        if (problem) return `Round ${r + 1}, Question ${q + 1} ${problem}`;
      }
    }
    return null;
  };

  const handleSaveAndStart = async () => {
    const validationError = validateQuiz();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const quiz: Quiz = {
        id: `quiz_${Date.now()}`,
        name: quizName.trim(),
        rounds: rounds.map((r) => ({ name: r.name.trim(), questions: r.questions.map(toQuestion) })),
      };
      await saveQuiz(quiz);
      const sessionCode = await createSession(quiz.id);
      navigate(`/admin/${sessionCode}`);
    } catch (err) {
      console.error('Failed to save quiz:', err);
      setError('Failed to save quiz. Check the Firebase database rules and try again.');
      setSaving(false);
    }
  };

  const totalQuestions = rounds.reduce((acc, r) => acc + r.questions.length, 0);
  const inputClass = 'border-2 border-gray-300 rounded-xl bg-white focus:border-amber-500 focus:outline-none';

  return (
    <div className="min-h-screen bg-main p-4 pt-10">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button onClick={() => navigate('/admin')} className="text-white/80 hover:text-white">
            ← Back
          </button>
          <h1 className="text-2xl font-bold text-white">Create Quiz</h1>
          <div className="w-16" />
        </div>

        <div className="card p-6 mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">Quiz Name</label>
          <input
            type="text"
            value={quizName}
            onChange={(e) => setQuizName(e.target.value)}
            placeholder="Christmas Quiz 2026"
            className={`w-full px-4 py-3 text-xl ${inputClass}`}
          />
          <p className="text-gray-500 text-sm mt-2">
            {rounds.length} round{rounds.length !== 1 ? 's' : ''} • {totalQuestions} question
            {totalQuestions !== 1 ? 's' : ''} • saved so you can host it again later
          </p>
        </div>

        <div className="bg-blue-50 border-2 border-dashed border-blue-300 rounded-2xl p-6 mb-6">
          <div className="text-center">
            <h3 className="font-semibold text-blue-800 mb-2">Bulk Upload Questions</h3>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={downloadTemplate}
                className="px-4 py-2 bg-blue-100 text-blue-700 rounded-lg hover:bg-blue-200 transition-colors"
              >
                Download Template
              </button>
              <label className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors cursor-pointer">
                Upload CSV
                <input ref={fileInputRef} type="file" accept=".csv" onChange={handleCSVUpload} className="hidden" />
              </label>
            </div>
            <p className="text-blue-500 text-xs mt-3">
              Columns: Round, Question, OptionA-D, CorrectAnswer (A-D or the option text), TimeLimit, Image (optional).
              Leave C and D empty for true/false. Leave all options empty and put a number as the answer for "closest
              number wins".
            </p>
          </div>
          {csvErrors.length > 0 && (
            <div className="mt-4 bg-yellow-50 border border-yellow-300 rounded-lg p-3 text-left">
              <p className="text-yellow-800 font-semibold text-sm mb-1">
                {csvErrors.length} row{csvErrors.length !== 1 ? 's were' : ' was'} skipped:
              </p>
              <ul className="text-yellow-800 text-sm list-disc list-inside">
                {csvErrors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
          {rounds.map((_, index) => (
            <button
              key={index}
              onClick={() => {
                setRoundIdx(index);
                setQuestionIdx(0);
              }}
              className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
                roundIdx === index ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'bg-white/20 text-white hover:bg-white/30'
              }`}
            >
              Round {index + 1}
              {rounds.length > 1 && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    removeRound(index);
                  }}
                  className="ml-2 text-red-400 hover:text-red-600"
                >
                  ×
                </span>
              )}
            </button>
          ))}
          <button
            onClick={addRound}
            className="px-4 py-2 rounded-lg font-medium bg-green-500/20 text-green-100 hover:bg-green-500/30 whitespace-nowrap"
          >
            + Add Round
          </button>
        </div>

        <div className="card p-6 mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">Round Name</label>
          <input
            type="text"
            value={currentRound?.name || ''}
            onChange={(e) => updateRound((r) => ({ ...r, name: e.target.value }))}
            placeholder="Round 1: General Knowledge"
            className={`w-full px-4 py-2 mb-4 ${inputClass}`}
          />

          <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
            {currentRound?.questions.map((q, index) => (
              <button
                key={index}
                onClick={() => setQuestionIdx(index)}
                className={`px-3 py-1 rounded font-medium text-sm whitespace-nowrap transition-colors ${
                  questionIdx === index
                    ? 'bg-gray-900 text-white'
                    : questionProblem(q)
                    ? 'bg-yellow-100 text-yellow-800 hover:bg-yellow-200'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                Q{index + 1}
                {currentRound.questions.length > 1 && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      removeQuestion(index);
                    }}
                    className="ml-1 text-red-400 hover:text-red-600"
                  >
                    ×
                  </span>
                )}
              </button>
            ))}
            <button
              onClick={addQuestion}
              className="px-3 py-1 rounded font-medium text-sm bg-green-100 text-green-700 hover:bg-green-200 whitespace-nowrap"
            >
              + Add
            </button>
          </div>

          {currentQuestion && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(TYPE_LABEL) as FormType[]).map((type) => (
                  <button
                    key={type}
                    onClick={() => updateQuestion({ type, correctIndex: type === 'truefalse' ? Math.min(currentQuestion.correctIndex, 1) : currentQuestion.correctIndex })}
                    className={`px-3 py-2 rounded-lg text-sm font-medium ${
                      currentQuestion.type === type ? 'bg-gray-900 text-white' : 'bg-black/5 text-gray-700 hover:bg-black/10'
                    }`}
                  >
                    {TYPE_LABEL[type]}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Question</label>
                <textarea
                  value={currentQuestion.question}
                  onChange={(e) => updateQuestion({ question: e.target.value })}
                  placeholder="What is the capital of France?"
                  rows={2}
                  className={`w-full px-4 py-2 resize-none ${inputClass}`}
                />
              </div>

              {currentQuestion.type === 'choice' && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {LABELS.map((label, index) => (
                      <div key={label} className="flex items-center gap-2">
                        <button
                          onClick={() => updateQuestion({ correctIndex: index })}
                          className={`w-10 h-10 shrink-0 rounded-full font-bold flex items-center justify-center transition-colors ${
                            currentQuestion.correctIndex === index
                              ? 'bg-green-500 text-white'
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                        >
                          {label}
                        </button>
                        <input
                          type="text"
                          value={currentQuestion.options[index]}
                          onChange={(e) =>
                            updateQuestion({ options: currentQuestion.options.map((o, i) => (i === index ? e.target.value : o)) })
                          }
                          placeholder={`Option ${label}${index > 1 ? ' (optional)' : ''}`}
                          className={`flex-1 px-3 py-2 ${inputClass}`}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="text-sm text-gray-500">
                    Click a letter to mark the correct answer (currently {LABELS[currentQuestion.correctIndex]}).
                  </p>
                </>
              )}

              {currentQuestion.type === 'truefalse' && (
                <div className="flex gap-3">
                  {['True', 'False'].map((label, index) => (
                    <button
                      key={label}
                      onClick={() => updateQuestion({ correctIndex: index })}
                      className={`flex-1 py-3 rounded-lg font-semibold ${
                        Math.min(currentQuestion.correctIndex, 1) === index
                          ? 'bg-green-500 text-white'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {label} {Math.min(currentQuestion.correctIndex, 1) === index ? '✓' : ''}
                    </button>
                  ))}
                </div>
              )}

              {currentQuestion.type === 'number' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Correct number</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={currentQuestion.correctNumber}
                    onChange={(e) => updateQuestion({ correctNumber: e.target.value })}
                    placeholder="e.g. 1966"
                    className={`w-40 px-3 py-2 ${inputClass}`}
                  />
                  <p className="text-sm text-gray-500 mt-1">
                    Teams type a guess. The closest scores 1,000, with 500 extra for spot on.
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Time limit (seconds)</label>
                  <input
                    type="number"
                    value={currentQuestion.timeLimit}
                    onChange={(e) => updateQuestion({ timeLimit: Math.max(5, parseInt(e.target.value) || 30) })}
                    min={5}
                    max={120}
                    className={`w-24 px-3 py-2 ${inputClass}`}
                  />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Picture link (optional)</label>
                  <input
                    type="url"
                    value={currentQuestion.image}
                    onChange={(e) => updateQuestion({ image: e.target.value })}
                    placeholder="https://..."
                    className={`w-full px-3 py-2 ${inputClass}`}
                  />
                </div>
              </div>
              {currentQuestion.image.trim() && (
                <img src={currentQuestion.image} alt="" className="max-h-40 rounded-lg" />
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="bg-red-100 border border-red-400 rounded-lg p-4 mb-6">
            <p className="text-red-700">{error}</p>
          </div>
        )}

        <button
          onClick={handleSaveAndStart}
          disabled={saving}
          className="btn btn-go w-full text-2xl py-4"
        >
          {saving ? 'Creating...' : 'Save & Start Game'}
        </button>
      </div>
    </div>
  );
}
