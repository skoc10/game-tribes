/** Line-and-fill icons drawn for this game, so the interface never depends on a system's emoji. */
const I: Record<string, string> = {
  food: '<path fill="#e8a25a" d="M14.6 3.2c3.2 0 6 2.5 6 6 0 4-3.6 6.9-8 6.9l-2.4 2.4a2.2 2.2 0 1 1-3 1 2.2 2.2 0 1 1 1-3L10 14c-.6-5.400 1-10.800 4.600-10.800z"/><path fill="#ffd6a0" d="M15 5.400c2 0 3.500 1.600 3.500 3.600" stroke="#ffd6a0" stroke-width="1.300" fill-opacity="0" stroke-linecap="round"/>',
  wood: '<path fill="#9a6a3c" d="M3 14.500 14.500 8l5 2.500L8 17.500z"/><path fill="#7c5230" d="M3 14.500v3.200L8 21v-3.500zM8 17.500 19.500 10.500v3.600L8 21z"/><ellipse cx="5.500" cy="17.600" rx="1.500" ry="1.900" fill="#e3bd84"/><path fill="#b5834e" d="m6 9.500 9-5 4 2-9.500 5.300z"/><path fill="#8a5e36" d="M6 9.500v2.800l3.500 2v-2.500zm3.500 2.300 9.500-5.300v2.700l-9.500 5.100z"/>',
  crystal: '<path fill="#6fd3f4" d="m12 2 4 6-1.500 13h-5L8 8z"/><path fill="#b8efff" d="m12 2-4 6 1.500 13L12 8.500z"/><path fill="#46a9d6" d="m17.500 9 3 3.500L18 21h-2.500z"/><path fill="#8fe0fa" d="M6.500 10.500 3.500 14 6 21h2.200z"/>',
  pop: '<circle cx="9" cy="8" r="3.400" fill="#f0d9b0"/><path fill="#d8b57c" d="M2.500 19.500c0-4 2.900-6.500 6.500-6.500s6.500 2.500 6.500 6.500z"/><circle cx="16.500" cy="9" r="2.700" fill="#c9a26a"/><path fill="#a9834f" d="M16.800 13c2.800 0 5 2 5 5.500h-5c0-2.200-.700-4-2-5.200.600-.200 1.300-.300 2-.300z"/>',
  idle: '<path fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" d="M4 11h6l-6 8h6M13 4h7l-7 9h7"/>',
  sword: '<path fill="#e6ebee" d="M20.500 3.500 19 9.500l-8 8-2.500-2.500 8-8z"/><path fill="#b7c0c6" d="m20.500 3.500-9.500 14L19 9.500z"/><path fill="#d8a441" d="m6.300 13.200 4.500 4.500-1.500 1.500-1.400-1.400-2.600 2.800-1.900-1.900 2.800-2.600L4.800 14.700z"/>',
  swords: '<path fill="#e6ebee" d="M3.500 3.500 5 9l8.500 8.500 2-2L7 7zM20.500 3.500 19 9l-8.500 8.500-2-2L17 7z"/><path fill="#d8a441" d="m15.500 13.500 4.200 4.200 1.300 2.800-2.800-1.300-4.200-4.200zM8.500 13.500l-4.200 4.200L3 20.500l2.800-1.300L10 15z"/>',
  shield: '<path fill="#c9d1d6" d="M12 2.500 20 5v6.500c0 5-3.400 8.500-8 10-4.600-1.500-8-5-8-10V5z"/><path fill="#8fa0ab" d="M12 2.500V21.500c4.600-1.500 8-5 8-10V5z"/><path fill="#d8a441" d="M11 7h2v3.500h3.500v2H13V17h-2v-4.500H7.500v-2H11z"/>',
  bow: '<path fill="none" stroke="#c08a4e" stroke-width="2.200" stroke-linecap="round" d="M7 3c7 1.500 12.500 7 14 14"/><path stroke="#f1ead6" stroke-width="1.100" d="M7 3l14 14"/><path stroke="#d9c08c" stroke-width="1.600" stroke-linecap="round" d="M4 20 18 6"/><path fill="#e6ebee" d="M20 4l-.800 4.200-3.400-3.400z"/>',
  horse: '<path fill="#b07a48" d="M8 3.500 11 5c4.500.500 7.500 4 7.500 9v6.500H9.500c0-3 2.500-4.300 2.500-6.800l-3.600 1.500-2.600-1L4 11.800 8 7.500z"/><path fill="#6d4526" d="M11 5c4.500.500 7.500 4 7.500 9v6.500h-2.800c1.300-6-.200-11.700-4.700-15.500z"/><circle cx="9" cy="8.700" r=".9" fill="#2a1b10"/>',
  crown: '<path fill="#f0c04a" d="m3 7 4.500 4L12 4l4.500 7L21 7l-1.800 11H4.800z"/><path fill="#c98f28" d="M4.800 18h14.400v2.500H4.800z"/><circle cx="12" cy="14" r="1.500" fill="#d8483a"/>',
  hand: '<path fill="#f0d9b0" d="M2 9.500 6 7l5 1 3-1.500L22 10v5l-3 1-5 4.500c-1 .700-2 .200-2.300-.300-1 .500-2 .100-2.300-.700-1 .200-1.800-.300-2-1.200-1 0-1.600-.700-1.500-1.600L2 15z"/><path fill="none" stroke="#9c7440" stroke-width="1.200" stroke-linecap="round" d="m11 8-2.500 3.500c1.500 1 3 .200 4-1l5.500 5M9.400 19.500l2-2M7.400 18.300l2-2M5.900 16.700l1.800-1.700"/>',
  scroll: '<path fill="#f0dfb4" d="M6 3h12.500A2.500 2.500 0 0 1 21 5.500V8h-3v10.500a2.500 2.500 0 0 1-2.500 2.500H5.500A2.500 2.500 0 0 1 3 18.500V17h3z"/><path fill="#c9a86a" d="M18.500 3A2.500 2.500 0 0 1 21 5.500V8h-3V5.500c0-1.400-.500-2.500.500-2.500zM3 17h10.500v1.500c0 1.400.800 2.500 2 2.500h-10A2.500 2.500 0 0 1 3 18.500z"/><path stroke="#8a6a38" stroke-width="1.300" stroke-linecap="round" d="M8.500 7h7M8.500 10h7M8.500 13h5"/>',
  flag: '<path stroke="#a8845a" stroke-width="2" stroke-linecap="round" d="M5.500 3v18.500"/><path fill="#d8483a" d="M6.500 4c4-2 7 2 12.500 0v9c-5.500 2-8.500-2-12.500 0z"/>',
  map: '<path fill="#dcc48e" d="m3 6 6-2.500 6 2.500 6-2.500V18l-6 2.500L9 18l-6 2.500z"/><path fill="#bfa468" d="m9 3.500 6 2.500v14.500L9 18z"/><path fill="none" stroke="#a8402c" stroke-width="1.600" stroke-linecap="round" stroke-dasharray="2 2.500" d="M6 15c2-4 5-1 7-4"/><path stroke="#a8402c" stroke-width="1.800" stroke-linecap="round" d="m15 8 3 3m0-3-3 3"/>',
  relic: '<path fill="#b9b2a2" d="M4 20.500h16V18H4zM5.500 17h2.800V8H5.500zM15.700 17h2.800V8h-2.800z"/><path fill="#8d8777" d="M4.500 7.500h15L12 3z"/><path fill="#8ff0dc" d="m12 8.500 2.500 4-2.500 4-2.500-4z"/>',
  clock: '<circle cx="12" cy="12" r="8.800" fill="none" stroke="currentColor" stroke-width="2"/><path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 7v5.500l3.500 2"/>',
  dove: '<path fill="#f4efe2" d="M3 10c4 .500 6-1 7.500-4 1.500 1 2.500 2.500 2.500 4.500 1-2.500 3-4 5-4 1 0 1.800.600 2.200 1.500L22 9l-2 1c0 5-3.500 8.500-8 8.500-2.500 0-4 1-5.500 2.500-.500-2 0-3.500 1-4.500C5 16 3 13.500 3 10z"/><circle cx="17.800" cy="8.700" r=".8" fill="#2a2016"/>',
  up: '<path fill="#f0c04a" d="m12 3 8 8h-4.500v4h-7v-4H4z"/><path fill="#c98f28" d="M8.500 16.500h7V18h-7zM8.500 19.500h7V21h-7z"/>',
  gear: '<path fill="currentColor" d="m13.800 2 .600 2.700 1.900.800 2.400-1.500 2.500 2.500-1.500 2.400.800 1.900 2.700.600v3.400l-2.700.600-.800 1.900 1.500 2.400-2.500 2.500-2.400-1.500-1.900.800-.600 2.700h-3.500l-.600-2.700-1.900-.800-2.400 1.500L2.800 19.700l1.500-2.400-.800-1.900L.800 14.800v-3.500l2.700-.600.800-1.900-1.500-2.400 2.500-2.500 2.400 1.500 1.900-.800L10.200 2zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z"/>',
  play: '<path fill="currentColor" d="M6 4v16l14-8z"/>', pause: '<path fill="currentColor" d="M6 4h4.200v16H6zM13.800 4H18v16h-4.200z"/>',
  hammer: '<path fill="#a87b4c" d="m10.500 9.500 3 3-8 8.500-3-3z"/><path fill="#c3ccd2" d="m9 6 5-3.500 6.500 6.500-3.500 5-2-2-1.500 1L9 8.500l1-1.500z"/>',
  stop: '<path fill="#d8483a" d="M8 3h8l5 5v8l-5 5H8l-5-5V8z"/><path fill="#fff1dc" d="M7 10.500h10v3H7z"/>',
  eye: '<path fill="none" stroke="currentColor" stroke-width="2" d="M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  gift: '<path fill="#d8483a" d="M3.500 11h17v9.500h-17z"/><path fill="#ef6a55" d="M2.500 7h19v4.500h-19z"/><path fill="#ffd45a" d="M10.500 7h3v13.500h-3z"/><path fill="none" stroke="#ffd45a" stroke-width="1.900" d="M12 7c-5-5-7 0-5 0zm0 0c5-5 7 0 5 0z"/>',
  back: '<path fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round" d="M9 5 4 10l5 5M4.500 10H15a5 5 0 0 1 0 10h-3"/>',
  check: '<path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="m4.500 12.500 5 5 10-11"/>',
  close: '<path fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" d="m6 6 12 12M18 6 6 18"/>',
  lock: '<path fill="none" stroke="currentColor" stroke-width="2.200" d="M7.500 10.500V8a4.500 4.500 0 0 1 9 0v2.500"/><rect x="5" y="10.500" width="14" height="10" rx="2" fill="currentColor"/>',
  sound: '<path fill="currentColor" d="M3 9h4l5-4.500v15L7 15H3z"/><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M15.500 9a4.500 4.500 0 0 1 0 6M18.300 6.200a8.500 8.500 0 0 1 0 11.600"/>',
  mute: '<path fill="currentColor" d="M3 9h4l5-4.500v15L7 15H3z"/><path stroke="currentColor" stroke-width="2.200" stroke-linecap="round" d="m15.500 9.500 5 5m0-5-5 5"/>',
  why: '<circle cx="12" cy="12" r="9.500" fill="#2f8f88"/><path fill="none" stroke="#fff6e0" stroke-width="2.200" stroke-linecap="round" d="M9.300 9.300c.200-3.500 5.600-3.200 5.400.100-.100 2-2.700 2-2.700 4.300"/><circle cx="12" cy="17" r="1.300" fill="#fff6e0"/>',
  compass: '<circle cx="12" cy="12" r="9" fill="#e4d2a4"/><circle cx="12" cy="12" r="9" fill="none" stroke="#8a6a38" stroke-width="1.800"/><path fill="#d8483a" d="m12 5 2.300 7H9.700z"/><path fill="#5b6a74" d="m12 19 2.300-7H9.700z"/>',
  torch: '<path fill="#a87b4c" d="M10.500 12h3l-.700 9.500h-1.600z"/><path fill="#ff8a2a" d="M12 2c4 4 4.500 6 4 8-.400 1.700-2 3-4 3s-3.600-1.300-4-3c-.400-1.700.500-2.700 1.300-3.700.500 1 1 1.200 1.600 1.200C10.500 5.500 11 3.500 12 2z"/><path fill="#ffd45a" d="M12 7c2 2 2 5 0 5s-2-2.500 0-5z"/>',
  // Stances
  attack: '<path fill="#ef6a55" d="M12 2.500 20.500 11H15v10H9V11H3.500z"/>', defend: '<path fill="#8fb7c9" d="M12 2.500 20 5v6.500c0 5-3.400 8.500-8 10-4.600-1.500-8-5-8-10V5z"/><path fill="#5d8799" d="M12 6v11.700c2.600-1.200 4.500-3.300 4.500-6.300V7.400z"/>', hold: '<path fill="#d9b45c" d="M10.500 3h3v13h-3z"/><path fill="#d9b45c" d="M4 19h16v2.500H4zM7 9h10v2.500H7z"/>',
  // Formations: dots showing where people stand
  line: '<g fill="#f0d9a0"><circle cx="4" cy="9" r="2"/><circle cx="9.300" cy="9" r="2"/><circle cx="14.700" cy="9" r="2"/><circle cx="20" cy="9" r="2"/><circle cx="6.700" cy="15" r="2"/><circle cx="12" cy="15" r="2"/><circle cx="17.300" cy="15" r="2"/></g>',
  wedge: '<g fill="#ef8a6a"><circle cx="12" cy="4" r="2.100"/><circle cx="8.500" cy="9.500" r="2.100"/><circle cx="15.500" cy="9.500" r="2.100"/><circle cx="5" cy="15" r="2.100"/><circle cx="12" cy="15" r="2.100"/><circle cx="19" cy="15" r="2.100"/></g><path stroke="#ef8a6a" stroke-width="1.500" stroke-linecap="round" d="M8 20.500h8"/>',
  shieldform: '<g fill="#9cc4d6"><rect x="3" y="6" width="5" height="5" rx="1"/><rect x="9.500" y="6" width="5" height="5" rx="1"/><rect x="16" y="6" width="5" height="5" rx="1"/><rect x="3" y="12.500" width="5" height="5" rx="1"/><rect x="9.500" y="12.500" width="5" height="5" rx="1"/><rect x="16" y="12.500" width="5" height="5" rx="1"/></g>',
  loose: '<g fill="#b9d58e"><circle cx="4" cy="5" r="1.900"/><circle cx="13" cy="4" r="1.900"/><circle cx="20" cy="9" r="1.900"/><circle cx="9" cy="11" r="1.900"/><circle cx="4" cy="18" r="1.900"/><circle cx="15" cy="16" r="1.900"/><circle cx="20" cy="20" r="1.900"/></g>',
  // Operations: little battle maps
  assault: '<path fill="none" stroke="#ffd98a" stroke-width="3" d="M12 21v-9"/><path fill="#ffd98a" d="m12 6 5 7H7z"/><path stroke="#ef6a55" stroke-width="2.600" stroke-linecap="round" d="M4 3.500h16"/>',
  pincer: '<path fill="none" stroke="#ffd98a" stroke-width="2.600" d="M9 21C2.500 18 2.500 9 8 7M15 21c6.500-3 6.500-12 1-14"/><path fill="#ffd98a" d="m11 6-5-2.500.500 6zM13 6l5-2.500-.500 6z"/><circle cx="12" cy="6" r="2" fill="#ef6a55"/>',
  raid: '<path fill="none" stroke="#ffd98a" stroke-width="2.600" d="M5 21C3 12 10 14 13 8"/><path fill="#ffd98a" d="m16 3-6 3.500 5.500 4z"/><path fill="none" stroke="#ffd98a" stroke-width="1.800" stroke-dasharray="2.500 2.500" d="M17 10c2 4-1 8-7 10.500"/>',
  siege: '<path fill="#c9b48c" d="M7 3h2v2h2V3h2v2h2V3h2v8H7z"/><path fill="#ffd98a" d="m12 13 3.500 4H13v4.500h-2V17H8.500zM4 14l3 3.500H5V21H3.500v-3.500H2zM20 14l2.500 3.500H21V21h-1.500v-3.500h-2z"/>',
  defendop: '<path fill="none" stroke="#9cc4d6" stroke-width="3.200" stroke-linecap="round" d="M3.500 14c5-7 12-7 17 0"/><path stroke="#ef6a55" stroke-width="2" stroke-linecap="round" d="M7 3v3M12 2v3M17 3v3"/><g fill="#ffd98a"><circle cx="7" cy="18" r="1.800"/><circle cx="12" cy="17" r="1.800"/><circle cx="17" cy="18" r="1.800"/></g>',
  patrol: '<path fill="none" stroke="#ffd98a" stroke-width="2.400" d="M5 9.500C8 4 16 4 19 9M19 14.500c-3 5.500-11 5.500-14 .500"/><path fill="#ffd98a" d="m21 5-.500 7-5.500-3.500zM3 19l.500-7L9 15.500z"/>',
  heart: '<path fill="#e0503f" d="M12 21C4 15 2.500 11 2.500 8A5 5 0 0 1 12 6a5 5 0 0 1 9.500 2c0 3-1.500 7-9.500 13z"/>',
  star: '<path fill="#f0c04a" d="m12 2.500 2.900 6.200 6.600.800-4.900 4.600 1.300 6.700-5.900-3.300-5.900 3.300 1.300-6.700L2.500 9.500l6.600-.800z"/>',
  fast: '<path fill="currentColor" d="M3 5v14l9-7zM12 5v14l9-7z"/>',
};
export const ICON_NAMES = Object.keys(I);
export function icon(name: string, size = 20, cls = ''): string {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${I[name] ?? I.why}</svg>`;
}

/** The mark each people puts on its banners. */
const EMBLEM: Record<string, string> = {
  sancak: '<circle cx="20" cy="20" r="6.500"/><g>' + Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${i * 45} 20 20)" d="M18.500 4h3l-.600 7h-1.800z"/>`).join('') + '</g>',
  kul: '<path fill-rule="evenodd" d="M20 5a11 11 0 1 1 0 22 11 11 0 0 1 0-22zm0 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z"/><path d="M18 2h4v34h-4zM11 30h18v3.500H11z"/>',
  yaprak: '<path d="M20 3c11 8 11 20 0 29C9 23 9 11 20 3z"/><path d="M18.800 26h2.400v11h-2.400z"/><path fill="var(--bg,#0008)" d="M19.200 9h1.600v20h-1.600zM20 17l6-4v2l-6 4zM20 17l-6-4v2l6 4zM20 23l5-3.500v2L20 25zM20 23l-5-3.500v2L20 25z"/>',
  tasocak: '<path d="M5 9h30v6c-5 0-8 2-8 5v3h4v5H9v-5h4v-3c0-3-3-5-8-5zM8 31h24v4H8z"/>',
};
export function emblem(race: string, color: string, size = 34, bg = '#2a2018'): string {
  return `<svg class="emblem" width="${size}" height="${size}" viewBox="0 0 40 40" style="--bg:${color}"><circle cx="20" cy="20" r="19" fill="${color}"/><circle cx="20" cy="20" r="18" fill="none" stroke="${bg}" stroke-opacity=".35" stroke-width="2"/><g fill="#fff4d6" transform="translate(7 7) scale(.65)">${EMBLEM[race] ?? ''}</g></svg>`;
}
