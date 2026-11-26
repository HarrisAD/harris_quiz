# Harris Quiz

A realtime family quiz. One screen hosts (the TV), everyone else joins on a phone by scanning a QR code.

React + Vite + TypeScript, Firebase Realtime Database, deployed to GitHub Pages on every push to `main`.

## Run it

```bash
npm install
npm run dev      # local
npm test         # scoring and CSV checks
npm run build
```

Firebase settings live in `.env.local` (see `.env.local.example`). The GitHub deploy reads the same values from repository secrets.

## Firebase rules

The app has no login, so the database rules must allow it in. Test-mode rules expire after 30 days, which is what broke it in January 2026. Use these (Realtime Database, Rules tab):

```json
{
  "rules": {
    "quizzes":  { ".read": true, "$id": { ".write": true } },
    "sessions": { "$code": { ".read": true, ".write": true } },
    "players":  { "$code": { ".read": true, ".write": true } },
    "answers":  { "$code": { ".read": true, ".write": true } }
  }
}
```

## How it works

- **Scores are never stored.** They are worked out from the answers each time (`src/utils/scoring.ts`), and a question only counts once its answer is revealed.
- **Timing uses Firebase's clock**, not each phone's.
- **Question types:** multiple choice (2 to 4 options), true/false, closest number wins, and any question can carry a picture link.
- **Speed bonus** is a host setting in the lobby: off, light (+200) or full (+500).
- **Joker:** each team can double one round, played on their phone before the round's first question.
- **Finale:** the host reveals the final standings from last place up.
- **Christmas theme** switches on from 22 Nov to 5 Jan. Force it with `?theme=christmas` or `?theme=classic`.

## CSV format

`Round,Question,OptionA,OptionB,OptionC,OptionD,CorrectAnswer,TimeLimit,Image`

- CorrectAnswer is `A`-`D` or the exact text of an option.
- True/false: `True,False` in A and B, leave C and D empty.
- Closest number: leave all four options empty and put the number in CorrectAnswer.
- Rows that cannot be read are listed and skipped, never guessed.

## Quiz files

The quizzes in `quizzes/*.csv` are the source for the saved quizzes of the same name. Edit a file, then run `npm run publish-quizzes` to replace the saved copy (it refuses to publish a file with any bad row). These files contain the answers, so do not read them if you want to play.

## Things that are deliberately handled

- A team that joins and never answers scores 0 and still appears in the results. The host can remove any team at any point from the Teams button.
- Joining with a name that is already in the game offers to carry on as that team, instead of creating a second one.
- The screen is kept awake while the quiz is open, and a device that wakes from sleep reconnects straight away.
- The question stays hidden on the host screen until the clock starts.
