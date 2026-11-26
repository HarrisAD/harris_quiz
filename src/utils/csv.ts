// CSV import for quizzes.
// Columns: Round,Question,OptionA,OptionB,OptionC,OptionD,CorrectAnswer,TimeLimit,Image
//  - Multiple choice: fill 2 to 4 options; CorrectAnswer is A-D or the option's exact text.
//  - True/false: OptionA=True, OptionB=False, leave C and D empty.
//  - Closest number wins: leave all four options empty; CorrectAnswer is the number.
// A row it cannot understand is reported, never guessed.

import type { Question } from '../types';

export type FormType = 'choice' | 'truefalse' | 'number';

export interface QuestionForm {
  question: string;
  type: FormType;
  options: string[]; // always 4 slots in the form
  correctIndex: number;
  correctNumber: string;
  timeLimit: number;
  image: string;
}

export interface RoundForm {
  name: string;
  questions: QuestionForm[];
}

export const emptyQuestion = (): QuestionForm => ({
  question: '',
  type: 'choice',
  options: ['', '', '', ''],
  correctIndex: 0,
  correctNumber: '',
  timeLimit: 30,
  image: '',
});

// Split CSV text into rows of fields. Handles quoted fields, "" escapes,
// commas and line breaks inside quotes, and Windows line endings.
function splitCSV(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field.trim());
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  row.push(field.trim());
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

export function parseCSV(content: string): { rounds: RoundForm[]; errors: string[] } {
  const rows = splitCSV(content);
  const errors: string[] = [];
  const roundsMap = new Map<string, QuestionForm[]>();
  const hasHeader = rows[0]?.[0]?.toLowerCase() === 'round';

  rows.forEach((parts, i) => {
    if (i === 0 && hasHeader) return;
    const rowNo = i + 1;
    if (parts.length < 7) {
      errors.push(`Row ${rowNo}: expected at least 7 columns, found ${parts.length}`);
      return;
    }
    const [roundName, question, a, b, c, d, correct, timeLimit, image] = parts;
    if (!question) {
      errors.push(`Row ${rowNo}: question is empty`);
      return;
    }

    const raw = [a, b, c, d];
    const filled = raw.filter((o) => o !== '');
    const base = { ...emptyQuestion(), question, timeLimit: parseInt(timeLimit) || 30, image: image || '' };
    let form: QuestionForm;

    if (filled.length === 0) {
      const n = Number(correct.replace(/,/g, ''));
      if (correct === '' || !Number.isFinite(n)) {
        errors.push(`Row ${rowNo}: no options given, so the answer must be a number (got "${correct}")`);
        return;
      }
      form = { ...base, type: 'number', correctNumber: String(n) };
    } else {
      if (filled.length < 2) {
        errors.push(`Row ${rowNo}: needs at least two options`);
        return;
      }
      if (raw.slice(0, filled.length).some((o) => o === '')) {
        errors.push(`Row ${rowNo}: options must be filled from A with no gaps`);
        return;
      }
      const letter = 'ABCD'.indexOf(correct.toUpperCase());
      const byText = filled.findIndex((o) => o.toLowerCase() === correct.toLowerCase());
      const correctIndex = correct.length === 1 && letter >= 0 ? letter : byText;
      if (correct === '' || correctIndex < 0 || correctIndex >= filled.length) {
        errors.push(`Row ${rowNo}: correct answer "${correct}" is not A-D or one of the options`);
        return;
      }
      const isTrueFalse =
        filled.length === 2 && filled[0].toLowerCase() === 'true' && filled[1].toLowerCase() === 'false';
      form = { ...base, type: isTrueFalse ? 'truefalse' : 'choice', options: raw, correctIndex };
    }

    const name = roundName || 'Round 1';
    if (!roundsMap.has(name)) roundsMap.set(name, []);
    roundsMap.get(name)!.push(form);
  });

  return {
    rounds: Array.from(roundsMap.entries()).map(([name, questions]) => ({ name, questions })),
    errors,
  };
}

export const CSV_TEMPLATE = `Round,Question,OptionA,OptionB,OptionC,OptionD,CorrectAnswer,TimeLimit,Image
Round 1: General Knowledge,What is the capital of France?,London,Paris,Berlin,Madrid,B,30,
Round 1: General Knowledge,A spider has eight legs.,True,False,,,True,20,
Round 2: Christmas,How many reindeer pull Santa's sleigh (including Rudolph)?,,,,,9,30,
Round 2: Christmas,Which film is this?,Elf,Home Alone,The Grinch,Die Hard,A,30,https://example.com/picture.jpg`;

const filledOptions = (q: QuestionForm) => q.options.map((o) => o.trim()).filter((o) => o !== '');

// Why a question cannot be saved, or null if it is fine
export function questionProblem(q: QuestionForm): string | null {
  if (!q.question.trim()) return 'is empty';
  if (q.type === 'number') {
    return q.correctNumber.trim() === '' || !Number.isFinite(Number(q.correctNumber)) ? 'needs a number as its answer' : null;
  }
  if (q.type === 'truefalse') return null;
  const filled = filledOptions(q);
  if (filled.length < 2) return 'needs at least two options';
  if (q.options.slice(0, filled.length).some((o) => !o.trim())) return 'has a gap in its options (fill from A)';
  if (q.correctIndex >= filled.length) return 'has an empty option marked as correct';
  return null;
}

export function toQuestion(q: QuestionForm): Question {
  const base: Question = { question: q.question.trim(), timeLimit: q.timeLimit };
  if (q.image.trim()) base.image = q.image.trim();
  if (q.type === 'number') return { ...base, type: 'number', correctNumber: Number(q.correctNumber) };
  if (q.type === 'truefalse') return { ...base, type: 'choice', options: ['True', 'False'], correctIndex: Math.min(q.correctIndex, 1) };
  return { ...base, type: 'choice', options: filledOptions(q), correctIndex: q.correctIndex };
}
