// Walking about on the island, seen through someone's eyes.
import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, ShaderMaterial, Vector2 } from 'three';

const EYE = 0.285; // a grown-up on the island is 0.31 tall
const TINY = 0.22; // the size of people in the miniature city
const BODY = 0.042;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };

// Short sounds made on the spot, so there is nothing to download.
function createSounds() {
  let out = null;
  const start = () => {
    if (!out) { const Kind = window.AudioContext ?? window.webkitAudioContext; if (Kind) out = new Kind(); }
    if (out?.state === 'suspended') out.resume();
    return out;
  };
  const tone = (from, to, length, loud, type = 'sine', wait = 0) => {
    const a = start(); if (!a) return;
    const at = a.currentTime + wait; const o = a.createOscillator(); const g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(loud, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(g).connect(a.destination); o.start(at); o.stop(at + length + 0.02);
  };
  const rustle = (pitch, length, loud, slow = 0.01) => {
    const a = start(); if (!a) return;
    const n = Math.floor(a.sampleRate * length); const b = a.createBuffer(1, n, a.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(); const f = a.createBiquadFilter(); const g = a.createGain(); const at = a.currentTime;
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = pitch; f.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(loud, at + slow); g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    s.connect(f).connect(g).connect(a.destination); s.start(at);
  };
  return {
    start,
    drum() { tone(118, 56, 1.3, 0.5); tone(236, 120, 0.35, 0.14); rustle(420, 0.09, 0.2, 0.003); },
    bag() { tone(92, 46, 0.24, 0.42); rustle(700, 0.11, 0.22, 0.003); },
    dummy() { tone(420, 300, 0.09, 0.22, 'triangle'); tone(610, 480, 0.06, 0.1, 'triangle', 0.02); rustle(1500, 0.05, 0.1, 0.002); },
    slide() { rustle(900, 0.75, 0.1, 0.25); tone(150, 90, 0.12, 0.12, 'sine', 0.68); },
    creak() { rustle(520, 0.6, 0.06, 0.2); tone(180, 235, 0.5, 0.018, 'sawtooth'); tone(130, 80, 0.12, 0.1, 'sine', 0.55); },
    scope() { rustle(260, 1.6, 0.09, 0.3); },
    page() { rustle(3200, 0.3, 0.07, 0.08); },
    step(kind) { if (kind === 'wood') { tone(120, 78, 0.07, 0.05); rustle(600, 0.05, 0.03, 0.004); } else if (kind === 'stone') rustle(1500, 0.05, 0.028, 0.004); else rustle(2400, 0.09, 0.022, 0.015); },
  };
}

// Tufts of grass around the visitor. They stay where they are; only the ones that come into reach change.
function createGrass({ island, head, places, night, time, HAZE, TO_SCREEN, phone, weak, ground }) {
  const across = phone ? 26 : weak ? 34 : 46; const gap = 0.075; const count = across * across;
  const g = new InstancedBufferGeometry();
  const blades = 5; const corners = []; const way = [];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * 6.283 + hash(b, 3) * 1.2; const r = 0.008 + 0.018 * hash(b, 7); const tall = 0.65 + 0.35 * hash(b, 9); const lean = 0.25 + 0.35 * hash(b, 5);
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r]; const side = a + 1.2;
    for (const [s, h] of [[-1, 0], [1, 0], [0, 1]]) { corners.push(x + Math.cos(side) * s * 0.0032 + Math.cos(a) * lean * 0.04 * h, h * tall, z + Math.sin(side) * s * 0.0032 + Math.sin(a) * lean * 0.04 * h); way.push(b); }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  const spots = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  g.setAttribute('spot', spots);
  g.instanceCount = 0;
  const me = { value: new Vector2() }; const lo = head.lo[0]; const { mask, texture, size } = places.grass;
  const mesh = new Mesh(g, new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uNight: night, uTime: time, uGround: { value: texture }, uMe: me },
    vertexShader: `attribute vec4 spot; uniform sampler2D uGround; uniform vec2 uMe; uniform float uTime, uNight; varying vec3 vWorld, vColour;
      void main() { vec3 p = position; float a = spot.w * 40.0; p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz;
        float reach = length(spot.xz - uMe); float tall = (0.030 + 0.034 * fract(spot.w * 7.3)) * smoothstep(${((across / 2) * gap).toFixed(2)}, ${((across / 2) * gap * 0.6).toFixed(2)}, reach);
        vec2 at = (spot.xz - ${lo.toFixed(1)}) / ${head.span.toFixed(1)}; vec3 base = mix(textureLod(uGround, vec2(at.x, at.y / 3.0), 0.0).rgb, textureLod(uGround, vec2(at.x, (at.y + 1.0) / 3.0), 0.0).rgb, uNight);
        vColour = base * mix(0.80, 1.22 + 0.42 * fract(spot.w * 3.1), position.y);
        p.x += sin(uTime * 1.7 + spot.x * 3.0 + spot.z * 2.0) * 0.010 * p.y; p.xz *= 0.6 + tall * 8.0 * step(0.001, tall); p.y *= tall; p += spot.xyz;
        ${TO_SCREEN} }`,
    fragmentShader: `varying vec3 vColour; ${HAZE} void main() { gl_FragColor = vec4(finish(vColour), 1.0); }`,
  }));
  mesh.frustumCulled = false;
  island.add(mesh);
  let ci = 1e9; let cj = 1e9;
  return {
    mesh,
    follow(x, z) {
      me.value.set(x, z);
      const i0 = Math.round(x / gap / 4) * 4; const j0 = Math.round(z / gap / 4) * 4;
      if (i0 === ci && j0 === cj) return;
      ci = i0; cj = j0; let n = 0;
      for (let i = i0 - across / 2; i < i0 + across / 2; i++) {
        for (let j = j0 - across / 2; j < j0 + across / 2; j++) {
          const h = hash(i, j); const px = (i + hash(j, i)) * gap; const pz = (j + h) * gap;
          const c = Math.floor((px - lo) / head.span * size); const r = Math.floor((pz - lo) / head.span * size);
          if (c < 0 || r < 0 || c >= size || r >= size || mask[r * size + c] < 70 + h * 110) continue;
          spots.array.set([px, ground(px, pz) - 0.004, pz, h], n * 4); n += 1;
        }
      }
      g.instanceCount = n; spots.needsUpdate = true;
    },
  };
}

