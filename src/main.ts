import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-ext-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-ext-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-ext-700.css';
import '@fontsource/alegreya-sc/latin-700.css';
import '@fontsource/alegreya-sc/latin-ext-700.css';
import './ui/style.css';
import { Match } from './game/match';
import { Sound } from './game/sound';
import type { GameOptions } from './sim/types';
import { Menu } from './ui/menu';
import { node } from './ui/dom';

const host = document.getElementById('game')!, sound = new Sound();
let now: { dispose(): void } | null = null, busy = false;

/** Swaps one screen for another behind a short curtain, since building a valley takes a moment. */
function show(text: string, make: () => { dispose(): void }): void {
  // One screen at a time, however often the button was pressed.
  if (busy) return;
  busy = true;
  const veil = node('loading'); veil.textContent = text;
  // Two frames, so the curtain is really on screen before the work starts.
  requestAnimationFrame(() => setTimeout(() => {
    now?.dispose(); now = null; busy = false;
    try { now = make(); } catch (e) {
      console.error(e);
      veil.textContent = 'Oyun açılamadı. Tarayıcın 3B çizimi (WebGL 2) desteklemiyor olabilir; güncel bir tarayıcıda yeniden dene.'; return;
    }
    // Exposed for debugging and automated checks.
    if (import.meta.env.DEV) (window as unknown as { __game: unknown }).__game = now;
    setTimeout(() => { veil.classList.add('gone'); setTimeout(() => veil.remove(), 600); }, 80);
  }, 30));
}
const menu = (): void => show('Boylar', () => new Menu(host, sound, play));
const play = (o: GameOptions): void => show('Harita hazırlanıyor…', () => new Match(host, o, sound, (again) => (again ? play(again) : menu())));
void document.fonts.ready.then(menu);
