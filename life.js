// A few people and gulls. Each kind is one mesh whose limbs and wings are bent
// on the graphics card, so all of them together cost two small draws.
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';

const TALL = 0.31; // a grown-up, next to lamps of 0.52

// ---- shapes
class Shape {
  points = []; faces = []; extra = [];
  // A tube through `rings` of [x, y, z, width, depth]; `more` is stored with every point.
  tube(rings, more, sides = 8) {
    const base = this.points.length;
    if (rings[0][1] > rings[rings.length - 1][1]) rings = [...rings].reverse(); // always built upwards, so it faces out
    rings.forEach(([x, y, z, w, d]) => {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        this.points.push([x + Math.cos(a) * w, y, z + Math.sin(a) * d]);
        this.extra.push(more);
      }
    });
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < sides; i++) {
        const a = base + r * sides + i; const b = base + r * sides + ((i + 1) % sides);
        this.faces.push([a, a + sides, b], [b, a + sides, b + sides]);
      }
    }
    for (const [start, flip] of [[base, false], [base + (rings.length - 1) * sides, true]]) {
      for (let i = 1; i < sides - 1; i++) this.faces.push(flip ? [start, start + i + 1, start + i] : [start, start + i, start + i + 1]);
    }
  }

  ball([x, y, z], [w, h, d], more, sides = 10, rows = 7) {
    const rings = [];
    for (let i = 0; i <= rows; i++) {
      const a = (i / rows) * Math.PI;
      rings.push([x, y - Math.cos(a) * h, z, Math.max(Math.sin(a), 0.02) * w, Math.max(Math.sin(a), 0.02) * d]);
    }
    this.tube(rings, more, sides);
  }

  build(names) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.points.flat()), 3));
    let at = 0;
    for (const [name, size] of names) {
      const from = at;
      g.setAttribute(name, new BufferAttribute(new Float32Array(this.extra.flatMap((e) => e.slice(from, from + size))), size));
      at += size;
    }
    g.setIndex(this.faces.flat());
    g.computeVertexNormals();
    return g;
  }
}

// `limb` is [kind, side]: 0 body, 1 leg, 2 arm, 3 head.
function addPerson(shape, who, look) {
  const part = (colour, kind = 0, side = 0) => [who, ...colour, kind, side];
  const { skin, top, legs, shoes = [0.06, 0.05, 0.05], hair, long, hat } = look;
  for (const s of [-1, 1]) {
    const x = s * 0.052;
    shape.tube([[x, 0.53, 0, 0.052, 0.058], [x, 0.40, 0.004, 0.047, 0.052], [x, 0.275, 0.004, 0.036, 0.040], [x, 0.15, -0.004, 0.032, 0.036], [x, 0.045, 0, 0.024, 0.026]], part(legs, 1, s));
    shape.tube([[x, 0.05, 0.004, 0.024, 0.030], [x, 0.03, 0.022, 0.030, 0.052], [x, 0, 0.026, 0.032, 0.058]], part(shoes, 1, s));
    const a = s * 0.112;
    shape.tube([[a - s * 0.012, 0.838, 0, 0.012, 0.016], [a, 0.815, 0, 0.030, 0.036], [a + s * 0.012, 0.70, 0, 0.029, 0.032], [a + s * 0.016, 0.62, 0.004, 0.025, 0.028]], part(top, 2, s));
    shape.tube([[a + s * 0.016, 0.625, 0.004, 0.021, 0.024], [a + s * 0.016, 0.50, 0.012, 0.017, 0.019], [a + s * 0.014, 0.455, 0.016, 0.018, 0.024], [a + s * 0.014, 0.42, 0.018, 0.010, 0.016]], part(skin, 2, s));
  }
  shape.tube([[0, 0.50, 0, 0.088, 0.062], [0, 0.57, 0, 0.092, 0.064], [0, 0.66, 0, 0.083, 0.056], [0, 0.77, 0, 0.108, 0.064], [0, 0.82, 0, 0.110, 0.056], [0, 0.848, 0, 0.055, 0.042]], part(top), 12);
  shape.tube([[0, 0.835, 0, 0.030, 0.032], [0, 0.89, 0.006, 0.028, 0.030]], part(skin));
  shape.ball([0, 0.935, 0.010], [0.047, 0.066, 0.055], part(skin, 3), 12, 8);
  shape.ball([0, 0.958, -0.006], [0.053, 0.052, 0.060], part(hair, 3), 12, 8);
  if (long) shape.tube([[0, 0.965, -0.035, 0.047, 0.030], [0, 0.87, -0.045, 0.050, 0.024], [0, 0.78, -0.050, 0.038, 0.016]], part(hair, 3));
  if (hat) shape.tube([[0, 0.955, 0, 0.125, 0.125], [0, 0.972, 0, 0.090, 0.090], [0, 1.03, 0, 0.018, 0.018]], part(hat, 3), 14);
}