export function createWalker(world) {
  const { places, head, night, time, still, hooks, phone, wake, groundMaterial } = world;
  const { dojo, dome, city } = places;
  const map = places.ground;
  const inside = (place, x, z) => { const dx = x - place.at[0]; const dy = place.at[2] - z; const c = Math.cos(place.turned); const s = Math.sin(place.turned); return [c * dx + s * dy, -s * dx + c * dy]; };
  const outside = (place, x, y) => { const c = Math.cos(place.turned); const s = Math.sin(place.turned); return [place.at[0] + c * x - s * y, place.at[2] - s * x - c * y]; };

  // ---- the ground
  const cell = (x, z) => { const c = Math.floor((x - map.lo) / map.cell); const r = Math.floor((z - map.lo) / map.cell); return c < 0 || r < 0 || c >= map.size || r >= map.size ? 0 : map.values[r * map.size + c]; };
  const level = (v) => ((v >> 1) / 32767) * 8.2 - 0.05;
  function land(x, z) {
    const u = (x - map.lo) / map.cell - 0.5; const v = (z - map.lo) / map.cell - 0.5; const c = Math.floor(u); const r = Math.floor(v);
    if (c < 0 || r < 0 || c >= map.size - 1 || r >= map.size - 1) return -1;
    const at = (i, j) => level(map.values[j * map.size + i]); const fu = u - c; const fv = v - r;
    return lerp(lerp(at(c, r), at(c + 1, r), fu), lerp(at(c, r + 1), at(c + 1, r + 1), fu), fv);
  }
  const cityEdge = (x, z) => { const [a, b] = inside(city, x, z); return Math.hypot(Math.max(Math.abs(a) - 1.75, 0), Math.max(Math.abs(b) - 1.55, 0)); };
  function ground(x, z) {
    let y = land(x, z);
    let [a, b] = inside(dojo, x, z);
    if (Math.abs(a) < 1.5 && Math.abs(b) < 1.2) y = Math.max(y, dojo.at[1] + (Math.abs(a) < 1.375 && Math.abs(b) < 1.075 ? 0.294 : 0.22));
    if (Math.abs(a) < 0.475 && b > -1.70 && b < -1.05) y = Math.max(y, dojo.at[1] + lerp(-0.02, 0.294, (b + 1.70) / 0.62));
    [a, b] = inside(dome, x, z);
    if (Math.hypot(a, b) < 1.1) y = Math.max(y, dome.at[1] + 0.104);
    const edge = cityEdge(x, z);
    if (edge < 0.4) {
      const top = city.at[1] + city.road;
      if (edge > 0) return lerp(top, Math.max(y, top - 0.4), smooth(0, 0.4, edge));
      [a, b] = inside(city, x, z);
      const u = (((a + 1.75) % 1.06667) + 1.06667) % 1.06667; const w = (((b + 1.55) % 0.93333) + 0.93333) % 0.93333;
      return top + (u > 0.3 && w > 0.3 ? 0.0065 : 0.0009);
    }
    return y;
  }
  const footing = (x, z) => {
    if (cityEdge(x, z) < 0.05) return 'stone';
    let [a, b] = inside(dojo, x, z); if (Math.abs(a) < 1.4 && Math.abs(b) < 1.1) return 'wood';
    [a, b] = inside(dome, x, z); if (Math.hypot(a, b) < 0.8) return 'wood'; if (Math.hypot(a, b) < 1.12) return 'stone';
    const c = Math.floor((x + 14) / 28 * places.grass.size); const r = Math.floor((z + 14) / 28 * places.grass.size);
    return places.grass.mask[r * places.grass.size + c] > 128 ? 'grass' : 'stone';
  };
  const sizeAt = (x, z) => lerp(TINY, 1, smooth(0.12, 1.15, cityEdge(x, z)));

  // ---- what is in the way
  const opened = { dojo: false, dome: false };
  const solids = [...[dojo, dome, city].flatMap((p) => p.solids), { at: [head.person[0], head.person[2]], r: 0.055 }];
  function push(x, z, r) { // moves a circle out of walls and posts
    for (let k = 0; k < 4; k++) {
      let moved = false;
      for (const s of solids) {
        if (s.tag && opened[s.tag]) continue;
        const dx = x - s.at[0]; const dz = z - s.at[1];
        if (s.r) {
          const d = Math.hypot(dx, dz); const need = s.r + r;
          if (d < need) { x = s.at[0] + (dx / (d || 1)) * need; z = s.at[1] + (dz / (d || 1)) * need; moved = true; }
          continue;
        }
        if (dx * dx + dz * dz > (s.half[0] + s.half[1] + r) ** 2) continue;
        const c = Math.cos(s.rot); const n = Math.sin(s.rot); let u = c * dx - n * dz; let v = -n * dx - c * dz;
        const pu = Math.max(-s.half[0], Math.min(s.half[0], u)); const pv = Math.max(-s.half[1], Math.min(s.half[1], v)); const d = Math.hypot(u - pu, v - pv);
        if (d >= r) continue;
        if (d > 1e-6) { u = pu + ((u - pu) / d) * r; v = pv + ((v - pv) / d) * r; }
        else if (s.half[0] - Math.abs(u) < s.half[1] - Math.abs(v)) u = Math.sign(u || 1) * (s.half[0] + r);
        else v = Math.sign(v || 1) * (s.half[1] + r);
        x = s.at[0] + c * u - n * v; z = s.at[1] - n * u - c * v; moved = true;
      }
      for (const car of places.cars) { const d = Math.hypot(x - car.x, z - car.z); if (d < 0.05 + r && d > 0) { x = car.x + ((x - car.x) / d) * (0.05 + r); z = car.z + ((z - car.z) / d) * (0.05 + r); moved = true; } }
      if (!moved) return [x, z, true];
    }
    return [x, z, false];
  }
  function open(x, z, fromY, s) { // is there ground to stand on?
    const r = BODY * s;
    for (let k = 0; k < 9; k++) {
      const a = k * 0.785; const far = k === 8 ? 0 : r; const px = x + Math.cos(a) * far; const pz = z + Math.sin(a) * far; const v = cell(px, pz);
      if (cityEdge(px, pz) < 0.12) continue;
      if (v & 1 || v < 2) return false;
    }
    const y = ground(x, z);
    return y > 0.06 && y - fromY < 0.09 * s + 0.03;
  }

  // ---- where the visitor is
  const me = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, size: 1, vx: 0, vz: 0, walked: 0, sway: 0 };
  const spots = {
    plaza: [0.80, 6.25, 0.13],
    dojo: [...outside(dojo, 0, -2.0), dojo.turned], dome: [...outside(dome, Math.cos(-1.361) * 1.5, Math.sin(-1.361) * 1.5), dome.turned + 0.209],
    city: [...outside(city, -0.60, -1.36), city.turned - 0.05], farm: [-4.6, 5.0, 0.45], mast: [1.1, -4.5, 0.45],
  };
  function stand(name) {
    const [x, z, yaw] = spots[name] ?? spots.plaza;
    let best = [x, z];
    look: for (let r = 0; r < 2.5; r += 0.06) for (let k = 0; k < (r ? 14 : 1); k++) {
      const px = x + Math.cos(k * 0.449) * r; const pz = z + Math.sin(k * 0.449) * r; const s = sizeAt(px, pz); const [qx, qz, free] = push(px, pz, BODY * s);
      if (free && Math.hypot(qx - px, qz - pz) < 1e-6 && open(px, pz, ground(px, pz), s)) { best = [px, pz]; break look; }
    }
    Object.assign(me, { x: best[0], z: best[1], y: ground(...best), yaw, pitch: name === 'plaza' ? 0.05 : 0.02, size: sizeAt(...best), vx: 0, vz: 0 });
    wantedYaw = me.yaw; wantedPitch = me.pitch;
    grass.follow(me.x, me.z);
  }
  let wantedYaw = 0; let wantedPitch = 0;

  // ---- things to use
  const at2 = (place, x, y) => { const [a, b] = outside(place, x, y); return [a, 0, b]; };
  const go = (href) => () => hooks.onLink(href);
  const door = (name, sound) => ({ door: name, sound });
  const uses = [
    { ...door('dojo', 'slide'), at: at2(dojo, 0, -0.8), reach: 0.62, say: () => (opened.dojo ? 'Close the doors' : 'Open the doors') },
    { ...door('dome', 'creak'), at: at2(dome, Math.cos(-1.361) * 0.78, Math.sin(-1.361) * 0.78), reach: 0.52, say: () => (opened.dome ? 'Close the door' : 'Open the door') },
    ...[...dojo.uses, ...dome.uses].map((u) => ({ ...u, room: true, say: () => (u.kind === 'page' && places.dark ? 'Turn the page light' : u.say), act: {
      drum() { places.kicks.drum = 0; sounds.drum(); }, bag() { places.kicks.bag = 0; places.push = new (places.dojo.axis)(Math.cos(me.yaw), 0, -Math.sin(me.yaw)); sounds.bag(); }, dummy() { places.kicks.dummy = 0; sounds.dummy(); },
      scope() { places.spin.wanted += 0.9; sounds.scope(); }, page() { places.dark = places.dark ? 0 : 1; sounds.page(); }, link: go(u.href),
    }[u.kind] })),
    { at: [head.person[0], 0, head.person[2]], reach: 0.75, say: () => 'Say hi to Veer', act: () => hooks.onTalk() },
    { at: [0, 0, 1.9], reach: 1.25, say: () => 'Hear the welcome', act: () => hooks.onWelcome() },
    { at: [-5.5, 0, 2.9], reach: 1.15, say: () => 'Open AgriResolve AI', act: go('https://agri-resolve-ai.vercel.app/') },
    { at: [0.25, 0, -5.9], reach: 1.1, say: () => 'Open NetMonit', act: go('https://netmonit-aa2cd.web.app/') },
  ];
  let chosen = null; let said = null;
  function choose() {
    let best = null; let score = 1e9; const fx = -Math.sin(me.yaw); const fz = -Math.cos(me.yaw);
    for (const u of uses) {
      const dx = u.at[0] - me.x; const dz = u.at[2] - me.z; const d = Math.hypot(dx, dz);
      if (d > u.reach || me.size < 0.9) continue;
      const ahead = (dx * fx + dz * fz) / (d || 1);
      if (ahead < 0.35 && d > 0.14) continue;
      const s = d - ahead * 0.35 + (u.room ? 0 : 0.12);
      if (s < score) { score = s; best = u; }
    }
    chosen = best;
    const words = best ? best.say() : null;
    if (words !== said) { said = words; hooks.onPrompt(words); }
  }
  let alive = 0; // seconds that something keeps moving at full speed
  function use() {
    if (!chosen) return;
    if (chosen.door) {
      const name = chosen.door; const next = !opened[name];
      if (!next && Math.hypot(chosen.at[0] - me.x, chosen.at[2] - me.z) < 0.16) return; // Someone is standing in it.
      opened[name] = next; sounds[chosen.sound]();
    } else chosen.act();
    alive = 2.5; said = null; choose(); wake();
  }

  // ---- hands on the keys, the mouse or the glass
  const keys = new Set(); const stick = { id: null, x: 0, y: 0, sx: 0, sy: 0 };
  const pane = hooks.pane;
  const stop = new AbortController(); const listen = (on, kind, fn, more = {}) => on.addEventListener(kind, fn, { signal: stop.signal, ...more });
  const MOVES = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, ShiftLeft: 1, ShiftRight: 1 };
  listen(window, 'keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (MOVES[e.code]) { keys.add(e.code); if (!e.code.startsWith('Shift')) e.preventDefault(); sounds.start(); wake(); return; }
    if (e.code === 'Escape') { e.preventDefault(); hooks.onLeave(); return; }
    if (e.repeat || e.target.closest?.('button, a, select') && (e.code === 'Enter' || e.code === 'Space')) return;
    if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); use(); } else if (e.code === 'KeyN') toggleNight();
  });
  listen(window, 'keyup', (e) => keys.delete(e.code));
  listen(window, 'blur', () => keys.clear());
  const drags = new Map();
  listen(pane, 'contextmenu', (e) => e.preventDefault());
  listen(pane, 'pointerdown', (e) => {
    if (e.target.closest('button, a, select, label')) return;
    e.preventDefault(); sounds.start(); document.activeElement?.blur?.();
    try { pane.setPointerCapture(e.pointerId); } catch { /* It has already gone. */ }
    if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && stick.id === null) { Object.assign(stick, { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: 0, y: 0 }); hooks.onStick(stick); return; }
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY, far: 0, at: e.timeStamp, button: e.button });
    if (e.pointerType !== 'touch') pane.classList.add('looking');
  });
  listen(pane, 'pointermove', (e) => {
    if (e.pointerId === stick.id) {
      const dx = (e.clientX - stick.sx) / 48; const dy = (e.clientY - stick.sy) / 48; const d = Math.max(Math.hypot(dx, dy), 1); stick.x = dx / d; stick.y = dy / d; hooks.onStick(stick); wake(); return;
    }
    const drag = drags.get(e.pointerId); if (!drag) return;
    const dx = e.clientX - drag.x; const dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy);
    const pace = e.pointerType === 'touch' ? 0.0052 : 0.0036;
    wantedYaw -= dx * pace; wantedPitch = Math.max(-1.3, Math.min(1.35, wantedPitch - dy * pace)); wake();
  });
  const release = (e) => {
    if (e.pointerId === stick.id) { Object.assign(stick, { id: null, x: 0, y: 0 }); hooks.onStick(stick); return; }
    const drag = drags.get(e.pointerId); drags.delete(e.pointerId);
    if (!drags.size) pane.classList.remove('looking');
    if (drag && e.type === 'pointerup' && drag.far < 7 && drag.button === 0 && e.timeStamp - drag.at < 450) use();
  };
  for (const kind of ['pointerup', 'pointercancel']) listen(pane, kind, release);

  let dark = night.value > 0.5 ? 1 : 0;
  function toggleNight() { dark = dark ? 0 : 1; alive = Math.max(alive, 2.4); hooks.onNight(Boolean(dark)); wake(); }

  const sounds = createSounds();
  const grass = createGrass({ ...world, ground: land });
  groundMaterial.uniforms.uClose.value = 1;
  for (const mesh of places.crowd.ground) mesh.visible = true;
  let told = null; let near = null; let last = [0, 0]; let paces = 0; let glow = night.value;
  const NAMES = [['Robo Dojo', dojo, 1.9], ['LitasDark', dome, 1.5], ['SmartCity', city, 2.6], ['AgriResolve AI', { at: [-5.3, 0, 3.5] }, 1.9], ['NetMonit', { at: [0.5, 0, -5.9] }, 1.3]];
  stand(world.spot);

  function tick(dt) {
    // Which way: keys or stick, turned by where the visitor looks.
    const has = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
    let fwd = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown') - stick.y; let side = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + stick.x;
    const spin = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0); wantedYaw += spin * dt * 1.9;
    const amount = Math.hypot(fwd, side); if (amount > 1) { fwd /= amount; side /= amount; }
    const fast = has('ShiftLeft', 'ShiftRight') || Math.hypot(stick.x, stick.y) > 0.97 ? 1 : 0;
    const size = sizeAt(me.x, me.z); me.size += (size - me.size) * (1 - Math.exp(-dt * 6));
    const pace = lerp(0.78, 0.66, 1 - me.size) * me.size * (fast ? 1.85 : 1);
    const s = Math.sin(me.yaw); const c = Math.cos(me.yaw);
    const wx = (-s * fwd + c * side) * pace; const wz = (-c * fwd - s * side) * pace; const ease = 1 - Math.exp(-dt * 11);
    me.vx += (wx - me.vx) * ease; me.vz += (wz - me.vz) * ease;
    const going = Math.hypot(me.vx, me.vz);
    if (going > 0.002 * me.size) {
      const steps = Math.ceil((going * dt) / (0.018 * me.size)); const dx = (me.vx * dt) / steps; const dz = (me.vz * dt) / steps;
      for (let k = 0; k < steps; k++) {
        const from = ground(me.x, me.z); let done = false;
        for (const [mx, mz] of [[dx, dz], [dx, 0], [0, dz]]) {
          if (!mx && !mz) continue;
          const [x, z, free] = push(me.x + mx, me.z + mz, BODY * me.size);
          if (!free || !open(x, z, from, me.size)) continue;
          me.x = x; me.z = z; done = true; break;
        }
        if (!done) { me.vx *= 0.5; me.vz *= 0.5; break; }
      }
    } else { me.vx = me.vz = 0; const [x, z, free] = push(me.x, me.z, BODY * me.size); if (free) { me.x = x; me.z = z; } }
    const moved = Math.hypot(me.x - last[0], me.z - last[1]); last = [me.x, me.z];
    me.walked += moved / me.size; me.sway += ((moved > 1e-5 ? 1 : 0) - me.sway) * (1 - Math.exp(-dt * 8));
    if (Math.floor(me.walked / 0.17) !== paces) { paces = Math.floor(me.walked / 0.17); if (moved > 1e-5) sounds.step(footing(me.x, me.z)); }
    const floor = ground(me.x, me.z); me.y += (floor - me.y) * (1 - Math.exp(-dt * 13)); if (Math.abs(floor - me.y) < 1e-4) me.y = floor;
    const turnEase = 1 - Math.exp(-dt * 26); const dy = wantedYaw - me.yaw; const dp = wantedPitch - me.pitch; me.yaw += dy * turnEase; me.pitch += dp * turnEase;
    places.walkerAt.set(me.x, 0, me.z);
    grass.follow(me.x, me.z); grass.mesh.visible = me.size > 0.6;
    for (const name of ['dojo', 'dome']) places.doors[name] = still ? Number(opened[name]) : places.doors[name] + (Number(opened[name]) - places.doors[name]) * (1 - Math.exp(-dt * 4.2));
    glow = still ? dark : glow + Math.max(-dt * 0.6, Math.min(dt * 0.6, dark - glow));
    alive = Math.max(0, alive - dt);
    choose();
    const here = NAMES.find(([, p, r]) => Math.hypot(me.x - p.at[0], me.z - p.at[2]) < r)?.[0] ?? null;
    if (here !== near) { near = here; hooks.onPlace(here); }
    if (me.size < 0.5 && !told) { told = true; hooks.onNote('You’re now as small as the people here.'); }
    return moved > 1e-5 || Math.abs(dy) > 0.0004 || Math.abs(dp) > 0.0004 || spin !== 0 || alive > 0 || Math.abs(glow - dark) > 0.001 || amount > 0;
  }

  return {
    fov: 62,
    get night() { return smooth(0, 1, glow); },
    step(dt) { let busy = false; const n = Math.ceil(dt / 0.034); for (let k = 0; k < n; k++) busy = tick(dt / n) || busy; return busy; },
    aim(camera) {
      const bob = still ? 0 : me.sway; const beat = (me.walked / 0.17) * Math.PI;
      camera.fov = camera.aspect < 0.8 ? 74 : 62; camera.near = lerp(0.004, 0.012, me.size); camera.updateProjectionMatrix();
      camera.position.set(me.x + Math.cos(me.yaw) * Math.sin(beat) * 0.0022 * bob * me.size, me.y + (EYE + Math.abs(Math.sin(beat)) * 0.0042 * bob) * me.size, me.z - Math.sin(me.yaw) * Math.sin(beat) * 0.0022 * bob * me.size);
      camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
    },
    // For taking pictures: stand at an exact spot.
    put(x, z, yaw, pitch) { Object.assign(me, { x, z, y: ground(x, z), yaw, pitch, size: sizeAt(x, z), vx: 0, vz: 0 }); wantedYaw = yaw; wantedPitch = pitch; grass.follow(x, z); alive = 0.3; wake(); },
    stand(name) { stand(name); alive = 0.3; wake(); },
    turn(by) { wantedYaw += by; },
    toggleNight, use, me, opened, keys, ground, places,
    leave() {
      stop.abort(); keys.clear(); groundMaterial.uniforms.uClose.value = 0; grass.mesh.removeFromParent(); grass.mesh.geometry.dispose(); grass.mesh.material.dispose();
      for (const mesh of places.crowd.ground) mesh.visible = false; // Too small to see from afar.
      places.walkerAt.set(99, 0, 99); pane.classList.remove('looking');
    },
  };
}
