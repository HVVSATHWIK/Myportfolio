// Veer, in 3D. The figure was shaped ahead of time from measurements of his face
// (see island/person), and moves with a handful of joints.
import { BufferAttribute, BufferGeometry, DoubleSide, LinearMipmapLinearFilter, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector3, Vector4 } from 'three';

const X = new Vector3(1, 0, 0); const Y = new Vector3(0, 1, 0); const Z = new Vector3(0, 0, 1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);

export async function createPerson({ island, night, time, stone, loader, ASSETS, HAZE, at, heading, lamp }) {
  const [bytes, skin] = await Promise.all([
    fetch(`${ASSETS}person.dat`).then((r) => { if (!r.ok) throw new Error('The figure could not be loaded'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }),
    loader.loadAsync(`${ASSETS}person.webp`),
  ]);
  skin.minFilter = LinearMipmapLinearFilter; skin.anisotropy = 4;
  const headLength = new DataView(bytes).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, headLength)));
  const part = ([place, [rows, width, planes]], Kind) => { // stored as differences, in byte planes
    const from = new Uint8Array(bytes, 4 + headLength + place[0], place[1]); const n = rows * width; const out = new Kind(n);
    for (let c = 0; c < width; c++) for (let i = 0, value = 0, k = c * rows; i < rows; i++, k++) {
      let z = from[k]; if (planes > 1) z |= from[k + n] << 8; if (planes > 2) z |= from[k + 2 * n] << 16;
      value += z & 1 ? -((z + 1) >> 1) : z >> 1; out[i * width + c] = value;
    }
    return out;
  };
  const g = new BufferGeometry(); const d = head.data;
  g.setAttribute('position', new BufferAttribute(part(d.position, Uint16Array), 4, true));
  g.setAttribute('uv', new BufferAttribute(part(d.uv, Uint16Array), 2, false));
  g.setAttribute('face', new BufferAttribute(part(d.normal, Int8Array), 4, false)); // direction, material
  g.setAttribute('colour', new BufferAttribute(part(d.colour, Uint8Array), 4, true)); // colour, how open it is to the sky
  g.setAttribute('bones', new BufferAttribute(part(d.bones, Uint8Array), 4, false));
  g.setAttribute('lid', new BufferAttribute(part(d.lid, Int8Array), 4, false));
  g.setIndex(new BufferAttribute(part(d.index, Uint32Array), 1));

  const bones = Array.from({ length: 7 }, () => new Matrix4());
  const blink = { value: 0 };
  const figure = new Mesh(g, new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uBones: { value: bones }, uBlink: blink, uNight: night, uSkin: { value: skin }, uStone: { value: stone }, uLamp: { value: new Vector3(...lamp) } },
    vertexShader: `attribute vec4 face, colour, bones, lid; uniform mat4 uBones[7]; uniform float uBlink; varying vec3 vWorld, vNormal, vColour, vHome; varying vec2 vUv; varying float vOpen, vKind;
      void main() { vec3 p = position.xyz * vec3(${head.span.join(', ')}) + vec3(${head.lo.join(', ')}); vHome = p; p += lid.xyz / 127.0 * ${head.lid} * uBlink; vec3 n = face.xyz / 127.0;
        float w = bones.z / 255.0; mat4 a = uBones[int(bones.x + 0.5)], b = uBones[int(bones.y + 0.5)];
        p = (a * vec4(p, 1.0)).xyz * w + (b * vec4(p, 1.0)).xyz * (1.0 - w); n = mat3(a) * n * w + mat3(b) * n * (1.0 - w);
        vNormal = mat3(modelMatrix) * n; vColour = colour.rgb * colour.rgb; vOpen = colour.a; vKind = face.w; vUv = uv / 32767.0;
        vec4 at = modelMatrix * vec4(p, 1.0); vWorld = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }`,
    fragmentShader: `uniform sampler2D uSkin, uStone; uniform vec3 uLamp; varying vec3 vNormal, vColour, vHome; varying vec2 vUv; varying float vOpen, vKind; ${HAZE}
      vec3 curve(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      void main() {
        float kind = floor(vKind + 0.5); vec4 t = texture2D(uSkin, vUv); bool isHair = kind == 2.0 || kind == 4.0; bool isSkin = kind == 1.0 || kind == 6.0;
        if (kind == 2.0 && t.a < 0.36) discard;
        vec3 base = kind == 1.0 || kind == 3.0 || kind == 2.0 ? pow(t.rgb, vec3(2.2)) : kind == 4.0 ? vec3(0.010, 0.008, 0.008) : vColour;
        if (kind == 2.0) base = vec3(0.0125, 0.0105, 0.0105) * (0.35 + 1.1 * smoothstep(0.0, 0.03, base.g));
        vec3 n = normalize(vNormal); vec3 eye = normalize(cameraPosition - vWorld);
        if (!gl_FrontFacing && !isHair) { n = -n; base *= 0.45; }
        if (kind == 0.0) { // cloth: a weave up close, and small folds
          float weave = texture2D(uStone, vec2(vHome.x + vHome.z, vHome.y) * 38.0).r; float fold = texture2D(uStone, vec2(vHome.x * 5.0 + vHome.z * 3.0, vHome.y * 3.2)).r;
          base *= 0.80 + 0.22 * weave + 0.18 * fold; n = normalize(n + vec3(dFdx(fold), 0.0, dFdy(fold)) * 0.0 + (fold - 0.5) * 0.22 * vec3(1.0, 0.4, 0.2));
        }
        float soft = isSkin ? 0.42 : 0.04; if (isSkin) base *= vec3(0.70, 0.71, 0.75);
        vec3 toSun = vec3(-0.745, 0.326, 0.582); float sun = max((dot(n, toSun) + soft) / (1.0 + soft), 0.0) * smoothstep(0.05, 0.55, vOpen);
        vec3 day = vec3(2.20, 1.66, 1.20) * sun + mix(vec3(0.46, 0.40, 0.34), vec3(0.78, 0.82, 0.98), n.y * 0.5 + 0.5) * vOpen * 1.10;
        vec3 way = uLamp - vWorld; float far = length(way); float lamp = max((dot(n, way / far) + 0.35) / 1.35, 0.0) / (0.30 + far * far) * smoothstep(0.0, 0.5, vOpen);
        vec3 fromPool = vec3(0.0, 1.5, 1.6) - vWorld; float pool = max(dot(n, normalize(fromPool)) * 0.7 + 0.3, 0.0) / (0.8 + dot(fromPool, fromPool) * 0.5);
        vec3 dark = mix(vec3(0.10, 0.12, 0.18), vec3(0.24, 0.31, 0.47), n.y * 0.5 + 0.5) * vOpen + vec3(1.95, 1.22, 0.62) * lamp + vec3(0.25, 0.75, 0.95) * pool * vOpen;
        vec3 lit = mix(day, dark, uNight); vec3 c = base * lit;
        if (isSkin) c += base * vec3(0.55, 0.12, 0.05) * lit * 0.22 * (1.0 - vOpen * 0.5); // light that passes through skin
        vec3 h = normalize(eye + mix(toSun, way / far, uNight)); float shine = pow(max(dot(n, h), 0.0), isHair ? 14.0 : 24.0);
        c += lit * shine * (isHair ? 0.030 * vOpen : isSkin ? 0.030 : kind == 3.0 ? 0.10 : 0.006);
        c += lit * pow(1.0 - max(dot(n, eye), 0.0), 4.0) * (isHair ? 0.012 : 0.035) * vOpen;
        c = curve(c * 0.92); c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        gl_FragColor = vec4(finish(c), 1.0);
      }`,
  }));
  figure.frustumCulled = false; figure.position.set(...at); figure.rotation.y = heading;
  // A shadow, long at sunset and a soft patch at night.
  const patch = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { uNight: night, uAt: { value: new Vector4(...at, 0) } },
    vertexShader: `uniform vec4 uAt; uniform float uNight; varying vec2 vAt; void main() { vAt = position.xy * 2.0; float t = position.y + 0.5; vec2 away = vec2(0.788, -0.616); vec2 long_ = away * (t * 0.86 - 0.03) + vec2(-away.y, away.x) * position.x * 0.14; vec2 round_ = position.xy * 0.24;
      vec2 o = mix(long_, round_, uNight); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(uAt.x + o.x, uAt.y + 0.010, uAt.z + o.y, 1.0); }`,
    fragmentShader: 'uniform float uNight; varying vec2 vAt; void main() { float r = mix(smoothstep(1.0, 0.4, abs(vAt.x)) * smoothstep(1.0, 0.1, vAt.y) * smoothstep(-1.0, -0.9, vAt.y), smoothstep(1.0, 0.1, length(vAt)), uNight); gl_FragColor = vec4(0.06, 0.05, 0.09, r * mix(0.42, 0.5, uNight)); }',
  }));
  patch.frustumCulled = false; patch.renderOrder = 3;
  island.add(patch, figure);

  // ---- joints
  const J = Object.fromEntries(Object.entries(head.joints).map(([k, v]) => [k, new Vector3(...v)]));
  const turn = new Matrix4(); const there = new Matrix4(); const back = new Matrix4();
  const about = (out, parent, joint, ...turns) => {
    out.copy(parent).multiply(there.makeTranslation(joint.x, joint.y, joint.z));
    for (const [axis, angle] of turns) out.multiply(turn.makeRotationAxis(axis, angle));
    return out.multiply(back.makeTranslation(-joint.x, -joint.y, -joint.z));
  };
  const [body, headBone, armL, foreL, armR, foreR, jaw] = bones;
  let before = time.value; let look = 0; let lift = 0; let wave = 0; let waving = 0; let talking = 0; let mouth = 0; let nextBlink = 2; let shut = 9;
  const local = new Vector3();
  function pose(now, camera, still) {
    const dt = clamp(now - before, 0, 0.1); before = now;
    // He looks at whoever is looking at him, as far as a neck turns.
    local.copy(camera.position); figure.parent.worldToLocal(local); local.sub(figure.position).applyAxisAngle(Y, -heading); local.y -= 0.285;
    let to = Math.atan2(local.x, local.z); if (Math.abs(to) > 2.0) to = 0; to = clamp(to, -0.95, 0.95); const up = clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.35, 0.45);
    const quick = still ? 1 : 1 - Math.exp(-dt * 3.2); look += (to - look) * quick; lift += (up - lift) * quick;
    waving = Math.max(0, waving - dt); const raise = waving > 0 ? 1 : 0; wave += (raise - wave) * (still ? 1 : 1 - Math.exp(-dt * 5.5));
    const breath = still ? 0 : Math.sin(now * 1.55); const sway = still ? 0 : Math.sin(now * 0.55);
    if (!still && now > nextBlink) { shut = 0; nextBlink = now + 2.2 + ((now * 7.77) % 1) * 3.4; }
    shut += dt; blink.value = shut < 0.22 ? Math.sin((shut / 0.22) * Math.PI) : 0;
    talking = Math.max(0, talking - dt);
    const open = talking > 0 ? 0.35 + 0.65 * Math.abs(Math.sin(now * 9.7) * 0.6 + Math.sin(now * 6.1 + 1.3) * 0.4) : 0; mouth += (open - mouth) * (1 - Math.exp(-dt * 18));
    const nod = talking > 0 ? Math.sin(now * 3.1) * 0.035 : 0;
    body.makeRotationZ(sway * 0.008).multiply(turn.makeRotationY(look * 0.16 + sway * 0.015));
    about(headBone, body, J.neck, [Y, look * 0.80], [X, -lift * 0.75 + nod + breath * 0.004], [Z, sway * 0.018 - look * 0.05]);
    about(jaw, headBone, J.jaw, [X, mouth * 0.062]);
    about(armL, body, J.UL, [Z, breath * 0.006 + 0.01], [X, sway * 0.02 - (talking > 0 ? 0.12 : 0)]); about(foreL, armL, J.AL, [X, -0.05 - (talking > 0 ? 0.42 + 0.14 * Math.sin(now * 2.3) : 0)]);
    const w = ease(clamp(wave, 0, 1)); const beat = Math.sin(now * 8.4) * 0.26 * w;
    about(armR, body, J.UR, [Z, -breath * 0.006 - 0.01 - 0.42 * w], [X, -sway * 0.02 - 0.34 * w]);
    about(foreR, armR, J.AR, [Z, -2.12 * w + beat], [X, -0.05 * (1 - w)], [Y, 1.35 * w]);
    return waving > 0 || wave > 0.01 || talking > 0 || mouth > 0.01;
  }
  return { parts: [figure, patch], figure, at, tall: 0.326, pose, greet(seconds = 2.6) { waving = seconds; }, talk(seconds) { talking = seconds; } };
}
