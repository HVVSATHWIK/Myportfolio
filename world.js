import {
  AddEquation, BufferAttribute, BufferGeometry, CircleGeometry, CustomBlending, CylinderGeometry, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, Points, RepeatWrapping, Scene, ShaderMaterial, Sphere, SphereGeometry, TextureLoader, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { createLife } from './life.js';
import { SCENES } from './scenes.js';

const ASSETS = 'assets/island/';
const PROJECTOR = new Vector3(0, 1.36, 1);

// All light on the island was computed ahead of time, once at sunset and once at
// night, and stored in textures. The graphics card only blends the two, so there
// are no lights or shadows to work out while the page is running.
const SKY = /* glsl */`
  const vec3 SUN = vec3(-0.745, 0.062, 0.60);
  vec3 skyColour(vec3 d, float night) {
    float h = max(d.y, 0.0);
    float toSun = max(dot(d, normalize(SUN)), 0.0);
    vec3 day = mix(vec3(0.93, 0.70, 0.55), vec3(0.62, 0.62, 0.70), smoothstep(0.0, 0.24, h));
    day = mix(day, vec3(0.27, 0.42, 0.62), smoothstep(0.14, 0.75, h));
    day += (vec3(1.0, 0.80, 0.56) - day) * (0.62 * pow(toSun, 7.0) * (1.0 - h) + 0.38 * pow(toSun, 90.0));
    vec3 dark = mix(vec3(0.115, 0.175, 0.29), vec3(0.030, 0.052, 0.115), smoothstep(0.0, 0.5, h));
    dark += vec3(0.05, 0.05, 0.08) * pow(toSun, 3.0) * (1.0 - h);
    return mix(day, dark, night);
  }`;
const GRAIN = /* glsl */`
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) / 255.0 - 0.5 / 255.0; }`;

async function readIsland() {
  const answer = await fetch(`${ASSETS}island.dat`);
  if (!answer.ok) throw new Error('The island could not be loaded');
  const bytes = await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const headLength = new DataView(bytes).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, headLength)));
  const slice = (name) => new Uint8Array(bytes, 4 + headLength + head.parts[name][0], head.parts[name][1]);
  // Numbers are stored as differences, split into byte planes, because that compresses well.
  const undo = (name, points, width, Kind) => {
    const from = slice(name);
    const n = points * width;
    const out = new Kind(n);
    for (let c = 0; c < width; c++) {
      let value = 0;
      for (let i = 0, k = c * points; i < points; i++, k++) {
        const z = from[k] | (from[k + n] << 8) | (from[k + 2 * n] << 16);
        value += z & 1 ? -((z + 1) >> 1) : z >> 1;
        out[i * width + c] = value;
      }
    }
    return out;
  };
  const colours = (name, points) => {
    const from = slice(name);
    const out = new Uint8Array(points * 4);
    for (let c = 0; c < 4; c++) for (let i = 0, v = 0; i < points; i++) out[i * 4 + c] = v = (v + from[c * points + i]) & 255;
    return out;
  };
  const geometry = (name) => {
    const [points, corners] = head.parts[name];
    const flat = undo(`${name}.pos`, points, 3, Uint16Array);
    const padded = new Uint16Array(points * 4); // Graphics cards want 4-number steps.
    for (let i = 0; i < points; i++) padded.set([flat[i * 3], flat[i * 3 + 2], 65535 - flat[i * 3 + 1]], i * 4);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(padded, 4, true));
    g.setIndex(new BufferAttribute(undo(`${name}.index`, corners, 1, points > 65535 ? Uint32Array : Uint16Array), 1));
    if (head.parts[`${name}.uv`]) g.setAttribute('uv', new BufferAttribute(undo(`${name}.uv`, points, 2, Uint16Array), 2, true));
    if (head.parts[`${name}.rock`]) {
      const from = slice(`${name}.rock`); const out = new Uint8Array(points * 4); // rock, side, unused, unused
      for (let c = 0; c < 2; c++) for (let i = 0, v = 0; i < points; i++) out[i * 4 + c] = v = (v + from[c * points + i]) & 255;
      g.setAttribute('rock', new BufferAttribute(out, 4, true));
    }
    if (head.parts[`${name}.day`]) {
      g.setAttribute('day', new BufferAttribute(colours(`${name}.day`, points), 4, true));
      g.setAttribute('night', new BufferAttribute(colours(`${name}.night`, points), 4, true));
    }
    return g;
  };
  return { head, geometry };
}

