// /egg/ — River's Block Dungeon, a hidden game you open by searching the secret word (see
// src/egg-word.js). Anyone signed in can play. Screen time counts here like everywhere else,
// and when the lock screen comes up the game stops for good (unlocking reloads the page).
import '../egg/egg.css';
import { initAuth, currentUser } from '../auth.js';
import { screenTimeStatus } from '../screen-time.js';
import { mountGame } from '../egg/game.js';

async function start() {
  const root = document.getElementById('app');
  await initAuth();
  // The server already sends signed-out visitors to the log-in page; this covers a session
  // that ran out while the page was cached or open.
  if (!currentUser()) { location.replace('/'); return; }
  // A kid whose Mosaic time is used up sees only the lock screen, never the game.
  if (screenTimeStatus()?.locked) return;
  if (screenTimeStatus()) root.classList.add('has-timer');
  let game = null;
  window.addEventListener('mosaic:lockscreen', () => { game?.stop(); root.hidden = true; root.style.display = 'none'; }, { once: true });
  game = mountGame(root);
}
start();
