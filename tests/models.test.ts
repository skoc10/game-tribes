import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildingModel, rubbleModel, siteModel } from '../src/gfx/buildings';
import { denShape, relicHeart, relicShape, treeShape } from '../src/gfx/nature';
import { figure, loadModel, toolModel } from '../src/gfx/people';
import { BUILDINGS, RACES, UNITS } from '../src/sim/data';
import type { RaceId } from '../src/sim/types';

const races = Object.keys(RACES) as RaceId[], types = Object.keys(BUILDINGS), classes = [...new Set(Object.values(UNITS).map((u) => u.cls))];
// The budgets sit just above today's models (measured), so a detail that makes 200 soldiers too heavy to draw is noticed.
const triangles = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
/** Two models are the same picture only if every vertex and every colour agrees. */
const print = (g: THREE.BufferGeometry): string => ['position', 'color'].map((k) => { let h = 0; for (const v of g.getAttribute(k).array) h = (Math.imul(h, 31) + Math.round(v * 1000)) | 0; return h; }).join();

/** Solid, coloured and made of real numbers: a single NaN makes a whole model vanish on screen. */
function sound(g: THREE.BufferGeometry, what: string): void {
  expect(triangles(g), what).toBeGreaterThan(3);
  const n = g.getAttribute('position').count;
  for (const k of ['position', 'normal', 'color', 'aFx']) {
    const a = g.getAttribute(k);
    expect(a?.count, `${what} ${k}`).toBe(n);
    expect((a.array as Float32Array).every(Number.isFinite), `${what} ${k} is finite`).toBe(true);
  }
}

describe('models', () => {
  it('builds every building for every people and age, inside its own plot and distinct from the others', () => {
    for (const race of races) for (const age of [1, 2]) {
      const seen = new Set<string>();
      for (const type of types) {
        const m = buildingModel(type, race, age, 0x4c8dff), what = `${race} ${type} ${age}`, half = BUILDINGS[type].size / 2;
        sound(m.main, what); sound(m.near, `${what} details`);
        m.main.computeBoundingBox();
        const b = m.main.boundingBox!;
        // Roofs, flags and crowns may lean over the edge, walls may not wander off onto the neighbour's land.
        for (const v of [-b.min.x, b.max.x, -b.min.z, b.max.z]) expect(v, `${what} stays on its plot`).toBeLessThan(half + 0.75);
        expect(m.height, what).toBeGreaterThan(0.3);
        expect(triangles(m.main), `${what} triangle budget`).toBeLessThan(6000);
        seen.add(print(m.main));
      }
      expect(seen.size, `${race} buildings differ`).toBe(types.length);
    }
    for (const type of types) expect(new Set(races.map((r) => print(buildingModel(type, r, 1, 0x4c8dff).main))).size, `${type} differs between peoples`).toBe(races.length);
  });

  it('makes the second age look different, and shows the owner in the model itself', () => {
    for (const race of races) {
      expect(print(buildingModel('towncenter', race, 1, 0x4c8dff).main)).not.toBe(print(buildingModel('towncenter', race, 2, 0x4c8dff).main));
      for (const type of types) expect(print(buildingModel(type, race, 1, 0x4c8dff).main), `${race} ${type} shows its owner`).not.toBe(print(buildingModel(type, race, 1, 0xe5533d).main));
    }
  });

  it('builds the parts of every villager, soldier, rider, hero and beast', () => {
    for (const cls of classes) {
      const looks = new Set<string>();
      for (const race of races) {
        const f = figure(race, cls), parts = Object.entries(f).filter(([, g]) => g) as [string, THREE.BufferGeometry][];
        for (const [part, g] of parts) sound(g, `${race} ${cls} ${part}`);
        for (const need of cls === 'beast' ? ['hbody', 'hhead', 'hleg'] : ['torso', 'head', 'arm', 'leg']) expect(f[need as keyof typeof f], `${race} ${cls} ${need}`).toBeTruthy();
        if (cls === 'cavalry') expect(f.hbody, `${race} rider has a horse`).toBeTruthy();
        expect(parts.reduce((n, [, g]) => n + triangles(g), 0), `${race} ${cls} triangle budget`).toBeLessThan(f.hbody ? 4200 : 3500);
        looks.add(parts.map(([, g]) => print(g)).join());
      }
      if (cls !== 'beast') expect(looks.size, `${cls} differs between peoples`).toBe(races.length);
    }
  });

  it('builds the land: trees, ruins, dens, building sites, rubble, tools and loads', () => {
    for (const k of ['oak', 'pine', 'birch', 'amber', 'elder'] as const) for (let seed = 0; seed < 3; seed++) sound(treeShape(k, seed), `${k} ${seed}`);
    sound(relicShape(), 'relic'); sound(relicHeart(), 'relic heart'); sound(denShape(1), 'den');
    for (const type of types) {
      const n = BUILDINGS[type].size, m = siteModel(n, 1.2, 0x4c8dff);
      sound(m.pegs, `${type} pegs`); sound(m.scaffold, `${type} scaffold`); sound(m.pile, `${type} pile`); sound(rubbleModel(n), `${type} rubble`);
    }
    for (const t of ['axe', 'pick', 'hammer', 'scythe', 'basket'] as const) sound(toolModel(t), t);
    for (const l of ['wood', 'crystal', 'food'] as const) sound(loadModel(l), l);
  });
});