export async function createWorld(canvas, { moving, onReady }) {
  const small = matchMedia('(max-width: 59.99rem)');
  const phone = Math.min(screen.width, screen.height) < 600;
  const weak = phone || (navigator.hardwareConcurrency ?? 8) <= 4 || (navigator.deviceMemory ?? 8) <= 4;
  const renderer = new WebGLRenderer({ canvas, antialias: !phone, powerPreference: 'low-power', stencil: false });
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const software = /swiftshader|llvmpipe|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');

  const loader = new TextureLoader();
  const load = async (file, repeat) => {
    const texture = await loader.loadAsync(ASSETS + file);
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = weak ? 2 : 8;
    if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
    return texture;
  };
  const size = weak ? '-s' : '';
  const ground = phone ? '-s' : ''; // The ground is seen from close by, so only phones get the small one.
  const [{ head, geometry }, ...maps] = await Promise.all([
    readIsland(),
    load(`terrain-day${ground}.webp`), load(`terrain-night${ground}.webp`), load(`build-day${size}.webp`), load(`build-night${size}.webp`),
    load('clouds.webp', true), load('waves.webp', true), load('shallows.webp'), load('veer.webp'), load('veer-depth.webp'), load('stone.webp', true),
  ]);
  const [terrainDay, terrainNight, buildDay, buildNight, clouds, waves, shallows, photo, depth, stone] = maps;

  const time = { value: 0 };
  const night = { value: 0 };
  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.3, 400);
  const island = new Group(); // Everything that turns when dragged. The sky and sea are not in it.
  scene.add(island);

  // ---- the island
  const PLACE = `vec3 p = position * ${head.span.toFixed(1)} + vec3(${head.lo[0].toFixed(1)}, ${head.lo[2].toFixed(1)}, ${(-head.lo[1] - head.span).toFixed(1)});`;
  const HAZE = /* glsl */`
    uniform float uNight; varying vec3 vWorld; ${SKY} ${GRAIN}
    vec3 finish(vec3 c) {
      #ifdef MIRROR
        if (vWorld.y > 0.02) discard;
      #endif
      vec3 away = vWorld - cameraPosition; float far = length(away);
      return mix(c, skyColour(vec3(away.x / far, 0.02, away.z / far), uNight), 1.0 - exp(-far * mix(0.0045, 0.0030, uNight))) + grain(gl_FragCoord.xy);
    }`;
  const TO_SCREEN = /* glsl */`
    vec4 w = modelMatrix * vec4(p, 1.0); 
    #ifdef MIRROR
      w.y = -w.y;
    #endif
    vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;`;
  const baked = (dayMap, nightMap) => new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uDay: { value: dayMap }, uDark: { value: nightMap }, uNight: night, uTime: time },
    vertexShader: `uniform float uTime; varying vec2 vUv; varying vec3 vWorld;
      void main() { ${PLACE} vUv = uv;
        vec2 b = (p.xz - vec2(2.35, 10.2)) * vec2(1.0, 0.62); // the boat rocks on the water
        if (dot(b, b) < 0.34 && p.x > 1.93 && p.y > -0.3 && p.y < 0.6) p.y += sin(uTime * 1.3 + p.z * 0.9) * 0.022;
        ${TO_SCREEN} }`,
    fragmentShader: `uniform sampler2D uDay, uDark; varying vec2 vUv; ${HAZE}
      void main() { gl_FragColor = vec4(finish(mix(texture2D(uDay, vUv).rgb, texture2D(uDark, vUv).rgb, uNight)), 1.0); }`,
  });
  // The ground is the same, with a fine stone grain over bare rock, so cliffs stay crisp up close.
  const groundMaterial = baked(terrainDay, terrainNight);
  groundMaterial.uniforms.uStone = { value: stone };
  groundMaterial.uniforms.uClose = { value: 0 }; // 1 while someone walks on it
  groundMaterial.vertexShader = groundMaterial.vertexShader.replace('varying vec2 vUv;', 'attribute vec4 rock; varying vec2 vRock; varying vec3 vHome; varying vec2 vUv;').replace('vUv = uv;', 'vUv = uv; vRock = rock.xy; vHome = p;');
  groundMaterial.fragmentShader = groundMaterial.fragmentShader.replace('varying vec2 vUv;', 'uniform sampler2D uStone; uniform float uClose; varying vec2 vRock; varying vec3 vHome; varying vec2 vUv;').replace(/void main\(\)[^]*$/, `
    void main() {
      vec3 c = mix(texture2D(uDay, vUv).rgb, texture2D(uDark, vUv).rgb, uNight);
      if (vRock.x > 0.02) {
        vec2 at = vHome.xy * vec2(1.0, -1.0); vec2 other = vec2(vHome.z, -vHome.y);
        float facing = smoothstep(0.35, 0.65, vRock.y);
        float s = mix(texture2D(uStone, at * 0.62).r, texture2D(uStone, other * 0.62 + 0.37).r, facing);
        c *= 1.0 + (s - 0.5) * 0.8 * vRock.x;
      }
      if (uClose > 0.0) { // sand, soil and stone, close to the eye
        float near_ = 1.0 - smoothstep(0.5, 4.0, length(vWorld - cameraPosition));
        if (near_ > 0.0) c *= 1.0 + near_ * ((texture2D(uStone, vHome.xz * 1.7).r - 0.5) * 0.55 + (texture2D(uStone, vHome.zx * 5.9 + 0.3).r - 0.5) * 0.65);
      }
      gl_FragColor = vec4(finish(c), 1.0);
    }`);
  const plantMaterial = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uNight: night, uTime: time },
    vertexShader: `attribute vec4 day, night; uniform float uTime, uNight; varying vec3 vWorld, vColour;
      void main() { ${PLACE} vColour = mix(day.rgb, night.rgb, uNight);
        float bend = day.a * day.a * 0.055; // the wind moves treetops most
        p.x += (sin(uTime * 1.1 + p.x * 0.7 + p.z * 0.5) + 0.35 * sin(uTime * 3.1 + p.x * 4.0 + p.y * 3.0)) * bend;
        p.z += cos(uTime * 0.9 + p.z * 0.8) * bend * 0.6;
        ${TO_SCREEN} }`,
    fragmentShader: `varying vec3 vColour; ${HAZE} void main() { gl_FragColor = vec4(finish(vColour), 1.0); }`,
  });
  const solid = [];
  const reflections = new Map();
  // `sharp` is for the picture itself, `mirrored` for its reflection. The reflection's
  // shader has to throw points away, which slows a card down, so the picture gets one that does not.
  const addSolid = (g, material) => {
    if (!reflections.has(material)) {
      const reflected = material.clone();
      reflected.uniforms = material.uniforms;
      reflected.defines = { MIRROR: 1 };
      reflections.set(material, reflected);
    }
    const mesh = new Mesh(g, material);
    mesh.userData = { sharp: material, reflected: reflections.get(material) };
    solid.push(mesh);
    island.add(mesh);
    return mesh;
  };
  const buildings = addSolid(geometry('build'), baked(buildDay, buildNight));
  buildings.frustumCulled = false;
  addSolid(geometry('terrain'), groundMaterial).frustumCulled = false;
  // Plants are most of the work. Cut them into patches, so patches out of view are skipped.
  {
    const whole = geometry('plants');
    const index = whole.index.array; const at = whole.attributes.position;
    const size_ = head.span; const cells = new Map();
    for (let i = 0; i < index.length; i += 3) {
      const x = at.getX(index[i]) * size_ + head.lo[0]; const z = at.getZ(index[i]) * size_ - head.lo[1] - size_;
      const key = Math.floor((x + 14) / 4) * 10 + Math.floor((z + 14) / 4);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(index[i], index[i + 1], index[i + 2]);
    }
    for (const [key, corners] of cells) {
      const patch = new BufferGeometry();
      for (const name of ['position', 'day', 'night']) patch.setAttribute(name, whole.attributes[name]);
      patch.setIndex(new BufferAttribute(new Uint32Array(corners), 1));
      // Bounds are measured in the stored 0 to 1 numbers, so give them by hand, with room for the wind.
      patch.boundingSphere = new Sphere(new Vector3(Math.floor(key / 10) * 4 - 12, 3.4, (key % 10) * 4 - 12), 6);
      addSolid(patch, plantMaterial);
    }
  }

  // ---- the sky
  const sky = new Mesh(new SphereGeometry(300, 32, 20), new ShaderMaterial({
    side: DoubleSide, depthWrite: false,
    uniforms: { uNight: night, uClouds: { value: clouds }, uTime: time },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform float uNight, uTime; uniform sampler2D uClouds; varying vec3 vDir; ${SKY} ${GRAIN}
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main() {
        vec3 d = normalize(vDir); vec3 c = skyColour(d, uNight); float h = max(d.y, 0.0);
        c += vec3(1.0, 0.92, 0.78) * smoothstep(0.99970, 0.99984, dot(d, normalize(SUN))) * (1.0 - uNight);
        vec2 at = vec2(atan(d.z, d.x) / 6.2831853, clamp(h * 1.75, 0.0, 0.99));
        // A fixed mip level, so there is no seam where the sky wraps round.
        float cover = textureLod(uClouds, vec2(at.x * 2.0 + uTime * 0.0006, 1.0 - at.y), 0.0).r * smoothstep(0.005, 0.09, h);
        // Straight above, the clouds are laid out flat, so they do not run together at the top.
        float above = smoothstep(0.32, 0.50, h);
        if (above > 0.0) cover = mix(cover, textureLod(uClouds, d.xz / (h + 0.25) * 0.29 + 0.5, 0.0).r * 0.8, above);
        float lit = pow(max(dot(d, normalize(SUN)), 0.0), 2.0);
        vec3 cloud = mix(mix(vec3(0.72, 0.60, 0.60), vec3(1.0, 0.80, 0.62), 0.35 + 0.65 * lit), vec3(0.085, 0.115, 0.19), uNight);
        if (uNight > 0.05) {
          vec3 cell = floor(d * 130.0); float s = hash(cell);
          vec3 inside = fract(d * 130.0) - 0.5;
          float star = step(0.9935, s) * smoothstep(0.42, 0.05, length(inside)) * fract(s * 7919.0);
          c += star * (0.75 + 0.25 * sin(uTime * 1.7 + s * 900.0)) * uNight * uNight * smoothstep(0.03, 0.3, h) * (1.0 - cover) * vec3(0.95, 0.97, 1.0);
        }
        gl_FragColor = vec4(mix(c, cloud, cover * mix(0.85, 0.75, uNight)) + grain(gl_FragCoord.xy), 1.0);
      }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 2; // After the island, so hidden sky is never computed.
  scene.add(sky);

  // ---- the sea
  const mirrorImage = new WebGLRenderTarget(4, 4, { minFilter: LinearFilter, magFilter: LinearFilter });
  const seaUniforms = {
    uNight: night, uTime: time, uWaves: { value: waves }, uShallows: { value: shallows }, uTurn: { value: new Vector2(0, 1) },
    uMirrorImage: { value: mirrorImage.texture }, uHasMirror: { value: 0 }, uScreen: { value: new Vector2(1, 1) }, uSpan: { value: head.span },
    uGlow: { value: 1 },
  };
  const sea = new Mesh(new CircleGeometry(260, 64).rotateX(-Math.PI / 2), new ShaderMaterial({
    uniforms: seaUniforms,
    vertexShader: 'varying vec3 vWorld; void main() { vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uNight, uTime, uHasMirror, uSpan; uniform vec2 uTurn, uScreen; uniform sampler2D uWaves, uShallows, uMirrorImage; varying vec3 vWorld; ${SKY} ${GRAIN}
      void main() {
        vec3 away = vWorld - cameraPosition; float far = length(away); vec3 d = away / far;
        vec2 q = vWorld.xz;
        vec3 a = texture2D(uWaves, q * 0.105 + vec2(uTime * 0.008, uTime * 0.005)).rgb;
        vec3 b = texture2D(uWaves, q.yx * 0.031 - vec2(uTime * 0.004, -uTime * 0.003)).rgb;
        vec2 tilt = (a.xy + b.xy - 1.0) * mix(0.34, 0.035, smoothstep(12.0, 85.0, far));
        vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
        vec3 r = reflect(d, n); r.y = abs(r.y);
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(-d, n), 0.0), 5.0);
        vec3 back = skyColour(r, uNight);
        if (uHasMirror > 0.5) {
          vec4 m = texture2D(uMirrorImage, gl_FragCoord.xy / uScreen + tilt * vec2(0.10, 0.17) * clamp(9.0 / far, 0.12, 1.0));
          back = mix(back, m.rgb, m.a);
        }
        // How shallow the water is here, in the island's own (turned) coordinates.
        vec2 home = vec2(q.x * uTurn.y - q.y * uTurn.x, q.x * uTurn.x + q.y * uTurn.y) / uSpan + 0.5;
        float shallow = texture2D(uShallows, vec2(home.x, 1.0 - home.y)).r * step(abs(home.x - 0.5), 0.499) * step(abs(home.y - 0.5), 0.499);
        vec3 deep = mix(vec3(0.10, 0.20, 0.265), vec3(0.018, 0.040, 0.078), uNight);
        vec3 shore = mix(vec3(0.42, 0.50, 0.44), vec3(0.055, 0.105, 0.135), uNight);
        vec3 c = mix(mix(deep, shore, smoothstep(0.15, 0.95, shallow)), back, clamp(fresnel * 1.15 + 0.06, 0.0, 1.0));
        float edge = shallow + (a.z - 0.5) * 0.22 + sin(uTime * 0.7 + q.x * 0.6 + q.y * 0.4) * 0.018;
        c += mix(vec3(0.42, 0.38, 0.34), vec3(0.05, 0.07, 0.09), uNight) * smoothstep(0.88, 0.97, edge) * (0.55 + 0.45 * a.z);
        vec3 sun = normalize(SUN);
        float glitter = smoothstep(0.42, 0.75, a.z * 0.6 + b.z * 0.4) * mix(1.0, 0.45, smoothstep(20.0, 90.0, far));
        c += vec3(0.62, 0.44, 0.25) * pow(max(dot(r, sun), 0.0), 70.0) * glitter * (1.0 - uNight);
        c = mix(c, skyColour(vec3(d.x, 0.012, d.z), uNight), smoothstep(38.0, 215.0, far));
        gl_FragColor = vec4(c + grain(gl_FragCoord.xy), 1.0);
      }`,
  }));
  sea.renderOrder = 1;
  scene.add(sea);

  // ---- glows: street lamps, the red light on the mast, and fireflies by the projector
  const glowPoints = [];
  for (const at of head.lamps) glowPoints.push([...at, 0, 1.5]);
  glowPoints.push([...head.beacon, 1, 1.3]);
  for (let i = 0; i < 46; i++) {
    const angle = i * 2.399; const reach = 1.9 + 4.2 * ((i * 0.618) % 1);
    glowPoints.push([Math.cos(angle) * reach, 1.5 + ((i * 0.37) % 1) * 1.1, 1 + Math.sin(angle) * reach * 0.8, 2 + i * 0.01, 0.10]);
  }
  const glowGeometry = new BufferGeometry();
  glowGeometry.setAttribute('position', new BufferAttribute(new Float32Array(glowPoints.flatMap((g) => g.slice(0, 3))), 3));
  glowGeometry.setAttribute('kind', new BufferAttribute(new Float32Array(glowPoints.flatMap((g) => g.slice(3))), 2));
  const pixels = { value: 1 };
  const light = { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
  const glows = new Points(glowGeometry, new ShaderMaterial({
    ...light,
    uniforms: { uNight: night, uTime: time, uPixels: pixels },
    vertexShader: `attribute vec2 kind; uniform float uNight, uTime, uPixels; varying vec3 vC;
      void main() { vec3 p = position; float on = uNight; vC = vec3(1.0, 0.58, 0.24) * 0.62;
        if (kind.x > 1.5) { float s = kind.x * 700.0; p += vec3(sin(uTime * 0.31 + s), sin(uTime * 0.47 + s * 1.7) * 0.5, cos(uTime * 0.27 + s)) * 0.5; on *= smoothstep(0.1, 0.9, sin(uTime * 1.1 + s * 3.0)); vC = vec3(0.95, 0.85, 0.35) * 0.9; }
        else if (kind.x > 0.5) { on = (0.25 + 0.75 * uNight) * smoothstep(-0.2, 0.6, sin(uTime * 2.2)); vC = vec3(1.0, 0.16, 0.10) * 0.8; }
        vC *= on; vec4 v = modelViewMatrix * vec4(p, 1.0); v.z += 0.12; gl_Position = projectionMatrix * v; gl_PointSize = on < 0.01 ? 0.0 : kind.y * uPixels / -v.z; }`,
    fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float g = pow(max(1.0 - r, 0.0), 2.6); gl_FragColor = vec4(vC * g, 0.0); }',
  }));
  glows.renderOrder = 4;
  glows.frustumCulled = false;
  island.add(glows);

  // ---- the hologram: a photo bent into shape by a depth map, drawn as light
  const hologram = new Group();
  hologram.position.copy(PROJECTOR);
  island.add(hologram);
  const holoUniforms = { uPhoto: { value: photo }, uDepth: { value: depth }, uTime: time, uNight: night, uShow: { value: 0 }, uPixels: pixels, uGlitch: { value: 1 } };
  const figure = new Mesh(new PlaneGeometry(1.98, 2.05, 110, 114).translate(0, 1.24, 0), new ShaderMaterial({
    ...light, side: DoubleSide, uniforms: holoUniforms,
    vertexShader: `uniform sampler2D uDepth; uniform float uTime, uGlitch; varying vec2 vUv; varying float vDepth;
      void main() { vUv = uv; vDepth = texture2D(uDepth, uv).r; vec3 p = position; p.z += (vDepth - 0.42) * 0.72;
        float burst = step(0.965, fract(sin(floor(uTime * 7.0) * 12.9898) * 43758.5453)) * uGlitch;
        p.x += burst * 0.05 * step(0.6, fract(uv.y * 5.0 + uTime * 3.0));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D uPhoto, uDepth; uniform float uTime, uShow, uNight; varying vec2 vUv; varying float vDepth;
      void main() {
        vec4 t = texture2D(uPhoto, vUv);
        float line = 0.5 + 0.5 * sin(vUv.y * 760.0 - uTime * 5.0);
        line = mix(0.5, line, clamp(1.4 - fwidth(vUv.y) * 260.0, 0.0, 1.0)); // no shimmer when it is far away
        float lum = dot(t.rgb, vec3(0.30, 0.59, 0.11));
        vec3 beam = mix(vec3(0.02, 0.20, 0.34), vec3(0.62, 0.95, 1.0), smoothstep(-0.05, 0.62, lum));
        vec3 c = mix(beam, sqrt(t.rgb) * vec3(0.72, 0.98, 1.08), 0.5);
        float inner = texture2D(uPhoto, vUv, 3.2).a;
        float rim = t.a * smoothstep(0.98, 0.45, inner);
        c += vec3(0.20, 0.75, 1.0) * rim * 0.75;
        c *= 0.88 + 0.20 * line;
        float sweep = fract(uTime * 0.13) * 1.5 - 0.2;
        c += vec3(0.25, 0.7, 0.9) * smoothstep(0.035, 0.0, abs(vUv.y - sweep)) * 0.45;
        float a = t.a * uShow * smoothstep(0.0, 0.24, vUv.y) * (0.97 + 0.03 * sin(uTime * 21.0));
        gl_FragColor = vec4(c * a * mix(0.85, 1.0, uNight), a * mix(0.72, 0.86, uNight));
      }`,
  }));
  figure.renderOrder = 6;
  hologram.add(figure);
  const beam = new Mesh(new CylinderGeometry(1.12, 0.52, 2.2, 64, 1, true).translate(0, 1.12, 0), new ShaderMaterial({
    ...light, side: DoubleSide, uniforms: holoUniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime, uShow, uNight; varying vec2 vUv;
      void main() { float s = sin(vUv.x * 150.0 + uTime * 0.5) * sin(vUv.x * 61.0 - uTime * 0.32); float k = pow(1.0 - vUv.y, 2.2) * (0.35 + 0.65 * s * s);
        k += 0.5 * smoothstep(0.03, 0.0, abs(vUv.y - fract(uTime * 0.16))) * (1.0 - vUv.y);
        gl_FragColor = vec4(vec3(0.16, 0.62, 0.85) * k * 0.42 * uShow * mix(0.35, 1.0, uNight), 0.0); }`,
  }));
  beam.renderOrder = 5;
  hologram.add(beam);
  const motes = new BufferGeometry();
  motes.setAttribute('position', new BufferAttribute(new Float32Array(Array.from({ length: 90 }, (_, i) => [Math.cos(i * 2.4) * (0.45 + (i * 0.618) % 0.7), (i * 0.37) % 1, Math.sin(i * 2.4) * (0.45 + (i * 0.618) % 0.7)]).flat()), 3));
  const dust = new Points(motes, new ShaderMaterial({
    ...light, uniforms: holoUniforms,
    vertexShader: `uniform float uTime, uPixels, uShow; varying float vA; void main() { vec3 p = position; float h = fract(p.y + uTime * 0.045); vA = sin(h * 3.14159) * uShow; p.y = h * 2.5; p.xz *= 0.8 + h * 0.35;
      vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = 0.026 * uPixels / -v.z; }`,
    fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.5, 0.92, 1.0) * max(1.0 - r, 0.0) * vA, 0.0); }',
  }));
  dust.renderOrder = 7;
  dust.frustumCulled = false;
  hologram.add(dust);

  const extras = []; // other things that move with the clock
  const life = createLife({ head, night, sky: SKY });
  island.add(...life.ground, life.air);

  // ---- camera, driven by where the page is scrolled to
  const names = Object.keys(SCENES);
  const shots = names.map((name) => {
    const { from: [x, y, z], to: [tx, ty, tz], night: dark, side, spin = false, photo: shown = 1 } = SCENES[name];
    const reach = Math.hypot(x, z);
    return { angle: Math.atan2(x, z), reach, height: y, tx, ty, tz, dark, side, spin: spin ? 1 : 0, shown, far: Math.hypot(x - tx, y - ty, z - tz) };
  });
  const short = (from, to) => to + Math.round((from - to) / (2 * Math.PI)) * 2 * Math.PI; // always turn the short way round
  for (let i = 1; i < shots.length; i++) shots[i].angle = short(shots[i - 1].angle, shots[i].angle);
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);
  function blend(a, b, t) {
    const out = {};
    for (const key of Object.keys(shots[0])) out[key] = lerp(a[key], b[key], t);
    out.height += Math.sin(Math.PI * t) * Math.min(Math.hypot(b.tx - a.tx, b.ty - a.ty, b.tz - a.tz), 8) * 0.13; // rise a little on the way
    return out;
  }
  function shotAt(position) {
    const i = Math.min(Math.floor(position), shots.length - 2);
    return blend(shots[i], shots[i + 1], ease(position - i));
  }
  let started = false;
  let wanted = 0; // where the page is
  let at = 0; // where the camera is, following behind
  let flight = null; // a direct trip to a place that was clicked
  let shot = shots[0];
  let show = 0; // how much of the hologram has appeared
  let turn = 0; // how far the island has been turned by hand
  let speed = 0;
  let held = false;
  let still = !moving;
  let awake = true;
  let dirty = true;
  let width = 1; let height = 1;
  const look = new Vector2(); const looking = new Vector2();
  const target = new Vector3();
  const pivot = new Vector3();
  let walker = null; // someone walking about, who then decides what is seen
  function place() {
    if (walker) {
      island.rotation.y = 0; island.position.set(0, 0, 0); seaUniforms.uTurn.value.set(0, 1); turn = 0;
      camera.clearViewOffset();
      walker.aim(camera);
      night.value = walker.night;
      holoUniforms.uShow.value = 1; hologram.visible = true;
      const facing = Math.atan2(camera.position.x - PROJECTOR.x, camera.position.z - PROJECTOR.z);
      hologram.rotation.y = facing * 0.92;
      return;
    }
    if (flight) {
      const goal = shotAt(at);
      shot = blend(flight.from, { ...goal, angle: short(flight.from.angle, goal.angle) }, ease(flight.t));
    } else shot = shotAt(at);
    const portrait = Math.max(0, 1.15 - camera.aspect); // step back on tall screens
    target.set(shot.tx, shot.ty, shot.tz);
    camera.position.set(Math.sin(shot.angle) * shot.reach, shot.height, Math.cos(shot.angle) * shot.reach);
    const reach = camera.position.distanceTo(target);
    camera.position.sub(target).multiplyScalar(1 + portrait * lerp(0.32, 0.95, shot.spin)).add(target);
    camera.position.x += looking.x * reach * 0.022;
    camera.position.y = Math.max(camera.position.y - looking.y * reach * 0.012, 0.8);
    camera.lookAt(target);
    if (small.matches) camera.setViewOffset(width, height, 0, height * lerp(0.2, 0.1, shot.spin), width, height);
    else camera.setViewOffset(width, height, -width * shot.side * 0.5, 0, width, height);
    night.value = shot.dark;

    const shown = ease(show) * shot.shown;
    holoUniforms.uShow.value = shown;
    hologram.visible = shown > 0.01;

    // The island turns about its middle from afar, and about the subject up close.
    pivot.copy(target).multiplyScalar(1 - shot.spin);
    pivot.y = 0;
    island.rotation.y = turn;
    island.position.set(pivot.x - (pivot.x * Math.cos(turn) + pivot.z * Math.sin(turn)), 0, pivot.z - (-pivot.x * Math.sin(turn) + pivot.z * Math.cos(turn)));
    seaUniforms.uTurn.value.set(Math.sin(turn), Math.cos(turn));
    // The hologram mostly faces the visitor, and still shows its depth as they move.
    const facing = Math.atan2(camera.position.x - PROJECTOR.x, camera.position.z - PROJECTOR.z) - turn;
    hologram.rotation.y = Math.atan2(Math.sin(facing), Math.cos(facing)) * 0.86;
  }

  // ---- drawing, at a size this machine can keep up with
  let mirroredView = ''; // the view the reflection was last drawn for
  const SIZES = [2, 1.6, 1.3, 1.1, 1, 0.85, 0.7, 0.55];
  let level = Math.max(SIZES.findIndex((s) => s <= Math.min(devicePixelRatio, weak ? 1.3 : 1.6)), 0);
  let mirrored = !software && !phone;
  let frugal = software; // Very slow machines draw the camera's moves, and little else.
  if (software) level = SIZES.length - 2;
  function resize() {
    width = canvas.clientWidth || innerWidth; height = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(SIZES[level]);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const w = canvas.width; const h = canvas.height;
    mirrorImage.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    seaUniforms.uScreen.value.set(w, h);
    mirroredView = '';
    pixels.value = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    dirty = true;
    wake();
  }
  function drawReflection() {
    const others = [sky, sea, glows, hologram, life.air, ...life.ground].filter((o) => o.visible);
    for (const o of others) o.visible = false;
    for (const mesh of solid) { mesh.material = mesh.userData.reflected; mesh.userData.culled = mesh.frustumCulled; mesh.frustumCulled = false; }
    renderer.setRenderTarget(mirrorImage);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    for (const mesh of solid) { mesh.material = mesh.userData.sharp; mesh.frustumCulled = mesh.userData.culled; }
    for (const o of others) o.visible = true;
  }
  function draw() {
    place();
    camera.updateMatrixWorld();
    const reflecting = mirrored && !walker;
    seaUniforms.uHasMirror.value = reflecting ? 1 : 0;
    if (reflecting) {
      // The reflection only changes when the view does, so while nothing moves the last one is used again.
      const view = [...camera.position, ...camera.quaternion, camera.view?.offsetX, camera.view?.offsetY, turn, night.value, width, height, level].join();
      if (view !== mirroredView) { mirroredView = view; drawReflection(); }
    }
    life.update(time.value);
    for (const more of extras) more(time.value);
    renderer.render(scene, camera);
    placeLabels();
  }

  const labels = [];
  const spot = new Vector3();
  function placeLabels() {
    const visible = at < 0.35 && !small.matches && !walker;
    for (const { node, at: home } of labels) {
      node.style.opacity = visible ? 1 - at / 0.35 : 0;
      node.style.visibility = visible ? 'visible' : 'hidden';
      if (!visible) continue;
      spot.copy(home).applyMatrix4(island.matrixWorld).project(camera);
      node.style.transform = `translate(${((spot.x + 1) / 2) * width}px, ${((1 - spot.y) / 2) * height}px) translate(-50%, -100%)`;
    }
  }

  // Before anything is shown, time a few pictures and settle on a size that keeps up.
  function settle() {
    const pixel = new Uint8Array(4);
    const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // Returns once the drawing is really done.
    const cost = () => {
      let best = Infinity;
      for (let i = 0; i < 3; i++) { const start = performance.now(); mirroredView = ''; draw(); wait(); best = Math.min(best, performance.now() - start); }
      return best;
    };
    at = 0; draw(); wait();
    let ms = cost();
    while (ms > 11 && (mirrored || level < SIZES.length - 1)) {
      if (mirrored && (level >= 3 || ms > 25)) mirrored = false; else if (level < SIZES.length - 1) { level += 1; resize(); } else mirrored = false;
      ms = cost();
    }
    if (ms > 26) frugal = true;
    settled = Math.round(ms * 10) / 10;
  }

  let settled = 0;
  // ---- the clock. Full speed only while the view moves. At rest, water, wind and
  // people run at half the pictures. With nobody at the page for a while, the scene
  // settles and drawing stops completely until the next touch.
  let last = 0; let slow = 0; let owed = 0; let life_ = 1;
  let running = false; let rushed = false; let touched = performance.now();
  function wake() {
    if (running || !started) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  function touch() { touched = performance.now(); wake(); }
  for (const kind of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'focus']) addEventListener(kind, touch, { passive: true });
  function frame(now) {
    if (!awake) { running = false; return; }
    if (now - last < 12) { requestAnimationFrame(frame); return; } // Fast screens do not need more than about 75 pictures a second.
    const since = (now - last) / 1000; last = now;
    const gap = Math.min(since, 0.1);
    if (walker) {
      const busy = walker.step(gap);
      time.value += gap;
      owed += gap;
      if (busy || dirty || owed > (frugal ? 0.12 : 0.03)) { owed = 0; draw(); dirty = false; }
      if (busy && rushed && since < 0.3) slow = gap > 0.0235 ? slow + (gap > 0.045 ? 2.5 : 1) : Math.max(slow - 0.4, 0);
      rushed = busy;
      if (slow > 24) { slow = 0; if (level < SIZES.length - 1) { level += 1; resize(); } else frugal = true; }
      if (now - touched > 40000 && !busy) { running = false; return; }
      if (busy) requestAnimationFrame(frame); else setTimeout(() => requestAnimationFrame(frame), frugal ? 100 : 20);
      return;
    }
    const before = at;
    at = still ? wanted : lerp(at, wanted, 1 - Math.exp(-gap * 5.5));
    if (Math.abs(at - wanted) < 0.0004) at = wanted;
    if (flight) { flight.t += gap / flight.time; if (flight.t >= 1) flight = null; }
    looking.lerp(look, 1 - Math.exp(-gap * 3));
    show = still ? 1 : Math.min(show + gap * 0.55, 1);
    const turned = turn;
    if (!held) {
      const whole = Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
      turn += speed * gap;
      speed = Math.abs(speed) < 0.002 ? 0 : speed * Math.exp(-gap * 2.1);
      if (!shots[Math.round(at)].spin) {
        turn = Math.abs(turn - whole) < 0.0005 ? whole : lerp(turn, whole, 1 - Math.exp(-gap * 3.2));
        speed *= 0.8;
      }
    }
    const rush = dirty || held || flight !== null || before !== at || turned !== turn || show < 1 || looking.distanceToSquared(look) > 0.0004;
    const alone = now - touched > (document.hasFocus() ? 40000 : 8000);
    life_ = still ? 0 : Math.max(0, Math.min(1, life_ + (alone ? -gap / 2.5 : gap / 0.8)));
    if (!rush && life_ === 0) { running = false; if (owed) { owed = 0; draw(); } return; }
    time.value += gap * ease(life_);
    owed += gap;
    if (rush || owed > (frugal ? 0.12 : 0.03)) { owed = 0; draw(); dirty = false; }
    // Step the picture size down if frames come late while the view moves.
    // A very long gap means the window was covered, which says nothing about speed.
    if (rush && rushed && since < 0.3) slow = gap > 0.0235 ? slow + (gap > 0.045 ? 2.5 : 1) : Math.max(slow - 0.4, 0);
    rushed = rush;
    if (slow > 24) {
      slow = 0;
      if (mirrored && level >= 3) mirrored = false; else if (level < SIZES.length - 1) { level += 1; resize(); } else { mirrored = false; frugal = true; }
      dirty = true;
    }
    if (rush) requestAnimationFrame(frame); else setTimeout(() => requestAnimationFrame(frame), frugal ? 100 : 20);
  }

  // ---- turning the island by hand
  let grabX = 0; let grabTime = 0;
  const grab = document.querySelector('#main');
  grab.addEventListener('pointerdown', (e) => {
    if (walker || e.button || e.target.closest('a, button, .copy, .solid')) return;
    held = true; speed = 0; grabX = e.clientX; grabTime = e.timeStamp;
    try { grab.setPointerCapture(e.pointerId); } catch { /* The pointer has already gone. */ }
    document.body.classList.add('turning');
  });
  grab.addEventListener('pointermove', (e) => {
    if (!held) return;
    const moved = ((e.clientX - grabX) / Math.min(width, 1100)) * 3.4;
    const near = shots[Math.round(at)];
    turn += near.spin ? moved : moved * 0.55 * Math.max(0, 1 - Math.abs(turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI) / 0.7);
    speed = lerp(speed, moved / Math.max((e.timeStamp - grabTime) / 1000, 0.004), 0.35);
    grabX = e.clientX; grabTime = e.timeStamp; dirty = true;
  });
  const release = (e) => {
    if (!held) return;
    held = false;
    speed = e.timeStamp - grabTime > 90 || still ? 0 : Math.max(-5, Math.min(5, speed));
    document.body.classList.remove('turning');
  };
  for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) grab.addEventListener(kind, release);
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { if (!still) look.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); }, { passive: true });

  new ResizeObserver(resize).observe(canvas);
  resize();
  renderer.compile(scene, camera);
  requestAnimationFrame(() => { settle(); at = wanted; draw(); onReady(); started = true; touch(); });

  // ---- the places people can walk into, loaded once the page has settled
  let placesReady = null;
  const internals = { renderer, scene, island, camera, night, time, head, SKY, GRAIN, HAZE, TO_SCREEN, ASSETS, groundMaterial, terrain: solid[1].geometry, terrainDay, addSolid, extras, solid, phone, weak, loader, wake: () => { dirty = true; touch(); } };
  function loadPlaces() {
    placesReady ??= import('./places.js').then(({ createPlaces }) => createPlaces(internals)).then((places) => {
      buildings.geometry.setDrawRange(0, head.parts.build[2]);
      mirroredView = ''; dirty = true; wake();
      return places;
    });
    return placesReady;
  }

  return {
    loadPlaces,
    async walk(spot, hooks) {
      const [places, { createWalker }] = await Promise.all([loadPlaces(), import('./walk.js')]);
      const visitor = createWalker({ ...internals, places, spot, still, hooks });
      return {
        begin() { walker = visitor; camera.near = 0.006; camera.fov = visitor.fov; resize(); touch(); },
        end() { visitor.leave(); walker = null; camera.near = 0.3; camera.fov = 32; mirroredView = ''; resize(); touch(); },
        visitor,
      };
    },
    scrollTo(position) { wanted = Math.max(0, Math.min(shots.length - 1, position)); if (still) dirty = true; wake(); },
    setAwake(on) { if (on && !awake) dirty = true; awake = on; if (on) wake(); },
    // Go straight to a place, without passing the ones in between.
    flyTo(position) {
      if (still || !started) { wanted = position; dirty = true; wake(); return; }
      const from = { ...shot }; const goal = shots[position];
      const way = Math.hypot(goal.tx - from.tx, goal.ty - from.ty, goal.tz - from.tz) + Math.abs(goal.far - from.far) * 0.5;
      flight = { from, t: 0, time: Math.max(1.3, Math.min(2.6, 1.2 + way * 0.09)) };
      wanted = at = position;
      touch();
    },
    setMotion(on) { still = !on; holoUniforms.uGlitch.value = on ? 1 : 0; dirty = true; wake(); },
    turnBy(amount) { if (still) turn += amount; else speed += amount * 2.1; dirty = true; wake(); },
    addLabel(node, position) { labels.push({ node, at: new Vector3(...position) }); dirty = true; wake(); },
    // For taking pictures of the page: jump to a place without waiting.
    snapshot(position, seconds = 3, size = 0) { if (size) { renderer.setPixelRatio(size); renderer.setSize(width, height, false); pixels.value = canvas.height / (2 * Math.tan((camera.fov * Math.PI) / 360)); mirrored = true; mirrorImage.setSize(canvas.width / 2, canvas.height / 2); seaUniforms.uScreen.value.set(canvas.width, canvas.height); } flight = null; wanted = at = position; show = 1; mirroredView = ''; time.value = seconds; awake = false; looking.set(0, 0); draw(); },
    get birds() { return life.birds; },
    get stats() { return { size: SIZES[level], mirrored, frugal, settled, turn, at, running, flying: flight !== null, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
  };
}
