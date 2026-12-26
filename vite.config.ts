import { defineConfig } from 'vite';

// Relative addresses, so the built game runs from any folder (GitHub Pages serves it under /game-tribes/).
// Three.js is most of the one script; the page needs all of it before the menu can be drawn.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1000 } });
