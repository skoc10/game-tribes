import * as THREE from 'three';

/** Values every material in the world shares. One change here reaches all of them. */
export const shared = {
  uTime: { value: 0 },
  /** Fog of war: red = in sight now, green = ever seen. One texel per tile, smoothed. */
  uFow: { value: null as THREE.Texture | null },
  uMap: { value: 64 },
  /** 0 in the bright morning of peace, 1 in the long evening light of war. */
  uDusk: { value: 0 },
};

const NOISE = /* glsl */`
  float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
  }`;

/**
 * What the player does not see right now is dimmed and drained of colour; what was never seen lies
 * under slow drifting mist. The mist depends only on the spot on the map, so things standing in it
 * blend into it instead of showing as dark shapes.
 */
const SHROUD = /* glsl */`
  uniform sampler2D uFow; uniform float uTime; uniform float uMap;
  varying vec3 vWorld;
  ${NOISE}
  vec3 shroud(vec3 c) {
    vec2 f = texture2D(uFow, vWorld.xz / uMap).rg;
    float drift = wNoise(vWorld.xz * 0.35 + vec2(uTime * 0.09, uTime * 0.05)) * 0.6 + wNoise(vWorld.xz * 0.9 - uTime * 0.07) * 0.4;
    float known = smoothstep(0.22, 0.8, f.g + (drift - 0.5) * 0.35);
    float seen = smoothstep(0.1, 0.9, f.r);
    float grey = dot(c, vec3(0.3, 0.59, 0.11));
    vec3 dim = mix(c, vec3(grey) * vec3(0.78, 0.88, 1.05), 0.55) * 0.42;
    vec3 mist = mix(vec3(0.030, 0.042, 0.060), vec3(0.105, 0.130, 0.165), drift);
    return mix(mist, mix(dim, c, seen), known);
  }`;

export interface MatterOptions {
  /** Instances carry the owner's colour, a skin tone and a flash (used by people and animals). */
  crew?: boolean;
  /** Cut away everything above a height, for buildings that are still going up. */
  rising?: boolean;
  /** Without fog of war or mist, for portraits. */
  plain?: boolean;
  side?: THREE.Side;
  transparent?: boolean; opacity?: number;
}

/** The one material everything solid is made of, with the extras each use needs switched on. */
export function matter(o: MatterOptions = {}): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: o.side ?? THREE.FrontSide, transparent: o.transparent ?? false, opacity: o.opacity ?? 1 });
  const cut = { value: 1e3 };
  mat.userData.cut = cut;
  mat.customProgramCacheKey = () => `matter${o.crew ? 'c' : ''}${o.rising ? 'r' : ''}${o.plain ? 'p' : ''}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, { uCut: cut });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aFx;
        ${o.crew ? 'attribute vec3 iTeam; attribute vec3 iSkin; attribute float iFlash; varying float vFlash;' : ''}
        uniform float uTime; varying vec3 vWorld; varying float vGlow;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vGlow = aFx.z;
        ${o.crew ? `vFlash = max(iFlash, 0.0);
        vColor.rgb *= aFx.x > 1.5 ? iSkin : aFx.x > 0.5 ? iTeam : vec3(1.0);` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 wo = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wo = instanceMatrix * wo;
          #endif
          wo = modelMatrix * wo;
          if (aFx.y > 0.0) {
            float gust = sin(uTime * 1.3 + wo.x * 0.35 + wo.z * 0.27) + 0.5 * sin(uTime * 2.9 + wo.x * 0.9);
            transformed.x += gust * aFx.y * 0.05; transformed.z += cos(uTime * 1.1 + wo.z * 0.4) * aFx.y * 0.03;
          } else if (aFx.y < 0.0) {
            float w = -aFx.y;
            transformed += normal * sin(uTime * 6.0 - w * 5.0 + wo.x + wo.z) * 0.055 * w;
            transformed.y -= 0.03 * w * (0.5 + 0.5 * sin(uTime * 3.1));
          }
        }`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 wo = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wo = instanceMatrix * wo;
          #endif
          vWorld = (modelMatrix * wo).xyz;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${SHROUD}
        uniform float uDusk; uniform float uCut; varying float vGlow; ${o.crew ? 'varying float vFlash;' : ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        ${o.rising ? 'if (vWorld.y > uCut + (wNoise(vWorld.xz * 9.0) - 0.5) * 0.14) discard;' : ''}`)
      .replace('#include <opaque_fragment>', `
        outgoingLight += vColor.rgb * vGlow * (0.55 + 0.75 * uDusk + 0.12 * sin(uTime * 7.0 + vWorld.x * 3.0));
        ${o.crew ? 'outgoingLight = mix(outgoingLight, vec3(1.0, 0.93, 0.8), vFlash);' : ''}
        #include <opaque_fragment>
        ${o.plain ? '' : 'gl_FragColor.rgb = shroud(gl_FragColor.rgb);'}`);
  };
  return mat;
}

/** Patches the ground's own material: grass detail, worn earth and the shroud. */
export function groundMatter(detail: THREE.Texture, wear: { value: THREE.Texture | null }): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.customProgramCacheKey = () => 'ground';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, { uDetail: { value: detail }, uWear: wear });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vUp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vUp = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${SHROUD}
        uniform sampler2D uDetail; uniform sampler2D uWear; varying vec3 vUp;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 blades = texture2D(uDetail, vWorld.xz * 0.23).rgb;
          vec3 broad = texture2D(uDetail, vWorld.zx * 0.061 + 0.3).rgb;
          float worn = texture2D(uWear, vWorld.xz / uMap).r;
          float inside = step(0.0, vWorld.x) * step(0.0, vWorld.z) * step(vWorld.x, uMap) * step(vWorld.z, uMap);
          worn = smoothstep(0.24, 0.70, worn * inside + ((blades.g - 0.5) * 0.6 + (wNoise(vWorld.xz * 1.7) - 0.5) * 0.42) * step(0.02, worn));
          vec3 earth = mix(vec3(0.205, 0.128, 0.064), vec3(0.330, 0.225, 0.120), broad.g) * (0.72 + blades.r * 0.55);
          float steep = smoothstep(0.93, 0.72, vUp.y);
          diffuseColor.rgb *= (0.62 + blades.g * 0.76) * (0.82 + broad.r * 0.36);
          diffuseColor.rgb = mix(diffuseColor.rgb, earth, worn * 0.88 * (1.0 - steep));
        }`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = shroud(gl_FragColor.rgb);');
  };
  return mat;
}

/** Still water beyond the edges of the map. */
export function waterMatter(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { ...shared },
    vertexShader: 'varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${SHROUD}
      uniform float uDusk;
      void main() {
        float a = wNoise(vWorld.xz * 1.1 + uTime * 0.25), b = wNoise(vWorld.zx * 2.3 - uTime * 0.35);
        vec3 deep = mix(vec3(0.030, 0.125, 0.175), vec3(0.075, 0.105, 0.150), uDusk), pale = mix(vec3(0.14, 0.34, 0.40), vec3(0.42, 0.29, 0.22), uDusk);
        vec3 c = mix(deep, pale, a * 0.45 + smoothstep(0.72, 0.95, a * 0.5 + b * 0.6) * 0.9);
        gl_FragColor = vec4(shroud(c), 0.93);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