const SKIN = [[0.55, 0.36, 0.25], [0.44, 0.28, 0.19], [0.66, 0.46, 0.34]];
const BLACK = [0.055, 0.045, 0.045];
// Who is on the island. `walk` is a path in island.dat; everyone else stands at `at`, facing `face`.
const PEOPLE = [
  { walk: 0, pace: 0.19, start: 0.15, skin: SKIN[0], top: [0.70, 0.30, 0.20], legs: [0.16, 0.20, 0.30], hair: BLACK },
  { walk: 1, pace: 0.17, start: 0.7, skin: SKIN[2], top: [0.86, 0.80, 0.68], legs: [0.24, 0.23, 0.22], hair: BLACK, long: true },
  { walk: 2, pace: 0.15, start: 0.4, skin: SKIN[1], top: [0.24, 0.40, 0.46], legs: [0.34, 0.29, 0.23], hair: BLACK },
  { walk: 3, pace: 0.09, start: 0.2, skin: SKIN[1], top: [0.78, 0.74, 0.62], legs: [0.30, 0.26, 0.20], hair: BLACK, hat: [0.72, 0.58, 0.34] },
  { at: [1.05, 1.09, 2.05], face: -2.36, skin: SKIN[0], top: [0.30, 0.34, 0.24], legs: [0.18, 0.20, 0.25], hair: BLACK },
  { at: [1.5, 0.32, 11.0], face: 0.35, skin: SKIN[2], top: [0.22, 0.30, 0.45], legs: [0.40, 0.36, 0.30], hair: BLACK, long: true },
];

// `kind`: 0 body, 1 or -1 a wing, 2 a leg.
function addGull(shape, who) {
  const white = [0.90, 0.89, 0.87]; const grey = [0.58, 0.61, 0.65]; const dark = [0.13, 0.13, 0.15];
  shape.tube([[0, 0, 0, 0.004, 0.004], [0, 0, 0, 0.004, 0.004]], [who, ...white, 0]);
  const start = shape.points.length;
  shape.tube([[0, -0.23, 0, 0.006, 0.006], [0, -0.17, 0, 0.026, 0.024], [0, -0.05, 0, 0.048, 0.044], [0, 0.05, 0, 0.044, 0.042], [0, 0.105, 0, 0.031, 0.032], [0, 0.145, 0, 0.032, 0.033], [0, 0.18, 0, 0.029, 0.030], [0, 0.21, 0, 0.012, 0.012]], [who, ...white, 0], 8);
  shape.tube([[0, 0.205, 0, 0.010, 0.010], [0, 0.262, 0, 0.002, 0.002]], [who, 0.90, 0.50, 0.10, 0], 5);
  for (let i = start; i < shape.points.length; i++) { const [x, y, z] = shape.points[i]; shape.points[i] = [x, z, y]; } // lie flat, beak forward
  const flat = (rows, colours, kind) => {
    const base = shape.points.length;
    rows.forEach(([x, y, front, back], r) => { shape.points.push([x, y, front], [x, y, back]); shape.extra.push([who, ...colours[r], kind], [who, ...colours[r], kind]); });
    for (let r = 0; r < rows.length - 1; r++) { const a = base + r * 2; shape.faces.push([a, a + 2, a + 1], [a + 1, a + 2, a + 3]); }
  };
  for (const s of [-1, 1]) flat([[s * 0.03, 0.02, 0.09, -0.07], [s * 0.18, 0.02, 0.12, -0.05], [s * 0.34, 0.02, 0.10, -0.03], [s * 0.45, 0.02, 0.04, -0.03], [s * 0.54, 0.02, -0.03, -0.05]], [grey, grey, grey, dark, dark], s);
  for (const s of [-1, 1]) shape.tube([[s * 0.022, -0.135, 0.012, 0.007, 0.012], [s * 0.022, -0.02, 0, 0.005, 0.005]], [who, 0.80, 0.52, 0.22, 2], 4);
  flat([[-0.05, 0, -0.27, -0.16], [0, 0.004, -0.29, -0.13], [0.05, 0, -0.27, -0.16]], [white, white, white], 0);
}
const GULLS = 7;
const FLYING = 0.46; // size in the air, a little large so they can be seen from afar
const STANDING = 0.27; // size next to people
// Places a gull can stand: x, height, z. Pier posts, lamps, roofs, a plaza block and the beach.
const PERCHES = [
  [1.34, 0.45, 11.4], [1.17, 0.45, 10.1], [1.625, 0.45, 9.45], [1.88, 0.82, 11.42], [0.5, 1.477, 6.9], [2.4, 1.5, 1.75], [-2.3, 1.426, 1.35], [-3.2, 1.47, 2.75],
  [5.3, 3.92, 3.0], [-5.5, 1.814, 2.9], [-1.42, 1.23, 1.0], [-1.0, 0.172, 9.2], [-2.2, 0.102, 9.0], [-3.2, 0.086, 8.7],
];
const between = (a, b) => a + Math.random() * (b - a);
const near = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)); // `to`, the short way round
// Keeps flights above the hill and the treetops.
const clear = (x, z) => 2.7 + 6.4 * Math.exp(-(x * x + (z + 5) * (z + 5)) / 20);

