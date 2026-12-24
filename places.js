// The dojo, the observatory and the city, built to be seen from the inside.
// Light is worked out ahead of time, as on the rest of the island. Colour comes from
// close-up materials, so walls and floors stay sharp when someone stands next to them.
import { BufferAttribute, BufferGeometry, DataArrayTexture, FrontSide, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, RepeatWrapping, ShaderMaterial, Sphere, Vector3 } from 'three';
import { createCrowd } from './life.js';

const PARTS = 16;
const turnAbout = (pivot, axis, angle) => new Matrix4().makeTranslation(...pivot).multiply(new Matrix4().makeRotationAxis(axis, angle)).multiply(new Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
const UP = new Vector3(0, 1, 0);

async function pixels(url) {
  const picture = await createImageBitmap(await (await fetch(url)).blob());
  const sheet = document.createElement('canvas');
  sheet.width = picture.width; sheet.height = picture.height;
  const pen = sheet.getContext('2d', { willReadFrequently: true });
  pen.drawImage(picture, 0, 0);
  return pen.getImageData(0, 0, picture.width, picture.height);
}

export async function createPlaces({ renderer, island, night, time, SKY, HAZE, TO_SCREEN, ASSETS, addSolid, extras, phone, loader }) {
  const small = phone ? '-s' : '';
  const names = ['dojo', 'dome', 'city'];
  const light = async (file) => { const t = await loader.loadAsync(ASSETS + file); t.minFilter = LinearMipmapLinearFilter; t.flipY = false; return t; };
  const [packed, colour, gloss, meadow, meadowLook, ...lights] = await Promise.all([
    fetch(`${ASSETS}places.dat`).then((r) => { if (!r.ok) throw new Error('The places could not be loaded'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }),
    pixels(`${ASSETS}tiles.webp`), pixels(`${ASSETS}tiles-gloss.webp`), pixels(`${ASSETS}grass.webp`), light('grass.webp'),
    ...names.flatMap((n) => [light(`light-${n}-day${small}.webp`), light(`light-${n}-night${small}.webp`)]),
  ]);

  const side = colour.width; const layers = colour.height / side;
  for (let i = 0; i < colour.data.length; i += 4) colour.data[i + 3] = gloss.data[i];
  const tiles = new DataArrayTexture(new Uint8Array(colour.data.buffer), side, side, layers);
  tiles.wrapS = tiles.wrapT = RepeatWrapping;
  tiles.magFilter = LinearFilter; tiles.minFilter = LinearMipmapLinearFilter;
  tiles.generateMipmaps = true;
  tiles.anisotropy = Math.min(phone ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  tiles.needsUpdate = true;

  const headLength = new DataView(packed).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(packed, 4, headLength)));
  const part = ([at, count], Kind) => { // stored as differences, in byte planes
    const from = new Uint8Array(packed, 4 + headLength + at[0], at[1]);
    const [rows, width, bytes] = count; const out = new Kind(rows * width); const n = rows * width;
    for (let c = 0; c < width; c++) for (let i = 0, value = 0, k = c * rows; i < rows; i++, k++) {
      let z = from[k]; if (bytes > 1) z |= from[k + n] << 8; if (bytes > 2) z |= from[k + 2 * n] << 16;
      value += z & 1 ? -((z + 1) >> 1) : z >> 1; out[i * width + c] = value;
    }
    return out;
  };

  const page = { value: 0 };
  const places = {};
  names.forEach((name, i) => {
    const place = head.places[name];
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(part(place.data.position, Uint16Array), 4, true)); // x, y, z, moving part
    g.setAttribute('spot', new BufferAttribute(part(place.data.light, Uint16Array), 2, true)); // where on the light map
    g.setAttribute('uv', new BufferAttribute(part(place.data.uv, Int16Array), 2, false));
    g.setAttribute('face', new BufferAttribute(part(place.data.face, Int8Array), 4, false)); // direction, material
    g.setAttribute('tint', new BufferAttribute(part(place.data.tint, Uint8Array), 4, true));
    g.setAttribute('glow', new BufferAttribute(part(place.data.glow, Uint8Array), 4, true));
    g.setIndex(new BufferAttribute(part(place.data.index, Uint32Array), 1));
    const moves = Array.from({ length: PARTS }, () => new Matrix4());
    const material = new ShaderMaterial({
      side: FrontSide,
      uniforms: { uDay: { value: lights[i * 2] }, uDark: { value: lights[i * 2 + 1] }, uMost: { value: new Vector3(...place.most, 0) }, uTiles: { value: tiles }, uMoves: { value: moves }, uNight: night, uTime: time, uPage: page },
      vertexShader: `attribute vec2 spot; attribute vec4 face, tint, glow; uniform mat4 uMoves[${PARTS}]; varying vec3 vWorld, vNormal, vTint, vUv; varying vec2 vSpot, vGlow;
        void main() { vec3 p = position.xyz * vec3(${place.span.join(', ')}) + vec3(${place.lo.join(', ')}); int k = int(tint.a * 255.0 + 0.5); vec3 n = face.xyz / 127.0;
          if (k > 0) { p = (uMoves[k] * vec4(p, 1.0)).xyz; n = mat3(uMoves[k]) * n; }
          vNormal = mat3(modelMatrix) * n; vTint = tint.rgb * 2.5; vUv = vec3(uv / 512.0, face.w); vSpot = spot; vGlow = glow.xy * 2.0;
          ${TO_SCREEN} }`,
      fragmentShader: `precision highp sampler2DArray; uniform sampler2D uDay, uDark; uniform sampler2DArray uTiles; uniform vec3 uMost; uniform float uPage, uTime; varying vec3 vNormal, vTint, vUv; varying vec2 vSpot, vGlow; ${HAZE}
        float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
        vec3 curve(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        void main() {
          float layer = floor(vUv.z + 0.5); vec2 at = vUv.xy;
          if (layer == 22.0) at.x += 0.5 * step(1.0 - at.y, uPage * 1.02 - 0.01);
          vec4 t = texture(uTiles, vec3(at, layer)); if (layer == 6.0) t.rgb = mix(t.rgb, textureLod(uTiles, vec3(at, layer), 9.0).rgb, 0.65); // calmer paint and steel
          vec3 base = pow(t.rgb, vec3(2.2)) * vTint;
          vec3 d = texture2D(uDay, vSpot).rgb, k = texture2D(uDark, vSpot).rgb; d = d * d * uMost.x * 1.45; k = k * k * uMost.y * 2.7;
          vec3 lit = mix(d, k, uNight);
          vec3 c = base * lit;
          vec3 n = normalize(vNormal), eye = normalize(vWorld - cameraPosition); float edge = pow(1.0 - max(dot(-eye, n), 0.0), 5.0);
          bool front = layer > 13.5 && layer < 17.5;
          #ifndef MIRROR
          if ((front || layer == 18.0) && t.a > 0.01) { // windows: sky by day, rooms with the lights on by night
vec3 r = reflect(eye, n); vec3 sky = pow(skyColour(vec3(r.x, abs(r.y), r.z), uNight), vec3(2.2));
            // Behind every window is a room: follow the line of sight to the wall, floor or ceiling it meets.
            float many = front ? 4.0 : 2.0; vec2 cell = floor(at * many), in_ = fract(at * many); float h = hash(cell + layer * 7.0), h2 = hash(cell * 1.7 + 3.1);
            vec3 room = front ? vec3(0.115, 0.12, 0.13) : vec3(0.20, 0.165, 0.17); vec3 from = vec3(in_.x, 1.0 - in_.y, 0.0) * room;
            vec3 go = vec3(dot(eye, vec3(n.z, 0.0, -n.x)), eye.y, max(-dot(eye, n), 0.02)); go.xy += step(abs(go.xy), vec2(1e-4)) * 2e-4;
            vec3 reach = vec3((step(0.0, go.xy) * room.xy - from.xy) / go.xy, room.z / go.z); float far = min(reach.x, min(reach.y, reach.z)); vec3 hit = (from + go * far) / room;
            vec3 paint = mix(vec3(0.72, 0.62, 0.48), vec3(0.50, 0.58, 0.62), step(0.62, h)) * (0.7 + 0.5 * h2);
            if (reach.y <= far) paint = go.y > 0.0 ? vec3(0.8) + vec3(5.0) * step(abs(hit.x - 0.5), 0.30) * step(abs(hit.z - 0.45), 0.10) : vec3(0.26, 0.17, 0.10);
            else if (reach.z <= far || !front) { // the far wall has shelves in a shop, and a cupboard or a picture at home
              if (front) { vec2 b = abs(hit.xy - vec2(0.25 + 0.5 * h2, 0.36)); paint *= mix(1.0, 0.32 + 0.4 * h, step(b.x, 0.14) * step(b.y, 0.30 - 0.15 * h)); }
              else {
                // Shelves of goods on some walls, a plain wall with a counter and a picture in the others.
                float along = reach.z <= far ? hit.x * room.x : hit.z * room.z + 0.5; vec2 goods = vec2(along * 62.0, hit.y * 5.2); float g = hash(floor(goods) + cell * 9.0);
                vec3 pack_ = mix(mix(vec3(0.62, 0.16, 0.10), vec3(0.80, 0.56, 0.20), fract(g * 5.0)), mix(vec3(0.12, 0.30, 0.26), vec3(0.72, 0.68, 0.58), fract(g * 9.0)), step(0.5, g));
                vec3 wall = paint * 0.55; vec3 shelves = mix(vec3(0.10, 0.060, 0.035), pack_ * 0.75, step(0.14, fract(goods.x)) * step(0.14, fract(goods.y)) * step(fract(goods.y), 0.36 + 0.34 * fract(g * 3.7)) * step(0.22, g));
                shelves = mix(shelves, vec3(0.30, 0.18, 0.10), step(fract(goods.y), 0.10));
                wall = mix(wall, vec3(0.22, 0.12, 0.065), step(hit.y, 0.40)) * (0.8 + 0.2 * step(0.06, fract(along * 26.0 + 0.5 * step(0.4, hit.y))));
                paint = h2 > 0.28 ? shelves : mix(wall, vec3(0.16, 0.24, 0.26), step(abs(hit.x - 0.5), 0.17) * step(abs(hit.y - 0.62), 0.13));
                if (hit.y < 0.34 && reach.z <= far) paint = vec3(0.34, 0.20, 0.11) * (hit.y > 0.31 ? 1.9 : 0.8);
              }
            }
            float lamps_ = front ? step(0.52, h) : 1.0; vec3 glowing = mix(vec3(1.0, 0.62, 0.30), vec3(0.78, 0.90, 1.0), front ? step(0.80, h2) : 0.0);
            vec3 inner = paint * (glowing * lamps_ * mix(front ? 0.10 : 0.24, front ? 1.0 : 0.95, uNight) + lit * mix(0.10, 0.02, uNight)) * (1.0 - 0.40 * hit.z) * (0.62 + 0.5 * hit.y);
            if (front && h2 < 0.40) { float blind = step(in_.y, 0.28 + h * 0.5); inner = mix(inner, vec3(0.75, 0.68, 0.56) * (lit * 0.35 + glowing * lamps_ * 0.42 * uNight), blind); } // a blind, partly down
            vec3 glass = inner * (1.0 - edge) + sky * (0.10 + 0.80 * edge) * mix(0.85, 0.9, uNight);
            c = mix(c, glass, t.a);
          } else
          #endif
          c += (0.03 + edge * 0.55) * t.a * lit * 0.55;
          c += base * mix(vGlow.x, vGlow.y, uNight) * 1.35 * (layer == 18.0 ? 1.0 - t.a : 1.0);
          float m = max(max(c.r, c.g), max(c.b, 1e-5)); c = curve(c) * 0.45 + 0.55 * c / m * curve(vec3(m));
          c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          gl_FragColor = vec4(finish(c), 1.0);
        }`,
    });
    const mesh = addSolid(g, material);
    g.boundingSphere = new Sphere(new Vector3(...place.lo.map((v, k) => v + place.span[k] / 2)), Math.hypot(...place.span) / 2 + 0.3);
    const index = Object.fromEntries(place.parts.map((p, n) => [p.name, n + 1]));
    const pivots = Object.fromEntries(place.parts.map((p) => [p.name, p.pivot]));
    places[name] = {
      ...place, mesh, moves, pivots,
      move(partName, matrix) { moves[index[partName]].copy(matrix); },
      turn(partName, axis, angle) { moves[index[partName]].copy(turnAbout(pivots[partName], axis, angle)); },
    };
  });

  // ---- where people can walk, and where grass grows
  const flat = meadow.width; const mask = new Uint8Array(flat * flat);
  for (let i = 0; i < mask.length; i++) mask[i] = meadow.data[(i + 2 * flat * flat) * 4];
  places.grass = { mask, size: flat, texture: meadowLook };
  places.ground = { ...head.ground, values: part(head.ground.data, Uint32Array) };

  // ---- things that move by themselves
  const { dojo, dome, city } = places;
  const across = (angle) => new Vector3(Math.cos(angle), 0, -Math.sin(angle)); // a level axis, turned like its place
  const kicks = { drum: 9, bag: 9, dummy: 9 }; // seconds since each was hit
  const doors = { dojo: 0, dome: 0 }; // 0 closed, 1 open
  const spin = { scope: 0, wanted: 0 };
  let before = 0;
  const cars = ['car0', 'car1', 'car2', 'car3'].map((name, i) => ({ name, along: i * 1.13, speed: 0.17 }));
  const { ring, turned, at: middle } = city; // the block that cars drive around, in the city's own directions
  const lane = (s) => { // a rounded rectangle, driven on the left
    const [w, h] = ring; const r = 0.085; const straight = [2 * (h - r), 2 * (w - r), 2 * (h - r), 2 * (w - r)]; const bend = (Math.PI / 2) * r;
    let left = ((s % city.lap) + city.lap) % city.lap;
    const corner = [[w, -h + r], [w - r, h], [-w, h - r], [-w + r, -h]]; const way = [Math.PI / 2, Math.PI, -Math.PI / 2, 0];
    for (let k = 0; k < 4; k++) {
      const [x, y] = corner[k]; const a = way[k];
      if (left < straight[k]) return [x + Math.cos(a) * left, y + Math.sin(a) * left, a];
      left -= straight[k];
      const ex = x + Math.cos(a) * straight[k]; const ey = y + Math.sin(a) * straight[k];
      if (left < bend) { const b = left / r; const cx = ex + Math.cos(a + Math.PI / 2) * r; const cy = ey + Math.sin(a + Math.PI / 2) * r; return [cx + Math.cos(a - Math.PI / 2 + b) * r, cy + Math.sin(a - Math.PI / 2 + b) * r, a + b]; }
      left -= bend;
    }
    return [corner[0][0], corner[0][1], way[0]];
  };
  dojo.axis = Vector3;
  city.lap = 2 * (2 * (ring[0] - 0.085) + 2 * (ring[1] - 0.085)) + 2 * Math.PI * 0.085;
  const toWorld = (x, y) => [middle[0] + Math.cos(turned) * x - Math.sin(turned) * y, middle[1], middle[2] - (Math.sin(turned) * x + Math.cos(turned) * y)];
  const walkerAt = new Vector3(99, 0, 99);

  // People on the pavements, at the city's size.
  const strolls = city.strolls.map((points) => {
    const at = []; let length = 0;
    for (let k = 0; k < points.length - 1; k++) { const [a, b] = [points[k], points[k + 1]]; length += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    for (let i = 0; i < 40; i++) {
      let s = (i / 39) * length; let k = 0; let d;
      while (k < points.length - 2 && s > (d = Math.hypot(points[k + 1][0] - points[k][0], points[k + 1][1] - points[k][1]))) { s -= d; k += 1; }
      d = Math.hypot(points[k + 1][0] - points[k][0], points[k + 1][1] - points[k][1]);
      const [x, y, z] = toWorld(points[k][0] + ((points[k + 1][0] - points[k][0]) * s) / d, points[k][1] + ((points[k + 1][1] - points[k][1]) * s) / d);
      at.push([x, y + city.floor, z]);
    }
    return { length, at };
  });
  const LOOKS = [[[0.55, 0.36, 0.25], [0.75, 0.20, 0.16], [0.16, 0.18, 0.24]], [[0.44, 0.28, 0.19], [0.20, 0.34, 0.55], [0.30, 0.27, 0.24], true], [[0.66, 0.46, 0.34], [0.86, 0.70, 0.30], [0.15, 0.16, 0.20]], [[0.50, 0.32, 0.22], [0.85, 0.84, 0.80], [0.26, 0.32, 0.44], true], [[0.40, 0.26, 0.18], [0.22, 0.42, 0.32], [0.38, 0.34, 0.28]], [[0.60, 0.42, 0.30], [0.36, 0.24, 0.42], [0.12, 0.12, 0.15], true]];
  const crowd = createCrowd({
    night, walks: strolls, lamps: city.lamps, size: 0.225,
    crowd: strolls.map((_, i) => { const [skin, top, legs, long] = LOOKS[i % LOOKS.length]; return { walk: i, pace: 0.05 + (i % 3) * 0.008, start: (i * 0.37) % 1, skin, top, legs, long, hair: [0.055, 0.045, 0.045] }; }),
  });
  island.add(...crowd.ground);
  for (const mesh of crowd.ground) mesh.visible = false;

  extras.push((now) => {
    const dt = Math.min(Math.max(now - before, 0), 0.1); before = now;
    for (const key of Object.keys(kicks)) kicks[key] += dt;
    const swing = (key, size, rate, fade) => (kicks[key] < 6 ? Math.sin(kicks[key] * rate) * size * Math.exp(-kicks[key] * fade) : 0);
    dojo.turn('bag', places.push ?? across(dojo.turned), swing('bag', 0.42, 5.2, 0.75));
    dojo.turn('drum', across(dojo.turned - 0.75), swing('drum', 0.045, 46, 6));
    dojo.turn('dummy', UP, swing('dummy', 0.22, 17, 3.4));
    for (const [name, way] of [['doorL', -1], ['doorR', 1]]) dojo.move(name, new Matrix4().makeTranslation(across(dojo.turned).multiplyScalar(way * 0.232 * doors.dojo)));
    dome.turn('door', UP, doors.dome * 1.85);
    // Two robots trade blows.
    for (const [tag, face, phase] of [['red', Math.PI / 2 + 0.1, 0], ['blue', -Math.PI / 2 + 0.1, 1.55]]) {
      const a = dojo.turned + face; const forward = new Vector3(Math.sin(a), 0, Math.cos(a)); const beat = (now * 0.9 + phase) % 3.1;
      const jab = (s) => Math.max(0, 1 - Math.abs(beat - s) / 0.16); const left = jab(0.5) + jab(1.7); const right = jab(0.85);
      const hop = new Matrix4().makeTranslation(forward.x * (0.012 * Math.sin(now * 2.1 + phase) + 0.016 * (left + right)), 0.004 * Math.abs(Math.sin(now * 5 + phase)), forward.z * (0.012 * Math.sin(now * 2.1 + phase) + 0.016 * (left + right)));
      dojo.move(`${tag}-legs`, hop);
      const body = hop.clone().multiply(turnAbout(dojo.pivots[`${tag}-top`], UP, (right - left) * 0.42 + 0.05 * Math.sin(now * 2.6 + phase)));
      dojo.move(`${tag}-top`, body);
      for (const [arm, force] of [['left', left], ['right', right]]) dojo.move(`${tag}-${arm}`, body.clone().multiply(new Matrix4().makeTranslation(forward.x * force * 0.045, force * 0.012, forward.z * force * 0.045)));
    }
    spin.scope += (spin.wanted - spin.scope) * (1 - Math.exp(-dt * 0.9));
    dome.turn('scope', UP, spin.scope);
    dome.turn('planet0', UP, now * 0.9); dome.turn('planet1', UP, now * 0.5); dome.turn('planet2', UP, now * 0.27);
    page.value += (places.dark - page.value) * (1 - Math.exp(-dt * 3.2));
    // Cars slow down for whoever is in front of them.
    cars.forEach((car, i) => {
      const [x, y, a] = lane(car.along); const [wx, wy, wz] = toWorld(x, y); const heading = a + turned;
      const fx = Math.cos(heading); const fz = -Math.sin(heading); const dx = walkerAt.x - wx; const dz = walkerAt.z - wz;
      const ahead = dx * fx + dz * fz; const aside = Math.abs(dx * fz - dz * fx);
      let want = ahead > 0 && ahead < 0.30 && aside < 0.07 ? 0 : 0.17;
      const next = cars[(i + 1) % cars.length]; if ((((next.along - car.along) % city.lap) + city.lap) % city.lap < 0.28) want = 0;
      car.speed += (want - car.speed) * (1 - Math.exp(-dt * 4)); car.along += car.speed * dt; car.x = wx; car.z = wz; car.a = heading;
      const pivot = city.pivots[car.name];
      city.move(car.name, new Matrix4().makeTranslation(wx, wy + city.road, wz).multiply(new Matrix4().makeRotationY(heading - city.parked)).multiply(new Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2])));
    });
    if (crowd.ground[0].visible) crowd.update(now);
  });
  return Object.assign(places, { tiles, kicks, doors, spin, cars, walkerAt, dark: 0, push: null, crowd });
}
