// Christmas theme: on automatically from 22 Nov to 5 Jan.
// Force it either way with ?theme=christmas or ?theme=classic in the URL.
export function isChristmas(now = new Date()): boolean {
  const forced = /[?&]theme=(christmas|classic)/.exec(window.location.href)?.[1];
  if (forced) return forced === 'christmas';
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return m === 12 || (m === 11 && d >= 22) || (m === 1 && d <= 5);
}

export const TEAM_EMOJIS = [
  '🎅', '🤶', '🦌', '⛄', '🎄', '🎁', '🔔', '⭐',
  '🧝', '🍪', '🧦', '🕯️', '🐧', '🦊', '🦁', '🚀',
];

export const appName = () => (isChristmas() ? 'Harris Christmas Quiz' : 'Harris Quiz');