class Gull {
  constructor(taken, i) {
    Object.assign(this, { taken, at: [0, 0, 0], heading: between(0, 6.3), lean: 0, pitch: 0, fold: 0, flap: between(0, 6), power: 0.5, size: FLYING, way: Math.random() < 0.5 ? 1 : -1, sweep: between(0, 6.3), beat: between(0, 9) });
    if (i < 2) { this.perch = this.free(); this.at = [...PERCHES[this.perch]]; this.fold = 1; this.size = STANDING; this.rest(between(3, 9)); } else {
      this.at = this.somewhere(); this.speed = [this.way, 0, 0]; this.roam();
    }
  }

  free() {
    const open = PERCHES.map((_, i) => i).filter((i) => !this.taken.has(i));
    const i = open[Math.floor(Math.random() * open.length)];
    this.taken.add(i);
    return i;
  }

  // The next point of a loose, uneven loop over the island and the sea around it.
  somewhere() {
    if (Math.random() < 0.18) this.way = -this.way;
    this.sweep += this.way * between(0.5, 1.25);
    const reach = between(4.5, 12.5);
    const x = Math.cos(this.sweep) * reach; const z = Math.sin(this.sweep) * reach + 1;
    return [x, Math.max(between(3.0, 8.8), clear(x, z)), z];
  }

  leg(to, end, pace) {
    const far = Math.hypot(...to.map((v, k) => v - this.at[k]));
    this.hop = 0; // already part of where it is now
    this.trip = { from: [...this.at], start: [...this.speed], to, end, long: Math.max(far / pace, 1.6), t: 0 };
  }

  roam() {
    const to = this.somewhere(); const pace = between(0.95, 1.35);
    // Leave each point roughly along the loop, so one leg runs smoothly into the next.
    const a = this.sweep + this.way * (Math.PI / 2 + between(-0.35, 0.35));
    this.state = 'fly';
    this.leg(to, [Math.cos(a) * pace, between(-0.15, 0.15), Math.sin(a) * pace], pace);
  }

  land() {
    this.perch = this.free();
    const to = PERCHES[this.perch]; const dx = to[0] - this.at[0]; const dz = to[2] - this.at[2]; const d = Math.hypot(dx, dz) || 1;
    this.state = 'land';
    this.leg([...to], [(dx / d) * 0.22, -0.16, (dz / d) * 0.22], 0.95);
  }

