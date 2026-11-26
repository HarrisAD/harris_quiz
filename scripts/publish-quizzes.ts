// Publish every quizzes/*.csv to the Firebase quiz library.
// Run with: npm run publish-quizzes
// The CSV file is the source of truth: edit it, run this, and the saved
// quiz is replaced (its id comes from the file name, so nothing duplicates).
import { readFileSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { parseCSV, questionProblem, toQuestion } from '../src/utils/csv.ts';

const root = join(import.meta.dirname, '..');
const env = readFileSync(join(root, '.env.local'), 'utf8');
const dbUrl = /^VITE_FIREBASE_DATABASE_URL=(.+)$/m.exec(env)?.[1].trim().replace(/^"|"$/g, '');
if (!dbUrl) throw new Error('VITE_FIREBASE_DATABASE_URL is missing from .env.local');

const titleCase = (slug: string) => slug.replace(/-/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());

let failed = false;
for (const file of readdirSync(join(root, 'quizzes')).filter((f) => f.endsWith('.csv'))) {
  const slug = basename(file, '.csv');
  const { rounds, errors } = parseCSV(readFileSync(join(root, 'quizzes', file), 'utf8'));
  rounds.forEach((r, ri) =>
    r.questions.forEach((q, qi) => {
      const problem = questionProblem(q);
      if (problem) errors.push(`Round ${ri + 1}, question ${qi + 1} ${problem}`);
    })
  );
  if (errors.length > 0) {
    console.error(`✖ ${file} NOT published:\n  ${errors.join('\n  ')}`);
    failed = true;
    continue;
  }

  const quiz = {
    id: `quiz_${slug.replace(/-/g, '_')}`,
    name: titleCase(slug),
    rounds: rounds.map((r) => ({ name: r.name, questions: r.questions.map(toQuestion) })),
  };
  const res = await fetch(`${dbUrl}/quizzes/${quiz.id}.json`, { method: 'PUT', body: JSON.stringify(quiz) });
  if (!res.ok) {
    console.error(`✖ ${file}: Firebase said ${res.status} ${await res.text()}`);
    failed = true;
    continue;
  }
  const count = quiz.rounds.reduce((n, r) => n + r.questions.length, 0);
  console.log(`✔ ${quiz.name}: ${quiz.rounds.length} rounds, ${count} questions`);
}
process.exit(failed ? 1 : 0);
