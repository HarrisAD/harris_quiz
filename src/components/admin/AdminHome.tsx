import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createSession, saveQuiz, listQuizzes, deleteQuiz } from '../../firebase/database';
import { sampleQuiz } from '../../data/sample-quiz';
import { isFirebaseConfigured } from '../../firebase/config';
import type { Quiz } from '../../types';

const questionCount = (quiz: Quiz) => quiz.rounds.reduce((acc, r) => acc + (r.questions?.length || 0), 0);

export function AdminHome() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [quizzes, setQuizzes] = useState<Quiz[] | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    listQuizzes()
      .then(setQuizzes)
      .catch(() => {
        setQuizzes([]);
        setError('Could not load saved quizzes. Check the Firebase database rules.');
      });
  }, []);

  const host = async (quiz: Quiz, save = false) => {
    setBusy(true);
    setError('');
    try {
      if (save) await saveQuiz(quiz);
      const code = await createSession(quiz.id);
      navigate(`/admin/${code}`);
    } catch (err) {
      console.error('Failed to create game:', err);
      setError('Failed to create game. Check the Firebase database rules.');
      setBusy(false);
    }
  };

  const handleDelete = async (quiz: Quiz) => {
    if (!window.confirm(`Delete "${quiz.name}"? This cannot be undone.`)) return;
    try {
      await deleteQuiz(quiz.id);
      setQuizzes((list) => (list || []).filter((q) => q.id !== quiz.id));
    } catch {
      setError('Could not delete that quiz.');
    }
  };

  const saved = (quizzes || []).filter((q) => q.id !== sampleQuiz.id);

  return (
    <div className="min-h-screen bg-main flex items-center justify-center p-4">
      <div className="card p-8 max-w-md w-full">
        <h1 className="text-3xl font-bold text-gray-900 text-center mb-2">Host a Quiz</h1>
        <p className="text-gray-500 text-center mb-6">Pick a saved quiz or make a new one</p>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4">
            <p className="text-red-600 text-sm">{error}</p>
          </div>
        )}

        {!isFirebaseConfigured() && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
            <p className="text-yellow-800 text-sm">
              Firebase is not configured. Copy .env.local.example to .env.local, fill in the values and restart.
            </p>
          </div>
        )}

        <div className="bg-black/5 rounded-xl p-4 mb-4">
          <h3 className="font-semibold text-gray-900 mb-1">Create Your Own Quiz</h3>
          <p className="text-gray-600 text-sm mb-3">Type questions in or upload a CSV</p>
          <button
            onClick={() => navigate('/admin/create')}
            className="btn btn-go w-full"
          >
            Create New Quiz
          </button>
        </div>

        <h3 className="font-semibold text-gray-900 mb-2">Saved quizzes</h3>
        <div className="space-y-2 mb-4 max-h-72 overflow-y-auto">
          {quizzes === null && isFirebaseConfigured() && <p className="text-gray-400 text-sm">Loading...</p>}
          {quizzes !== null && saved.length === 0 && (
            <p className="text-gray-400 text-sm">None yet. Quizzes you create are kept here to host again.</p>
          )}
          {saved.map((quiz) => (
            <div key={quiz.id} className="bg-black/5 rounded-xl p-3 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-gray-900 truncate">{quiz.name}</p>
                <p className="text-gray-500 text-xs">
                  {quiz.rounds.length} rounds • {questionCount(quiz)} questions
                </p>
              </div>
              <button
                onClick={() => host(quiz)}
                disabled={busy}
                className="btn btn-accent py-2 px-4"
              >
                Host
              </button>
              <button
                onClick={() => handleDelete(quiz)}
                className="text-gray-400 hover:text-red-600 px-2 py-2"
                aria-label={`Delete ${quiz.name}`}
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="bg-black/5 rounded-xl p-3 mb-6 flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <p className="font-medium text-gray-900 truncate">{sampleQuiz.name}</p>
            <p className="text-gray-500 text-xs">
              Sample • {sampleQuiz.rounds.length} rounds • {questionCount(sampleQuiz)} questions
            </p>
          </div>
          <button
            onClick={() => host(sampleQuiz, true)}
            disabled={busy}
            className="btn btn-dark py-2 px-4"
          >
            Host
          </button>
        </div>

        <button onClick={() => navigate('/')} className="w-full text-gray-500 hover:text-gray-700 font-medium py-2">
          ← Back to Home
        </button>
      </div>
    </div>
  );
}