  rest(long = between(8, 26)) {
    this.state = 'rest'; this.wait = long; this.glance = between(1, 3); this.facing = this.heading; this.speed = [0, 0, 0];
  }

  leave() {
    this.taken.delete(this.perch);
    const a = this.heading + between(-0.6, 0.6);
    this.sweep = Math.atan2(this.at[2] - 1, this.at[0]);
    this.speed = [Math.sin(a) * 0.5, 0.55, Math.cos(a) * 0.5];
    this.state = 'rise';
    const x = this.at[0] + Math.sin(a) * between(2, 3.2); const z = this.at[2] + Math.cos(a) * between(2, 3.2);
    this.leg([x, Math.max(this.at[1] + between(1.4, 2.4), clear(x, z)), z], [Math.sin(a) * 1.1, 0.2, Math.cos(a) * 1.1], 0.95);
  }

  step(dt, time) {
    const soft = (rate) => 1 - Math.exp(-dt * rate);
    let power; let pitch = 0; let lean = 0; let fold = 0; let size = FLYING;
    if (this.state === 'rest') {
      this.wait -= dt; this.glance -= dt;
      if (this.glance < 0) { this.facing = this.heading + between(-1.3, 1.3); this.glance = between(1.2, 5); this.nod = Math.random() < 0.35 ? 1.1 : 0; }
      this.nod = Math.max((this.nod ?? 0) - dt, 0);
      this.heading += (this.facing - this.heading) * soft(5);
      pitch = 0.30 - Math.sin(Math.min(this.nod, 1) * Math.PI) * 0.5;
      power = 0; fold = 1; size = STANDING;
      if (this.wait < 0) this.leave();
    } else {
      const { from, start, to, end, long } = this.trip;
      const u = Math.min((this.trip.t += dt) / long, 1); const u2 = u * u; const u3 = u2 * u;
      const h = [2 * u3 - 3 * u2 + 1, u3 - 2 * u2 + u, 3 * u2 - 2 * u3, u3 - u2];
      const d = [6 * u2 - 6 * u, 3 * u2 - 4 * u + 1, 6 * u - 6 * u2, 3 * u2 - 2 * u];
      const mix = (w, k, scale) => (w[0] * from[k] + w[1] * start[k] * long + w[2] * to[k] + w[3] * end[k] * long) / scale;
      const next = [0, 1, 2].map((k) => mix(h, k, 1));
      this.speed = [0, 1, 2].map((k) => mix(d, k, long));
      // Lift the middle of the leg over the hill, but not its ends.
      const middle = Math.min(u * 4, (1 - u) * 4, 1); const over = clear(next[0], next[2]) - 0.6 - next[1];
      this.hop = this.hop + (Math.max(over, 0) * middle - this.hop) * soft(1.6);
      this.at = [next[0], next[1] + this.hop * (this.state === 'land' ? h[0] : 1), next[2]];
      const [vx, vy, vz] = this.speed; const pace = Math.hypot(vx, vz);
      const want = near(this.heading, Math.atan2(vx, vz)); const turning = pace > 0.08 ? want - this.heading : 0;
      this.heading += turning * soft(6);
      lean = Math.max(-0.6, Math.min(0.6, -turning * 5));
      pitch = Math.max(-0.45, Math.min(0.5, Math.atan2(vy, Math.max(pace, 0.4)) * 0.7));
      const effort = Math.min(Math.max(Math.sin(time * 0.6 + this.beat) * 2.2 + 0.6 + vy * 2.2, 0.05), 1); // some wingbeats, then a glide
      power = effort;
      if (this.state === 'rise') { power = 1.25 - 0.3 * u; size = STANDING + (FLYING - STANDING) * u; }
      if (this.state === 'land') {
        const flare = Math.max((u - 0.72) / 0.28, 0); // tilt back and beat hard to stop
        size = FLYING - (FLYING - STANDING) * u; power = effort * (1 - flare) + 1.15 * flare; pitch += Math.sin(flare * Math.PI) * 0.65; fold = u > 0.985 ? 1 : 0;
      }
      if (u >= 1) {
        if (this.state === 'land') { this.at = [...to]; this.rest(); } else if (this.taken.size < 4 && this.state !== 'rise' && Math.random() < 0.3) this.land(); else this.roam();
      }
    }
    this.power += (power - this.power) * soft(6);
    this.lean += (lean - this.lean) * soft(3);
    this.pitch += (pitch - this.pitch) * soft(6);
    this.fold += (fold - this.fold) * soft(fold ? 7 : 12);
    this.size += (size - this.size) * soft(4);
    this.flap += dt * (this.state === 'rise' || (this.state === 'land' && this.power > 0.9) ? 13 : 8.5);
  }
}

