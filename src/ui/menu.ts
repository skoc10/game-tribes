import { CFG } from '../sim/data';
import { createGame } from '../sim/state';
import { step } from '../sim/step';
import type { Difficulty, GameOptions, Personality, PlayerSetup, RaceId } from '../sim/types';
import { faceShot } from '../gfx/portrait';
import { HEX, World, type Scene } from '../gfx/world';
import { PEOPLE, TEMPER } from '../game/lore';
import type { Sound } from '../game/sound';
import { node, prefs } from './dom';
import { CSS } from './hud';
import { emblem, icon } from './icons';
import { savedQuality } from './shell';

/** The two AI neighbours: the classic pair where possible, never the player's own people twice. */
export function opponents(race: RaceId): PlayerSetup[] {
  const pool: [RaceId, Personality][] = [['sancak', 'trader'], ['kul', 'expander'], ['tasocak', 'trader'], ['yaprak', 'expander']], others = pool.filter(([r]) => r !== race);
  return (['trader', 'expander'] as Personality[]).map((t) => { const [r, personality] = others.find(([, p]) => p === t)!; return { race: r, isAI: true, personality, name: `${PEOPLE[r].title} (${TEMPER[personality]})` }; });
}

const HELP = 'Köylülerin kendiliğinden işe gider ve danışmanın sana sorular sorar.';
const LEVEL: Record<Difficulty, string> = {
  cirak: `Komşular ağır gelişir, orduları küçük kalır, taktik değiştirmekte yavaştır. ${HELP}`, kasif: `Komşular orta hızda gelişir, düzen kurar ve kuşatma yapar. ${HELP}`, komutan: 'Komşular tam hızda oynar, düzenini çabuk değiştirir ve iki yandan vurabilir. Yardım yok, planlarken oyun durmaz.',
};

/** The first screen: a living valley behind the choice of people and difficulty. */
export class Menu {
  private el: HTMLElement;
  private world: World;
  private raf = 0;
  private race: RaceId = prefs.get('race', 'sancak');
  private level: Difficulty = prefs.get('level', 'cirak');

  constructor(host: HTMLElement, sound: Sound, start: (o: GameOptions) => void) {
    const s = createGame({ seed: 77, difficulty: 'komutan', peaceSeconds: 9999, players: (['sancak', 'tasocak', 'kul'] as RaceId[]).map((race) => ({ race, isAI: true })) });
    for (let i = 0; i < 1500; i++) step(s);
    const w = this.world = new World(host, s, 0, () => {}); w.reveal = true; w.over.canvas.style.display = 'none';
    const q = savedQuality(); w.stage.setQuality(q === 'auto' ? 'medium' : q);
    for (const f of s.fog) { f.visible.fill(1); f.explored.fill(1); }
    const none: Scene = { me: 0, units: new Set(), building: 0, hover: null, placing: null, drag: null, plan: null, bars: false, paused: false, verdict: null, nameOf: () => '' }, home = s.bases[0];
    let acc = 0, last = performance.now();
    const loop = (): void => {
      this.raf = requestAnimationFrame(loop);
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      acc += dt; while (acc >= 0.1) { step(s); for (const f of s.fog) { f.visible.fill(1); f.explored.fill(1); } w.feel(); acc -= 0.1; }
      const t = now / 1000, a = w.stage.want; a.yaw = Math.sin(t * 0.03) * 0.5 + 0.2; a.dist = 11.5 + Math.sin(t * 0.05) * 2; a.x = home.x - 2.6 * Math.cos(a.yaw); a.z = home.y + 1 + 2.6 * Math.sin(a.yaw);
      w.frame(dt, acc / 0.1, none); sound.music(false);
    };
    Object.assign(w.stage.at, { x: home.x - 2.6, z: home.y + 1, dist: 15 });
    this.el = node('menu', host.parentElement!);
    this.draw();
    this.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-pick]'); if (!b) return;
      sound.wake(); sound.play('click');
      const [k, v] = b.dataset.pick!.split(':');
      if (k === 'race') { this.race = v as RaceId; prefs.set('race', v); this.draw(); }
      if (k === 'level') { this.level = v as Difficulty; prefs.set('level', v); this.draw(); }
      if (k === 'go') {
        const players: PlayerSetup[] = [{ race: this.race, isAI: false, name: `Sen (${PEOPLE[this.race].title})` }, ...opponents(this.race)];
        // A different corner each match, so no start position is always the player's.
        start({ seed: Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 1e9), seatOffset: Math.floor(Math.random() * players.length), difficulty: this.level, players });
      }
    });
    loop();
  }

  private draw(): void {
    const p = PEOPLE[this.race], foes = opponents(this.race), held = (document.activeElement as HTMLElement | null)?.dataset.pick;
    this.el.innerHTML = `<div class="inner"><h1>Boylar<span>Kadim Miras</span></h1><p class="lead">Halkını seç, üssünü kur, komşularınla anlaş ya da savaş. Kadim Harabe'yi ${CFG.relic.holdToWin / 60} dakika elinde tutan kazanır.</p>
      <div class="folk" role="group" aria-label="Halk">${(Object.keys(PEOPLE) as RaceId[]).map((r) => `<button class="${r === this.race ? 'on' : ''}" aria-pressed="${r === this.race}" data-pick="race:${r}"><img src="${faceShot(r, 'hero', HEX[0])}" alt=""><b>${PEOPLE[r].title}</b><small>${PEOPLE[r].leader}</small></button>`).join('')}</div>
      <div class="about"><h3>${emblem(this.race, CSS[0], 34)} ${p.title}${p.note ? ` <span class="tag">${p.note}</span>` : ''}</h3><p>${p.text}${p.note ? ' Özel birimi ve binası henüz yok; dengesi ölçülmedi.' : ''}</p><ul>${p.perks.map(([i, t]) => `<li>${icon(i, 20)}${t}</li>`).join('')}</ul><small>Komşuların: ${foes.map((f) => f.name).join(' ve ')}</small></div>
      <div class="level"><div class="seg small" role="group" aria-label="Zorluk">${(Object.keys(LEVEL) as Difficulty[]).map((d) => `<button class="${d === this.level ? 'on' : ''}" aria-pressed="${d === this.level}" data-pick="level:${d}">${CFG.difficulty[d].name}</button>`).join('')}</div><p>${LEVEL[this.level]} Barış ${CFG.difficulty[this.level].peaceSeconds / 60} dakika sürer.</p></div>
      <div class="start"><button class="go" data-pick="go">${icon('flag', 26)} Oyuna başla</button><small>Fare ve klavye ile oynanır. Tuşlar oyundaki Ayarlar ekranında.</small></div></div>`;
    if (held) this.el.querySelector<HTMLElement>(`[data-pick="${held}"]`)?.focus();
  }
  dispose(): void { cancelAnimationFrame(this.raf); this.el.remove(); this.world.dispose(); }
}
