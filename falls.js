// The waterfall in the middle of the island. Its water thickens into letters as it
// comes down, holds them for a while, then lets them fall apart into the pool.
import { BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, Points, ShaderMaterial } from 'three';

const TOP = 3.86; const POOL = 1.205; const FRONT = 1.27; const WIDE = 2.38;
const FORM = 2.8; const HOLD = 11; const FADE = 2.4; const REST = 1.6;

async function letters() {
  const size = 512; const sheet = document.createElement('canvas'); sheet.width = sheet.height = size;
  const pen = sheet.getContext('2d');
  try { await document.fonts.load('800 100px Archivo'); } catch { /* The next font in the list will do. */ }
  pen.fillStyle = '#000'; pen.fillRect(0, 0, size, size);
  pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'alphabetic';
  if ('fontStretch' in pen) pen.fontStretch = 'normal';
  const words = [['Hi,', 0.235], ['welcome', 0.47], ['to my', 0.695], ['island', 0.915]];
  pen.font = '800 100px Archivo, "Helvetica Neue", Arial, sans-serif';
  const px = Math.min((size * 0.93) / pen.measureText('welcome').width, 1.32) * 100;
  pen.font = `800 ${px}px Archivo, "Helvetica Neue", Arial, sans-serif`;
  for (const [word, y] of words) pen.fillText(word, size / 2, y * size);
  // Blurred a little, so the edge of a letter can move like water.
  const soft = document.createElement('canvas'); soft.width = soft.height = size; const brush = soft.getContext('2d');
  brush.filter = 'blur(3px)'; brush.drawImage(sheet, 0, 0);
  const texture = new CanvasTexture(soft); texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter; texture.anisotropy = 4;
  return texture;
}