// `size` is 1 for the island, and smaller for people in the miniature city.
export function createCrowd({ crowd: PEOPLE, walks, lamps, night, size = 1 }) {
  const count = PEOPLE.length;
  const where = PEOPLE.map(() => new Vector4()); // x, y, z, heading
  const doing = PEOPLE.map(() => new Vector4()); // step, stride, breathing, how brightly a lamp shines
  const lamp = PEOPLE.map(() => new Vector4()); // direction to the nearest lamp
  const crowd = new Shape();
  PEOPLE.forEach((look, i) => addPerson(crowd, i, look));
  const people = new Mesh(crowd.build([['who', 1], ['colour', 3], ['limb', 2]]), new ShaderMaterial({
    uniforms: { uWhere: { value: where }, uDoing: { value: doing }, uLamp: { value: lamp }, uNight: night },
    vertexShader: `attribute float who; attribute vec3 colour; attribute vec2 limb; uniform vec4 uWhere[${count}], uDoing[${count}], uLamp[${count}]; uniform float uNight; varying vec3 vColour;
      void bend(inout vec3 p, inout vec3 n, float y, float z, float a) { float c = cos(a), s = sin(a); p.yz -= vec2(y, z); p.yz = mat2(c, s, -s, c) * p.yz; p.yz += vec2(y, z); n.yz = mat2(c, s, -s, c) * n.yz; }
      void main() { int i = int(who + 0.5); vec4 w = uWhere[i], d = uDoing[i]; vec3 p = position, n = normal;
        float step = sin(d.x) * limb.y, lift = d.y;
        if (limb.x > 0.5 && limb.x < 1.5) { // legs: the knee folds as the foot swings forward
          float knee = smoothstep(0.31, 0.24, position.y); bend(p, n, 0.275, 0.0, knee * max(cos(d.x) * limb.y, 0.0) * 0.95 * lift);
          bend(p, n, 0.52, 0.0, -step * 0.46 * lift);
        } else if (limb.x > 1.5 && limb.x < 2.5) { // arms swing against the legs
          float elbow = smoothstep(0.66, 0.60, position.y); bend(p, n, 0.63, 0.0, -elbow * (0.22 + 0.30 * lift)); bend(p, n, 0.80, 0.0, step * 0.40 * lift);
        } else { p.x += d.z * 0.004; if (limb.x > 2.5) { float c = cos(d.z * 0.25), s = sin(d.z * 0.25); p.xz = mat2(c, -s, s, c) * p.xz; n.xz = mat2(c, -s, s, c) * n.xz; } }
        p.y += abs(cos(d.x)) * 0.016 * lift; p *= ${(TALL * size).toFixed(4)};
        float c = cos(w.w), s = sin(w.w); p.xz = mat2(c, -s, s, c) * p.xz; n.xz = mat2(c, -s, s, c) * n.xz; n = normalize(n);
        vec3 day = vec3(1.25, 0.86, 0.55) * max(dot(n, vec3(-0.745, 0.326, 0.582)), 0.0) + mix(vec3(0.30, 0.27, 0.22), vec3(0.50, 0.50, 0.58), n.y * 0.5 + 0.5);
        vec3 dark = mix(vec3(0.05, 0.055, 0.08), vec3(0.13, 0.17, 0.27), n.y * 0.5 + 0.5) + vec3(1.0, 0.62, 0.30) * max(dot(n, uLamp[i].xyz) * 0.75 + 0.25, 0.0) * d.w;
        vColour = sqrt(colour * mix(day, dark, uNight)) * mix(0.98, 0.86, uNight); gl_Position = projectionMatrix * modelViewMatrix * vec4(p + w.xyz, 1.0); }`,
    fragmentShader: 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }',
  }));
  people.frustumCulled = false;

  // ---- shadows on the ground: long at sunset, a soft patch at night
  const patches = new PlaneGeometry(1, 1);
  const shade = new BufferGeometry();
  shade.setAttribute('position', new BufferAttribute(new Float32Array(PEOPLE.flatMap((_, i) => [...patches.attributes.position.array].map((v, k) => (k % 3 === 2 ? i : v)))), 3));
  shade.setIndex(PEOPLE.flatMap((_, i) => [...patches.index.array].map((v) => v + i * 4)));
  const shadows = new Mesh(shade, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    uniforms: { uWhere: { value: where }, uNight: night },
    vertexShader: `uniform vec4 uWhere[${count}]; uniform float uNight; varying vec2 vAt; void main() { vec4 w = uWhere[int(position.z + 0.5)]; vAt = position.xy * 2.0; float t = position.y + 0.5;
      vec2 away = vec2(0.788, -0.616); vec2 long_ = away * (t * 0.86 - 0.03) + vec2(-away.y, away.x) * position.x * 0.12; vec2 round_ = position.xy * 0.19;
      vec2 o = mix(long_, round_, uNight) * ${size.toFixed(3)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(w.x + o.x, w.y + ${(0.012 * size).toFixed(4)}, w.z + o.y, 1.0); }`,
    fragmentShader: 'uniform float uNight; varying vec2 vAt; void main() { float r = mix(smoothstep(1.0, 0.45, abs(vAt.x)) * smoothstep(1.0, 0.1, vAt.y) * smoothstep(-1.0, -0.9, vAt.y), smoothstep(1.0, 0.2, length(vAt)), uNight); gl_FragColor = vec4(0.03, 0.03, 0.05, r * 0.5); }',
  }));
  shadows.frustumCulled = false;
  shadows.renderOrder = 3;

  function update(time) {
    PEOPLE.forEach((person, i) => {
      const w = where[i]; const d = doing[i];
      if (person.walk !== undefined) {
        // There and back, with a pause and a turn at each end.
        const { at, length } = walks[person.walk];
        const cross = length / person.pace; const rest = 5; const round = (cross + rest) * 2;
        let s = (time + person.start * round) % round;
        const back = s >= round / 2; if (back) s -= round / 2;
        const u = Math.min(s / cross, 1); const go = back ? 1 - u : u;
        const k = Math.min(go * (at.length - 1), at.length - 1.001); const j = Math.floor(k); const f = k - j;
        const a = at[j]; const b = at[j + 1];
        w.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, 0);
        let heading = Math.atan2(b[0] - a[0], b[2] - a[2]) + (back ? Math.PI : 0);
        const waiting = Math.max(s - cross, 0); heading += Math.PI * Math.min(Math.max((waiting - 3) / 1.6, 0), 1);
        w.w = heading;
        const walking = Math.min(s * 2, 1) * Math.min(Math.max((cross - s) * 2, 0), 1);
        d.set((go * length) / (TALL * size * 0.235), walking, waiting ? Math.sin(time * 0.7 + i) : 0, 0);
        if (back) d.x = -d.x;
      } else {
        w.set(...person.at, person.face + Math.sin(time * 0.13 + i) * 0.08);
        d.set(0, 0, Math.sin(time * 0.55 + i * 2), 0);
      }
      let best = 99;
      for (const [x, y, z] of lamps) {
        const dx = x - w.x; const dy = y - w.y - 0.2; const dz = z - w.z; const r = Math.hypot(dx, dy, dz);
        if (r < best) { best = r; lamp[i].set(dx / r, dy / r, dz / r, 0); }
      }
      d.w = Math.min(0.62 / (0.25 + (best * best) / (size * size)), 1.1);
    });
  }
  update(0);
  return { ground: [people, shadows], update };
}