export async function createFalls({ island, night, time, pixels, waves, stone, light, SKY, moving }) {
  const words = await letters();
  const uniforms = { uTime: time, uNight: night, uWords: { value: words }, uWaves: { value: waves }, uStone: { value: stone }, uForm: { value: moving ? 0 : 2 }, uFade: { value: 0 } };
  const curtain = new Mesh(new PlaneGeometry(WIDE, TOP - POOL, 1, 14), new ShaderMaterial({
    ...light, side: DoubleSide, uniforms,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; vec3 p = position; float down = 1.0 - uv.y; p.z += 0.13 * sqrt(down) + 0.02; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D uWords, uStone; uniform float uTime, uNight, uForm, uFade; varying vec2 vUv;
      float streaks(float x, float s, float wide, float pace) { return texture2D(uStone, vec2(x * wide, s * 0.55 - uTime * pace)).r; }
      void main() {
        float down = 1.0 - vUv.y; float s = sqrt(down + 0.02); // seconds since this water left the edge
        float a = streaks(vUv.x, s, 2.3, 0.62); float b = streaks(vUv.x + 0.37, s, 5.1, 0.81); float fine = streaks(vUv.x + 0.11, s * 1.4, 11.0, 1.05);
        float flow = smoothstep(0.30, 0.78, a * 0.45 + b * 0.35 + fine * 0.30);
        // The letters: each column of water brings its part of them down a little early or late.
        float late = texture2D(uStone, vec2(vUv.x * 3.1, 0.17)).r * 0.34;
        float here = smoothstep(0.0, 0.10, uForm * 1.45 - s - late) * (1.0 - smoothstep(0.0, 0.10, uFade * 1.45 - s - late));
        vec2 at = vUv + vec2((fine - 0.5) * 0.010 + (b - 0.5) * 0.006, (a - 0.5) * 0.012);
        float word = smoothstep(0.34, 0.60, texture2D(uWords, at).r) * here;
        float trail = max(texture2D(uWords, at + vec2(0.0, 0.022)).r, texture2D(uWords, at + vec2(0.0, 0.050)).r * 0.7) * here * smoothstep(0.52, 0.75, fine * 0.6 + b * 0.4);
        float side = smoothstep(0.0, 0.035, vUv.x) * smoothstep(1.0, 0.965, vUv.x); float foam = smoothstep(0.90, 1.0, down) * (0.5 + 0.5 * b);
        float thin = mix(0.13, 0.50, flow) * (0.72 + 0.28 * smoothstep(0.0, 0.25, down));
        thin *= 1.0 - 0.55 * here * smoothstep(0.03, 0.30, texture2D(uWords, vUv, 3.5).r); // calmer round the letters, so they read clearly
        float alpha = max(max(thin, foam * 0.8), max(trail * 0.62, word * 0.97)) * side;
        vec3 water = mix(vec3(0.66, 0.74, 0.80), vec3(0.98, 0.95, 0.90), flow); vec3 letter = mix(vec3(0.90, 0.95, 0.98), vec3(1.0), flow);
        vec3 day = mix(water, letter, max(word, foam * 0.6));
        vec3 dark = mix(vec3(0.10, 0.27, 0.36) + flow * vec3(0.13, 0.26, 0.30), mix(vec3(0.80, 0.97, 1.0), vec3(1.0), flow), max(word, max(foam, trail) * 0.55));
        dark *= mix(0.80, 1.15, down * (1.0 - word));
        gl_FragColor = vec4(mix(day, dark, uNight) * alpha, alpha);
      }`,
  }));
  curtain.position.set(0, (TOP + POOL) / 2, FRONT); curtain.renderOrder = 6;

  const pool = new Mesh(new CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(1.33, 1, 0.92), new ShaderMaterial({
    ...light, uniforms,
    vertexShader: 'varying vec3 vWorld; varying vec2 vAt; void main() { vAt = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D uWaves, uStone; uniform float uTime, uNight; varying vec3 vWorld; varying vec2 vAt; ${SKY}
      void main() {
        float near_ = exp(-max(vAt.y - 0.10, 0.0) * 3.4);
        vec2 away = vec2(vAt.x * 0.6, vAt.y); vec2 w = texture2D(uWaves, away * 0.9 - vec2(0.0, uTime * 0.12)).rg + texture2D(uWaves, away * 1.7 + vec2(uTime * 0.05, -uTime * 0.17)).rg - 1.0;
        vec3 n = normalize(vec3(w.x * (0.5 + near_), 1.4, w.y * (0.5 + near_))); vec3 eye = normalize(vWorld - cameraPosition); vec3 r = reflect(eye, n);
        float edge = 0.06 + 0.94 * pow(1.0 - max(dot(-eye, n), 0.0), 5.0);
        vec3 deep = mix(vec3(0.17, 0.27, 0.28), vec3(0.035, 0.22, 0.30) + vec3(0.05, 0.30, 0.36) * near_, uNight);
        float foam = smoothstep(0.42, 0.85, texture2D(uStone, vAt * vec2(1.6, 1.3) - vec2(0.0, uTime * 0.10)).r + near_ * 0.62 - 0.12) * smoothstep(0.95, 0.15, vAt.y);
        vec3 c = mix(deep, skyColour(vec3(r.x, abs(r.y), r.z), uNight), edge * 0.8);
        c = mix(c, mix(vec3(0.93, 0.92, 0.88), vec3(0.55, 0.86, 0.95), uNight), foam * 0.85);
        gl_FragColor = vec4(c * 0.96, 0.96);
      }`,
  }));
  pool.position.set(0, POOL, 1.3); pool.renderOrder = 5;

  const spots = new BufferGeometry(); const count = 60;
  spots.setAttribute('position', new BufferAttribute(new Float32Array(Array.from({ length: count }, (_, i) => [((i * 0.618) % 1 - 0.5) * WIDE, (i * 0.37) % 1, (i * 0.753) % 1]).flat()), 3));
  const mist = new Points(spots, new ShaderMaterial({
    ...light, uniforms: { ...uniforms, uPixels: pixels },
    vertexShader: `uniform float uTime, uPixels; varying float vA; void main() { float t = fract(position.y + uTime * (0.16 + 0.10 * position.z)); vec3 p = vec3(position.x * (1.0 + t * 0.12), t * (0.30 + 0.35 * position.z), 0.06 + t * (0.18 + 0.45 * position.z));
      vA = sin(t * 3.14159); vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = min((0.20 + 0.28 * t) * uPixels / -v.z, 160.0); }`,
    fragmentShader: 'uniform float uNight; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - r, 0.0), 1.6) * vA * 0.15; gl_FragColor = vec4(mix(vec3(1.0, 0.96, 0.92), vec3(0.45, 0.78, 0.90), uNight) * a, a * 0.8); }',
  }));
  mist.position.set(0, POOL, FRONT + 0.12); mist.renderOrder = 7; mist.frustumCulled = false;
  const parts = [pool, curtain, mist];
  island.add(...parts);

  let since = 0; let before = time.value; let still = !moving;
  return {
    parts,
    centre: [0, 2.6, FRONT], size: [WIDE / 2 + 0.3, 1.5],
    update(now) {
      const dt = Math.min(Math.max(now - before, 0), 0.2); if (now - before > 2) since = FORM + 1; before = now; // after a jump in time, the words are there
      if (still) { uniforms.uForm.value = 2; uniforms.uFade.value = 0; return; }
      since = (since + dt) % (FORM + HOLD + FADE + REST);
      uniforms.uForm.value = Math.min(since / FORM, 1) * 1.06; uniforms.uFade.value = Math.max(0, Math.min((since - FORM - HOLD) / FADE, 1)) * 1.06;
    },
    setMotion(on) { still = !on; },
    again() { since = 0; }, // Let the words come down once more.
  };
}