export function createLife({ head, night, sky }) {
  const crowd = createCrowd({ crowd: PEOPLE, walks: head.walks, lamps: head.lamps, night });

  // ---- gulls
  const taken = new Set();
  const birds = Array.from({ length: GULLS }, (_, i) => new Gull(taken, i));
  const flying = birds.map(() => new Vector4()); // x, y, z, heading
  const wings = birds.map(() => new Vector4()); // flap, how much, lean, folded
  const poses = birds.map(() => new Vector4()); // pitch, size
  const flock = new Shape();
  birds.forEach((_, i) => addGull(flock, i));
  const gulls = new Mesh(flock.build([['who', 1], ['colour', 3], ['kind', 1]]), new ShaderMaterial({
    side: DoubleSide, uniforms: { uWhere: { value: flying }, uDoing: { value: wings }, uPose: { value: poses }, uNight: night },
    vertexShader: `attribute float who, kind; attribute vec3 colour; uniform vec4 uWhere[${GULLS}], uDoing[${GULLS}], uPose[${GULLS}]; uniform float uNight; varying vec3 vColour; varying vec3 vWorld; ${sky}
      void main() { int i = int(who + 0.5); vec4 w = uWhere[i], d = uDoing[i], q = uPose[i]; vec3 p = position;
        float out_ = abs(p.x); float a = kind * (sin(d.x) * 0.55 * d.y + 0.16), b = kind * (sin(d.x - 0.9) * 0.75 * d.y - 0.20);
        if (kind > 1.5) p.y = mix(-0.02, p.y, d.w); // legs stay tucked in until it lands
        else if (abs(kind) > 0.5) {
          float inner = min(out_, 0.2), outer = max(out_ - 0.2, 0.0);
          vec3 open = vec3(kind * (inner * cos(a) + outer * cos(a + b)), p.y + (inner * sin(a) + outer * sin(a + b)) * kind, p.z);
          vec3 shut = vec3(kind * (0.060 - out_ * 0.080), 0.030 + (p.z < 0.0 ? -0.022 : 0.030) * (1.0 - out_ * 1.3), 0.075 - out_ * 0.62 + p.z * 0.10); // laid along the back
          p = mix(open, shut, d.w);
        } else { // standing: a plump body, and the head up on its neck
          p.xy *= 1.0 + 0.22 * d.w * smoothstep(-0.16, -0.05, p.z) * smoothstep(0.10, 0.02, p.z);
          float neck = smoothstep(0.05, 0.13, p.z) * d.w; p.y += neck * 0.085; p.z -= neck * 0.062;
        }
        float cp = cos(q.x), sp = sin(q.x); if (kind < 1.5) p.yz = vec2(p.y * cp + p.z * sp, p.z * cp - p.y * sp);
        p.y += 0.135 * d.w; p *= q.y; float cl = cos(d.z), sl = sin(d.z); p.xy = mat2(cl, sl, -sl, cl) * p.xy; float c = cos(w.w), s = sin(w.w); p.xz = mat2(c, -s, s, c) * p.xz; vWorld = (modelMatrix * vec4(p + w.xyz, 1.0)).xyz;
        float lit = 0.80 + 0.20 * clamp(position.y * 14.0, -1.0, 1.0) - 0.16 * d.w * smoothstep(0.02, -0.03, position.y) * step(abs(kind), 0.5); vec3 c2 = mix(colour * vec3(1.03, 0.93, 0.85) * lit, colour * vec3(0.30, 0.36, 0.50), uNight);
        vec3 far = vWorld - cameraPosition; float l = length(far); vColour = mix(c2, skyColour(vec3(far.x / l, 0.02, far.z / l), uNight), 1.0 - exp(-l * 0.0045));
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`,
    fragmentShader: 'varying vec3 vColour; void main() { gl_FragColor = vec4(vColour, 1.0); }',
  }));
  gulls.frustumCulled = false;

  let before = 0;
  function update(time) {
    crowd.update(time);
    let left = Math.min(Math.max(time - before, 0), 60); before = time;
    while (left > 0) { const dt = Math.min(left, 0.05); left -= dt; for (const bird of birds) bird.step(dt, time - left); }
    birds.forEach((bird, i) => {
      flying[i].set(...bird.at, bird.heading);
      wings[i].set(bird.flap, bird.power, bird.lean, bird.fold);
      poses[i].set(bird.pitch, bird.size, 0, 0);
    });
  }
  update(0);
  return { ground: crowd.ground, air: gulls, birds, update };
}
