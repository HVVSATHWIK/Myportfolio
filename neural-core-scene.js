import {
  clamp,
  dampValue,
  getViewportTier,
  getSculptureTierConfig,
  evaluateMembranePoint,
  evaluateFilamentPoint,
  computeSculptureCamera,
  computeSculpturePlacement,
  stepCursorRippleState,
  computeAutonomousLightDir,
  advanceSimTime,
} from './neural-core-math.js';

/**
 * Builds an indexed parametric BufferGeometry for one of the sculpted asymmetric
 * liquid-glass membranes, including analytical finite-difference tangent and
 * bitangent frames so the vertex shader can recompute smooth displaced normals.
 */
function buildParametricMembraneGeometry(THREE, segsU, segsV, variant) {
  const cols = segsU + 1;
  const rows = segsV + 1;
  const vertexCount = cols * rows;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const tangents = new Float32Array(vertexCount * 3);
  const bitangents = new Float32Array(vertexCount * 3);

  const eps = 0.014;
  const p = { x: 0, y: 0, z: 0 };
  const pU1 = { x: 0, y: 0, z: 0 };
  const pU2 = { x: 0, y: 0, z: 0 };
  const pV1 = { x: 0, y: 0, z: 0 };
  const pV2 = { x: 0, y: 0, z: 0 };

  let ptr3 = 0;
  let ptr2 = 0;

  for (let iv = 0; iv < rows; iv += 1) {
    const tv = iv / segsV;
    const v = tv * 2 - 1;

    for (let iu = 0; iu < cols; iu += 1) {
      const tu = iu / segsU;
      const u = tu * 2 - 1;

      evaluateMembranePoint(u, v, variant, p);
      evaluateMembranePoint(clamp(u - eps, -1, 1), v, variant, pU1);
      evaluateMembranePoint(clamp(u + eps, -1, 1), v, variant, pU2);
      evaluateMembranePoint(u, clamp(v - eps, -1, 1), variant, pV1);
      evaluateMembranePoint(u, clamp(v + eps, -1, 1), variant, pV2);

      let tx = pU2.x - pU1.x;
      let ty = pU2.y - pU1.y;
      let tz = pU2.z - pU1.z;
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen;
      ty /= tLen;
      tz /= tLen;

      let bx = pV2.x - pV1.x;
      let by = pV2.y - pV1.y;
      let bz = pV2.z - pV1.z;
      const bLen = Math.hypot(bx, by, bz) || 1;
      bx /= bLen;
      by /= bLen;
      bz /= bLen;

      let nx = ty * bz - tz * by;
      let ny = tz * bx - tx * bz;
      let nz = tx * by - ty * bx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      positions[ptr3] = p.x;
      positions[ptr3 + 1] = p.y;
      positions[ptr3 + 2] = p.z;

      normals[ptr3] = nx;
      normals[ptr3 + 1] = ny;
      normals[ptr3 + 2] = nz;

      tangents[ptr3] = tx;
      tangents[ptr3 + 1] = ty;
      tangents[ptr3 + 2] = tz;

      bitangents[ptr3] = bx;
      bitangents[ptr3 + 1] = by;
      bitangents[ptr3 + 2] = bz;

      uvs[ptr2] = tu;
      uvs[ptr2 + 1] = tv;

      ptr3 += 3;
      ptr2 += 2;
    }
  }

  const indexCount = segsU * segsV * 6;
  const indices = vertexCount > 65535
    ? new Uint32Array(indexCount)
    : new Uint16Array(indexCount);

  let idx = 0;
  for (let iv = 0; iv < segsV; iv += 1) {
    for (let iu = 0; iu < segsU; iu += 1) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = (iv + 1) * cols + iu;
      const d = c + 1;

      indices[idx++] = a;
      indices[idx++] = b;
      indices[idx++] = c;

      indices[idx++] = b;
      indices[idx++] = d;
      indices[idx++] = c;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aTangent', new THREE.BufferAttribute(tangents, 3));
  geometry.setAttribute('aBitangent', new THREE.BufferAttribute(bitangents, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Builds a delicate, razor-thin optical light filament ribbon that hugs the natural
 * fold ridge of the primary liquid-glass membrane.
 */
function buildOpticalFilamentGeometry(THREE, segments, index) {
  const count = (segments + 1) * 2;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const indices = new Uint16Array(segments * 6);

  const pCurr = { x: 0, y: 0, z: 0 };
  const pNext = { x: 0, y: 0, z: 0 };

  let ptr3 = 0;
  let ptr2 = 0;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    evaluateFilamentPoint(t, index, pCurr);
    evaluateFilamentPoint(clamp(t + 0.01, 0, 1), index, pNext);

    const dx = pNext.x - pCurr.x;
    const dy = pNext.y - pCurr.y;
    const dz = pNext.z - pCurr.z;
    const len = Math.hypot(dx, dy, dz) || 1;

    let sx = -(dy / len);
    let sy = dx / len;
    let sz = (dz / len) * 0.25;
    const sLen = Math.hypot(sx, sy, sz) || 1;
    sx /= sLen;
    sy /= sLen;
    sz /= sLen;

    const taper = Math.sin(t * Math.PI);
    const halfWidth = (index === 0 ? 0.028 : 0.020) * (0.35 + 0.65 * taper);

    positions[ptr3] = pCurr.x - sx * halfWidth;
    positions[ptr3 + 1] = pCurr.y - sy * halfWidth;
    positions[ptr3 + 2] = pCurr.z - sz * halfWidth;
    uvs[ptr2] = t;
    uvs[ptr2 + 1] = 0;

    positions[ptr3 + 3] = pCurr.x + sx * halfWidth;
    positions[ptr3 + 4] = pCurr.y + sy * halfWidth;
    positions[ptr3 + 5] = pCurr.z + sz * halfWidth;
    uvs[ptr2 + 2] = t;
    uvs[ptr2 + 3] = 1;

    ptr3 += 6;
    ptr2 += 4;
  }

  let idx = 0;
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices[idx++] = a;
    indices[idx++] = b;
    indices[idx++] = c;
    indices[idx++] = b;
    indices[idx++] = d;
    indices[idx++] = c;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Full-screen procedural atmospheric depth backdrop behind the liquid-glass sculpture.
 * Uses slowly evolving 2D Simplex noise + domain-warped FBM with zero particles or dots.
 */
const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.999, 1.0);
  }
`;

const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uScrollPhase;
  uniform float uCardSubtlety;
  uniform vec2 uResolution;

  varying vec2 vUv;

  const vec3 COL_GLASS = vec3(0.0627, 0.1137, 0.1451); // #101d25
  const vec3 COL_SKY   = vec3(0.2196, 0.7412, 0.9725); // #38bdf8
  const vec3 COL_TEAL  = vec3(0.0000, 0.8784, 0.8157); // #00e0d0

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

  float snoise2(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m;
    m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g;
    g.x = a0.x * x0.x + h.x * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    v += 0.62 * snoise2(p);
    v += 0.38 * snoise2(p * 2.03 + vec2(7.3, 4.1));
    return v;
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
    float t = uTime * 0.42;

    // Unified directional atmospheric current gliding smoothly lower-left -> upper-right
    vec2 flowDir = normalize(vec2(0.84, 0.42));
    vec2 perpDir = vec2(-flowDir.y, flowDir.x);
    vec2 streamCoords = vec2(dot(p, flowDir) * 0.72, dot(p, perpDir) * 1.48);

    // Two-stage domain warp creates silky elongated liquid-silk currents behind the glass
    vec2 warp1 = vec2(
      fbm2(streamCoords * 1.05 - vec2(t * 0.88, uScrollPhase * 0.16)),
      fbm2(streamCoords * 0.95 - vec2(t * 0.72, -t * 0.24) + vec2(3.7, 5.2))
    );
    vec2 warped = streamCoords + warp1 * 0.62;
    float waveRibbonA = 0.5 + 0.5 * fbm2(warped * 1.15 - vec2(t * 1.16, t * 0.20));
    float waveRibbonB = 0.5 + 0.5 * snoise2(warped * 1.82 - vec2(t * 0.94, -t * 0.30) + vec2(4.3, 1.9));

    // Luminous fluid packets drifting smoothly along the same diagonal current
    float packetA = smoothstep(0.40, 0.90, 0.5 + 0.5 * sin(warped.x * 2.5 - t * 2.35 + warp1.y * 1.9));
    float packetB = smoothstep(0.46, 0.94, 0.5 + 0.5 * cos(warped.x * 1.9 - warped.y * 1.4 - t * 1.82 + warp1.x * 1.6));

    // Bias softly toward flanks and upper/lower outer edges while framing the sculpture
    float rightZone = smoothstep(-0.20, 0.95, vUv.x) * (0.65 + 0.35 * smoothstep(0.0, 0.88, 1.0 - abs(vUv.y - 0.5) * 1.3));
    float lowerLeftZone = smoothstep(0.65, 0.0, vUv.x) * smoothstep(0.78, 0.0, vUv.y);
    float outerDepth = clamp(rightZone * 0.90 + lowerLeftZone * 0.68 + 0.18, 0.0, 1.0);

    // Protect hero center contrast without hiding the ambient flow
    vec2 centerDelta = (vUv - vec2(0.48, 0.50)) / vec2(0.32, 0.34);
    float centerGuard = smoothstep(0.42, 1.24, length(centerDelta));
    float centerFloor = mix(0.20, 1.0, centerGuard);

    vec3 deepTint = mix(COL_GLASS * 1.2, COL_SKY, smoothstep(0.26, 0.84, waveRibbonA) * 0.46);
    deepTint = mix(deepTint, COL_TEAL, smoothstep(0.36, 0.88, waveRibbonB) * 0.38);
    deepTint += vec3(0.88, 0.96, 1.0) * (packetA * 0.20 + packetB * 0.13) * smoothstep(0.32, 0.94, waveRibbonA);

    float intensity = (0.08 + 0.20 * waveRibbonA * waveRibbonB + 0.15 * packetA * (0.45 + 0.55 * waveRibbonB))
      * outerDepth * centerFloor * uCardSubtlety;
    gl_FragColor = vec4(deepTint, clamp(intensity, 0.0, 0.44));
  }
`;

/**
 * Liquid-Glass Sculpture Vertex Shader:
 * 3D Simplex Noise + layered FBM + domain warping + traveling organic fold waves +
 * localized damped cursor ripple, with finite-difference normal recomputation so
 * evolving curvature continuously transforms Fresnel reflections and specular highlights.
 */
const LIQUID_GLASS_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aTangent;
  attribute vec3 aBitangent;

  uniform float uTime;
  uniform float uScrollPhase;
  uniform float uLayerPhase;
  uniform float uDeformAmp;
  uniform vec3 uCursorWorld;
  uniform float uCursorEnergy;
  uniform float uRipplePhase;
  uniform float uCursorEnabled;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vFoldField;
  varying float vFlowField;
  varying vec2 vWarp;
  varying float vRipple;
  varying vec2 vNdc;

  // Compact Three.js r128 GLSL 1.0 3D Simplex Noise
  vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod(i, 289.0);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 1.0 / 7.0;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  // Two-octave broad FBM for silky, heavy liquid-glass viscosity (zero surface crinkle)
  float fbm3(vec3 p) {
    return 0.80 * snoise(p) + 0.20 * snoise(p * 1.62 + vec3(11.3, 6.7, 4.9));
  }

  // Continuous autonomous domain-warped FBM + smooth traveling fold swell field
  vec3 evalFluidOffset(
    vec3 p,
    vec3 n,
    vec3 tVec,
    vec3 bVec,
    float time,
    float sPhase,
    float lPhase,
    out float flowOut,
    out vec2 warpOut
  ) {
    // Broad silky spatial scale + cohesive upward-sweeping current so folds visibly glide together
    vec3 flowDrift = vec3(-time * 0.28, -time * 0.62, -time * 0.22);
    vec3 q = p * 0.145 + flowDrift + vec3(lPhase * 0.36, -sPhase * 0.24, lPhase * 0.22);

    // Smooth low-frequency domain warp so large sculptural folds breathe and glide organically
    vec3 warp = vec3(
      snoise(q + vec3(0.0, 2.4, 1.3)),
      snoise(q + vec3(4.8, 1.1, 3.9)),
      snoise(q + vec3(2.1, 5.7, 0.8))
    );

    float fbmMain = fbm3(q + warp * 0.24 + vec3(0.0, -time * 0.30, sPhase * 0.16));
    float fbmSecondary = snoise(q * 1.25 - warp * 0.18 + vec3(-time * 0.16, -time * 0.42, -lPhase * 0.25));

    // Long-wavelength traveling liquid swells sweeping upward smoothly across the sculpture
    float travelA = sin(p.y * 0.44 + p.x * 0.24 - time * 1.45 + warp.x * 0.65 + lPhase);
    float travelB = cos(p.y * 0.38 - p.x * 0.32 - time * 1.05 + warp.y * 0.55 - sPhase * 0.42);
    float travelC = sin((p.y + p.z * 0.65) * 0.34 - time * 0.78 + warp.z * 0.45);

    float normalDisp = (
      fbmMain * 0.54 +
      fbmSecondary * 0.18 +
      travelA * 0.50 +
      travelB * 0.34 +
      travelC * 0.24
    ) * 0.56 * uDeformAmp;

    float tangentSlide = (warp.x * 0.26 + travelB * 0.28) * 0.22 * uDeformAmp;
    float bitangentSlide = (warp.y * 0.24 + travelA * 0.26) * 0.20 * uDeformAmp;

    flowOut = fbmMain * 0.74 + fbmSecondary * 0.26;
    warpOut = warp.xy;

    return n * normalDisp + tVec * tangentSlide + bVec * bitangentSlide;
  }

  // Localized physical indentation + gentle concentric fluid ripple around pointer
  float evalCursorRipple(vec3 localPos, out float rippleCrest) {
    rippleCrest = 0.0;
    if (uCursorEnabled < 0.5 || uCursorEnergy < 0.002) {
      return 0.0;
    }
    vec3 wPos = (modelMatrix * vec4(localPos, 1.0)).xyz;
    vec2 diff = wPos.xy - uCursorWorld.xy;
    float distSq = dot(diff, diff);
    float dist = sqrt(distSq + 0.0001);

    float indent = -0.38 * uCursorEnergy * exp(-distSq * 0.34);
    float ringEnv = exp(-distSq * 0.16) * smoothstep(0.06, 0.85, dist);
    float ringWave = 0.14 * uCursorEnergy * ringEnv * sin(dist * 3.1 - uRipplePhase);

    rippleCrest = clamp(uCursorEnergy * exp(-distSq * 0.22), 0.0, 1.0);
    return indent + ringWave;
  }

  void main() {
    vUv = uv;

    vec3 baseN = normalize(normal);
    vec3 baseT = normalize(aTangent);
    vec3 baseB = normalize(aBitangent);

    float eps = 0.085;
    float rippleCenter = 0.0;
    float rippleT = 0.0;
    float rippleB = 0.0;

    float flow0 = 0.0;
    float flowT = 0.0;
    float flowB = 0.0;
    vec2 warp0 = vec2(0.0);
    vec2 warpT = vec2(0.0);
    vec2 warpB = vec2(0.0);

    vec3 disp0 = evalFluidOffset(position, baseN, baseT, baseB, uTime, uScrollPhase, uLayerPhase, flow0, warp0);
    float cur0 = evalCursorRipple(position, rippleCenter);
    vec3 p0 = position + disp0 + baseN * cur0;

    vec3 pTBase = position + baseT * eps;
    vec3 dispT = evalFluidOffset(pTBase, baseN, baseT, baseB, uTime, uScrollPhase, uLayerPhase, flowT, warpT);
    float curT = evalCursorRipple(pTBase, rippleT);
    vec3 pT = pTBase + dispT + baseN * curT;

    vec3 pBBase = position + baseB * eps;
    vec3 dispB = evalFluidOffset(pBBase, baseN, baseT, baseB, uTime, uScrollPhase, uLayerPhase, flowB, warpB);
    float curB = evalCursorRipple(pBBase, rippleB);
    vec3 pB = pBBase + dispB + baseN * curB;

    vec3 newNormal = normalize(cross(pT - p0, pB - p0));
    if (dot(newNormal, baseN) < 0.0) {
      newNormal = -newNormal;
    }

    vec4 worldPosition = modelMatrix * vec4(p0, 1.0);
    vWorldPos = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * newNormal);
    vFoldField = dot(disp0, baseN) * 2.1 + 0.45 * sin(position.y * 0.88 + position.x * 0.62 + uTime * 0.22);
    vFlowField = flow0;
    vWarp = warp0;
    vRipple = rippleCenter;

    vec4 clipPos = projectionMatrix * viewMatrix * worldPosition;
    vNdc = clipPos.xy / max(clipPos.w, 0.0001);
    gl_Position = clipPos;
  }
`;

/**
 * Liquid-Glass Fragment Shader:
 * Preserves the exact smoked dark liquid-glass look and palette while adding
 * continuously drifting optical studio reflections and subtle, organic cyan/teal
 * light streaks traveling continuously along the curved folds.
 */
const LIQUID_GLASS_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec3 uLightDir;
  uniform float uLayerOpacity;
  uniform float uLayerTint;
  uniform float uCardSubtlety;
  uniform float uIsCounter;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vFoldField;
  varying float vFlowField;
  varying vec2 vWarp;
  varying float vRipple;
  varying vec2 vNdc;

  // Palette constants strictly matched to the portfolio design system
  const vec3 COL_BG      = vec3(0.0392, 0.0588, 0.0784); // #0a0f14
  const vec3 COL_GLASS   = vec3(0.0627, 0.1137, 0.1451); // #101d25
  const vec3 COL_SLATE   = vec3(0.3529, 0.4157, 0.4784); // #5a6a7a
  const vec3 COL_SKY     = vec3(0.2196, 0.7412, 0.9725); // #38bdf8
  const vec3 COL_TEAL    = vec3(0.0000, 0.8784, 0.8157); // #00e0d0

  // Continuously evolving dark optical studio environment map with gently drifting softbox strips
  vec3 sampleStudioEnv(vec3 dir, vec3 keyDir, float t) {
    vec3 d = normalize(dir);
    float up = d.y * 0.5 + 0.5;

    // Deep smoked-obsidian studio chamber
    vec3 env = mix(COL_BG * 0.65, COL_GLASS * 1.45, smoothstep(0.06, 0.94, up));

    // Crisp architectural light-strip softbox following the autonomously drifting key light
    vec3 stripAxis = normalize(vec3(keyDir.x, keyDir.y + 0.26, keyDir.z));
    float keyAlign = max(dot(d, stripAxis), 0.0);
    float softboxRazor = smoothstep(0.86, 0.985, keyAlign);
    float softboxCore  = pow(keyAlign, 26.0);
    float softboxHalo  = pow(keyAlign, 5.0);

    // Independently drifting secondary cool sky-blue studio strip on opposing flank
    vec3 rimAxis = normalize(vec3(
      -0.70 + 0.16 * sin(t * 0.21 + 0.5),
      0.34 + 0.14 * cos(t * 0.17 - 0.3),
      0.54 + 0.12 * sin(t * 0.13)
    ));
    float rimAlign = max(dot(d, rimAxis), 0.0);
    float rimRazor = smoothstep(0.84, 0.975, rimAlign);
    float rimRibbon = pow(rimAlign, 13.0);

    // Smoothly gliding studio horizon light strips sweeping across the curved glass folds
    float waveA = sin(d.x * 2.4 + d.z * 1.3 - t * 1.05) * 0.18 + cos(d.z * 1.8 - t * 0.64) * 0.08;
    float waveB = cos(d.x * 1.9 - d.z * 2.0 - t * 0.82) * 0.15;
    float horizonRazor = exp(-pow(d.y - waveA, 2.0) * 44.0);
    float upperStrip = exp(-pow(d.y - (0.44 + waveB * 0.78), 2.0) * 26.0) * smoothstep(-0.28, 0.85, d.x);
    float lowerStrip = exp(-pow(d.y + (0.38 - waveA * 0.68), 2.0) * 22.0) * smoothstep(-0.42, 0.78, -d.x);

    env += mix(COL_SKY, vec3(0.88, 0.96, 1.0), 0.44) * horizonRazor * 0.60;
    env += mix(COL_SKY, COL_TEAL, 0.44) * upperStrip * 0.70;
    env += mix(COL_SLATE, COL_SKY, 0.62) * lowerStrip * 0.40;
    env += mix(COL_SKY, COL_TEAL, 0.52) * softboxHalo * 0.48;
    env += mix(COL_TEAL, vec3(0.94, 0.99, 1.0), 0.66) * (softboxCore * 0.94 + softboxRazor * 0.72);
    env += mix(COL_SKY, vec3(0.90, 0.97, 1.0), 0.50) * (rimRibbon * 0.62 + rimRazor * 0.54);

    return env;
  }

  void main() {
    // Organic boundary feathering so membrane ends dissolve cleanly without hard sheet borders
    float edgeU = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float edgeV = smoothstep(0.0, 0.11, vUv.y) * smoothstep(1.0, 0.89, vUv.y);
    float edgeMask = pow(edgeU * edgeV, 0.82);
    if (edgeMask < 0.004) discard;

    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) {
      N = -N;
    }

    vec3 V = normalize(cameraPosition - vWorldPos);
    float NdotV = clamp(dot(N, V), 0.0, 1.0);

    // Physical Fresnel curve: dark transparent center, bright curved optical edges on folds
    float fresnel = pow(1.0 - NdotV, 2.85);
    float grazingRim = pow(1.0 - NdotV, 5.1);
    float foldCrest = smoothstep(0.16, 0.82, 1.0 - NdotV);

    vec3 keyDir = normalize(uLightDir);
    vec3 fillDir = normalize(vec3(
      -0.64 + 0.18 * cos(uTime * 0.19),
      0.42 + 0.12 * sin(uTime * 0.24),
      0.60
    ));
    vec3 rimDir = normalize(vec3(
      0.40 + 0.16 * sin(uTime * 0.15 + 1.2),
      -0.54 + 0.10 * cos(uTime * 0.21),
      0.68
    ));

    // Optical reflection & subtle dual-IOR refraction dispersion (cyan/sky-blue glass lensing)
    vec3 R = reflect(-V, N);
    vec3 refrCyan = refract(-V, N, 1.0 / 1.46);
    vec3 refrSky  = refract(-V, N, 1.0 / 1.37);

    vec3 envRefl = sampleStudioEnv(R, keyDir, uTime);
    vec3 envRefrCyan = sampleStudioEnv(refrCyan, keyDir, uTime * 0.88);
    vec3 envRefrSky  = sampleStudioEnv(refrSky, keyDir, uTime * 0.88);

    // Subtle chromatic dispersion split purely inside the blue/teal optical spectrum
    vec3 refractedEnv = vec3(
      envRefrSky.r * 0.88,
      mix(envRefrSky.g, envRefrCyan.g, 0.52),
      mix(envRefrCyan.b, envRefrSky.b, 0.62)
    );

    // Continuously flowing internal liquid caustics following surface thickness & fold curvature
    float foldWave = 0.5 + 0.5 * sin(
      vFoldField * 2.5 +
      vFlowField * 2.1 +
      dot(refrCyan, vec3(2.4, 1.7, -1.5)) +
      uTime * 0.42
    );
    float internalCaustic = pow(smoothstep(0.36, 0.96, foldWave), 1.55) * (0.30 + 0.70 * foldCrest);

    // Unified upward-gliding soft light streaks traveling smoothly along the curved liquid folds
    float curvedU = vUv.x + vWarp.x * 0.14;
    float curvedV = vUv.y + vWarp.y * 0.14;
    float trackA = curvedV * 1.38 + curvedU * 0.32 + vFoldField * 0.14;
    float trackB = curvedV * 1.16 - curvedU * 0.44 - vFoldField * 0.12;
    float trackC = curvedV * 0.96 + curvedU * 0.62 + vFlowField * 0.22;

    float phaseA = fract(trackA * 0.58 - uTime * 0.42 + 0.12);
    float phaseB = fract(trackB * 0.54 - uTime * 0.31 + 0.58);
    float phaseC = fract(trackC * 0.50 - uTime * 0.24 + 0.34);

    // Gradual organic breathing envelopes so streaks smoothly brighten, glide, and fade
    float breathA = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * 1.25 + curvedU * 3.1));
    float breathB = 0.40 + 0.60 * (0.5 + 0.5 * cos(uTime * 0.98 - curvedV * 2.6 + 0.7));
    float breathC = 0.38 + 0.62 * (0.5 + 0.5 * sin(uTime * 0.84 + vFlowField * 2.2 - 0.5));

    float streakA = exp(-pow((phaseA - 0.5) * 4.8, 2.0)) * breathA;
    float streakB = exp(-pow((phaseB - 0.5) * 4.4, 2.0)) * breathB;
    float streakC = exp(-pow((phaseC - 0.5) * 4.0, 2.0)) * breathC;

    // Streaks follow curved fold ridges and grazing glass contours with icy blue-white crests
    float ridgeAffinity = smoothstep(0.08, 0.76, fresnel * 0.90 + foldCrest * 0.48 + abs(vFoldField) * 0.24);
    float streakCursorReact = 1.0 + vRipple * 0.98;

    vec3 travelingStreaks = (
      mix(COL_SKY, COL_TEAL, 0.58) * streakA * 0.62 +
      mix(COL_SKY, vec3(0.90, 0.97, 1.0), 0.52) * streakB * 0.48 +
      mix(COL_SKY, COL_TEAL, 0.30) * streakC * 0.34
    ) * ridgeAffinity * streakCursorReact;

    // Restrained optical iridescence strictly bounded to slate -> sky-blue -> teal
    float iridPhase = clamp(fresnel * 1.1 + 0.28 * sin(NdotV * 5.6 + vFoldField * 1.8 + uTime * 0.26), 0.0, 1.0);
    vec3 iridTint = mix(COL_SLATE, mix(COL_SKY, COL_TEAL, smoothstep(0.26, 0.86, iridPhase)), 0.88);

    // Smoked liquid-glass volume + refracted internal light
    vec3 internalVolume = mix(COL_BG, COL_GLASS, 0.72 + 0.28 * (1.0 - NdotV));
    vec3 refractedColor = refractedEnv * 0.76 + internalVolume * 0.88;
    refractedColor += mix(COL_SKY, COL_TEAL, 0.58) * internalCaustic * 0.36;

    // Crisp multi-lobe optical glass speculars responding to continuously drifting studio lights
    vec3 H1 = normalize(keyDir + V);
    vec3 H2 = normalize(fillDir + V);
    vec3 H3 = normalize(rimDir + V);

    float specRazor = pow(max(dot(N, H1), 0.0), 175.0);
    float specSharp = pow(max(dot(N, H1), 0.0), 62.0);
    float specBroad = pow(max(dot(N, H1), 0.0), 18.0);
    float specFill  = pow(max(dot(N, H2), 0.0), 46.0);
    float specUnder = pow(max(dot(N, H3), 0.0), 30.0);

    vec3 specular =
      vec3(0.88, 0.98, 1.0) * specRazor * 1.32 +
      mix(COL_TEAL, vec3(0.82, 0.97, 1.0), 0.45) * specSharp * 0.72 +
      mix(COL_SKY, COL_TEAL, 0.48) * specBroad * 0.28 +
      mix(COL_SKY, vec3(0.82, 0.95, 1.0), 0.28) * specFill * 0.40 +
      COL_TEAL * specUnder * 0.20;

    // Subtle localized highlight bend when cursor ripples the liquid glass
    vec3 rippleSheen = mix(COL_SKY, COL_TEAL, 0.55) * vRipple * (0.20 + 0.58 * fresnel);

    // Combine optical transmission, drifting reflections, traveling streaks, rim iridescence & speculars
    vec3 color = mix(refractedColor, envRefl, clamp(0.18 + fresnel * 0.82, 0.0, 0.96));
    color += iridTint * grazingRim * 0.86;
    color += travelingStreaks;
    color += specular + rippleSheen;

    // Backface subtle darkening to strengthen overlapping layer depth cues
    if (!gl_FrontFacing) {
      color *= 0.84;
    }

    // Layer tint & scroll-based card subtlety
    color *= uLayerTint * uCardSubtlety;

    // Strict central negative-space protection so centered hero typography & CTA buttons
    // remain deeply dark, calm, and high-contrast at all scroll positions.
    vec2 centerDelta = (vNdc - vec2(-0.05, 0.02)) / vec2(0.54, 0.56);
    float centerDist = length(centerDelta);
    float centerProtection = smoothstep(0.40, 1.12, centerDist);
    float centerAttenuation = mix(0.15, 1.0, centerProtection);

    // Soft filmic compression so highlights stay luxurious and crystalline, never harsh neon
    color = color / (1.0 + color * 0.46);
    color *= centerAttenuation;

    // Glass alpha: semi-transparent dark interior, crisp along folded Fresnel rims, streaks & speculars
    float streakLift = clamp((streakA * 0.22 + streakB * 0.16) * ridgeAffinity, 0.0, 0.22);
    float highlightAlpha = clamp((specRazor + specSharp * 0.65 + specFill * 0.45) * 0.55 + streakLift, 0.0, 0.52);
    float baseAlpha = mix(0.26, 0.90, clamp(fresnel * 0.94 + foldCrest * 0.22 + highlightAlpha, 0.0, 1.0));
    float counterDim = mix(1.0, 0.78, uIsCounter);
    float alpha = baseAlpha * edgeMask * uLayerOpacity * counterDim * mix(0.26, 1.0, centerProtection) * uCardSubtlety;

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.94));
  }
`;

const FILAMENT_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uScrollPhase;

  varying vec2 vUv;
  varying vec2 vNdc;

  void main() {
    vUv = uv;
    vec3 p = position;
    float t1 = uTime * 0.95 + uScrollPhase * 0.55;
    float t2 = uTime * 0.65 - uScrollPhase * 0.38;
    p.x += sin(p.y * 0.66 - t1) * 0.26 + cos(p.y * 1.12 - t2) * 0.10;
    p.z += cos(p.y * 0.60 - t1 * 0.88) * 0.28 + sin(p.x * 0.9 - t2) * 0.09;

    vec4 clipPos = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
    vNdc = clipPos.xy / max(clipPos.w, 0.0001);
    gl_Position = clipPos;
  }
`;

const FILAMENT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uPhase;
  uniform float uCardSubtlety;

  varying vec2 vUv;
  varying vec2 vNdc;

  const vec3 COL_SKY  = vec3(0.2196, 0.7412, 0.9725);
  const vec3 COL_TEAL = vec3(0.0000, 0.8784, 0.8157);

  void main() {
    // Soft diffused internal caustic thread embedded inside the glass crease
    float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
    across = pow(clamp(across, 0.0, 1.0), 2.8);

    float along = smoothstep(0.0, 0.24, vUv.x) * smoothstep(1.0, 0.76, vUv.x);

    // Dual soft light pulses gliding cohesively upward along the fold ridge
    float travelA = fract(vUv.x - uTime * 0.36 + uPhase);
    float travelB = fract(vUv.x - uTime * 0.24 + uPhase * 1.7 + 0.35);
    float pulseA = exp(-pow((travelA - 0.5) * 3.4, 2.0)) * (0.58 + 0.42 * sin(uTime * 0.92 + uPhase * 4.0));
    float pulseB = exp(-pow((travelB - 0.5) * 4.0, 2.0)) * (0.48 + 0.52 * cos(uTime * 0.72 - uPhase * 3.0));
    float pulse = clamp(pulseA + pulseB * 0.76, 0.0, 1.35);

    vec2 centerDelta = (vNdc - vec2(-0.05, 0.02)) / vec2(0.54, 0.56);
    float centerProtection = smoothstep(0.45, 1.15, length(centerDelta));

    vec3 col = mix(COL_SKY, mix(COL_TEAL, vec3(0.92, 0.98, 1.0), 0.46), 0.38 + 0.58 * clamp(pulseA, 0.0, 1.0));
    float alpha = across * along * (0.10 + 0.34 * pulse) * centerProtection * uCardSubtlety;

    gl_FragColor = vec4(col * (0.78 + 0.56 * pulse), clamp(alpha, 0.0, 0.42));
  }
`;

/**
 * Software-WebGL-friendly frame pacing (prevents headless SwiftShader from stalling).
 */
function createFramePacer(renderer, isSoftwareGl) {
  const gl = renderer.getContext();
  const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

  return function scheduleNext(cb) {
    if (!isSoftwareGl) {
      return { type: 'raf', id: window.requestAnimationFrame(cb) };
    }
    const handle = { type: 'timer', id: 0, cancelled: false };
    const finishWait = () => {
      if (handle.cancelled) return;
      handle.id = window.setTimeout(() => {
        if (!handle.cancelled) cb();
      }, 80);
    };

    if (isWebGL2 && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        gl.flush();
        let polls = 0;
        const poll = () => {
          if (handle.cancelled) {
            gl.deleteSync(sync);
            return;
          }
          polls += 1;
          const status = gl.clientWaitSync(sync, 0, 0);
          if (
            status === gl.ALREADY_SIGNALED ||
            status === gl.CONDITION_SATISFIED ||
            status === gl.WAIT_FAILED ||
            polls >= 25
          ) {
            gl.deleteSync(sync);
            finishWait();
          } else {
            handle.id = window.setTimeout(poll, 16);
          }
        };
        handle.id = window.setTimeout(poll, 16);
        return handle;
      }
    }

    finishWait();
    return handle;
  };
}

function cancelScheduledFrame(handle) {
  if (!handle) return;
  handle.cancelled = true;
  if (handle.type === 'raf') {
    window.cancelAnimationFrame(handle.id);
  } else if (handle.id) {
    window.clearTimeout(handle.id);
  }
}

function detectSoftwareWebGL(renderer) {
  try {
    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    return /swiftshader|llvmpipe|software|angle.*swiftshader/i.test(rendererStr);
  } catch {
    return false;
  }
}

function initLiquidGlassScene() {
  const THREE = window.THREE;
  const canvas = document.getElementById('three-canvas');
  if (!THREE || !canvas) return;

  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  let isSoftwareGl = false;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    isSoftwareGl = detectSoftwareWebGL(renderer);
  } catch (err) {
    console.error('WebGL initialization failed:', err);
    return;
  }

  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 60);

  // Full-screen atmospheric depth quad (created once, zero allocations in render loop)
  const atmosphereGeometry = new THREE.PlaneBufferGeometry(2, 2);
  const sharedUniforms = {
    uTime: { value: 0 },
    uScrollPhase: { value: 0 },
    uLightDir: { value: new THREE.Vector3(0.68, 0.56, 0.47).normalize() },
    uCursorWorld: { value: new THREE.Vector3(5.0, 0.0, 0.0) },
    uCursorEnergy: { value: 0 },
    uRipplePhase: { value: 0 },
    uCursorEnabled: { value: 1 },
    uCardSubtlety: { value: 1 },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
  };

  const atmosphereMaterial = new THREE.ShaderMaterial({
    vertexShader: ATMOSPHERE_VERTEX_SHADER,
    fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uScrollPhase: sharedUniforms.uScrollPhase,
      uCardSubtlety: sharedUniforms.uCardSubtlety,
      uResolution: sharedUniforms.uResolution,
    },
  });
  const atmosphereMesh = new THREE.Mesh(atmosphereGeometry, atmosphereMaterial);
  atmosphereMesh.frustumCulled = false;
  atmosphereMesh.renderOrder = 0;
  scene.add(atmosphereMesh);

  // Root groups for the primary right-flank sculpture and lower-left counterweight fold
  const primaryGroup = new THREE.Group();
  const counterGroup = new THREE.Group();
  scene.add(primaryGroup);
  scene.add(counterGroup);

  let currentTier = '';
  let currentConfig = null;
  const disposableGeometries = [];
  const disposableMaterials = [];
  let innerMeshRef = null;
  let primaryMeshRef = null;

  function clearGroup(group) {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  function disposeTierResources() {
    clearGroup(primaryGroup);
    clearGroup(counterGroup);
    for (let i = 0; i < disposableGeometries.length; i += 1) {
      disposableGeometries[i].dispose();
    }
    for (let i = 0; i < disposableMaterials.length; i += 1) {
      disposableMaterials[i].dispose();
    }
    disposableGeometries.length = 0;
    disposableMaterials.length = 0;
    innerMeshRef = null;
    primaryMeshRef = null;
  }

  function createLiquidGlassMaterial(options) {
    const material = new THREE.ShaderMaterial({
      vertexShader: LIQUID_GLASS_VERTEX_SHADER,
      fragmentShader: LIQUID_GLASS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: sharedUniforms.uTime,
        uScrollPhase: sharedUniforms.uScrollPhase,
        uLightDir: sharedUniforms.uLightDir,
        uCursorWorld: sharedUniforms.uCursorWorld,
        uCursorEnergy: sharedUniforms.uCursorEnergy,
        uRipplePhase: sharedUniforms.uRipplePhase,
        uCursorEnabled: sharedUniforms.uCursorEnabled,
        uCardSubtlety: sharedUniforms.uCardSubtlety,
        uLayerPhase: { value: options.layerPhase },
        uDeformAmp: { value: options.deformAmp },
        uLayerOpacity: { value: options.opacity },
        uLayerTint: { value: options.tint },
        uIsCounter: { value: options.isCounter ? 1.0 : 0.0 },
      },
    });
    disposableMaterials.push(material);
    return material;
  }

  function buildSculptureForTier(tier) {
    disposeTierResources();
    currentTier = tier;
    currentConfig = getSculptureTierConfig(tier);

    // Lower segment density slightly on software WebGL for responsive headless frame pacing
    const segScale = isSoftwareGl ? 0.68 : 1.0;
    const pU = Math.max(36, Math.round(currentConfig.primarySegsU * segScale));
    const pV = Math.max(26, Math.round(currentConfig.primarySegsV * segScale));
    const iU = Math.max(28, Math.round(currentConfig.innerSegsU * segScale));
    const iV = Math.max(20, Math.round(currentConfig.innerSegsV * segScale));

    sharedUniforms.uCursorEnabled.value =
      currentConfig.enableCursorRipple && !prefersReducedMotion ? 1.0 : 0.0;

    // 1. Overlapping inner translucent fold (creates deep layered liquid-glass optics)
    const innerGeo = buildParametricMembraneGeometry(THREE, iU, iV, 'inner');
    const innerMat = createLiquidGlassMaterial({
      layerPhase: 2.15,
      deformAmp: 0.95,
      opacity: 0.78,
      tint: 0.86,
      isCounter: false,
    });
    disposableGeometries.push(innerGeo);
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.set(-0.32, 0.12, -0.58);
    innerMesh.rotation.set(0.08, 0.14, -0.06);
    innerMesh.renderOrder = 1;
    primaryGroup.add(innerMesh);
    innerMeshRef = innerMesh;

    // 2. Primary monumental folded liquid-glass membrane
    const primaryGeo = buildParametricMembraneGeometry(THREE, pU, pV, 'primary');
    const primaryMat = createLiquidGlassMaterial({
      layerPhase: 0.0,
      deformAmp: 1.0,
      opacity: 0.94,
      tint: 1.06,
      isCounter: false,
    });
    disposableGeometries.push(primaryGeo);
    const primaryMesh = new THREE.Mesh(primaryGeo, primaryMat);
    primaryMesh.renderOrder = 2;
    primaryGroup.add(primaryMesh);
    primaryMeshRef = primaryMesh;

    // 3. Delicate embedded optical ridge filaments hugging the sculpture's natural creases
    for (let f = 0; f < currentConfig.filamentCount; f += 1) {
      const fGeo = buildOpticalFilamentGeometry(THREE, currentConfig.filamentSegments, f);
      const fMat = new THREE.ShaderMaterial({
        vertexShader: FILAMENT_VERTEX_SHADER,
        fragmentShader: FILAMENT_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: sharedUniforms.uTime,
          uScrollPhase: sharedUniforms.uScrollPhase,
          uCardSubtlety: sharedUniforms.uCardSubtlety,
          uPhase: { value: f * 0.47 },
        },
      });
      disposableGeometries.push(fGeo);
      disposableMaterials.push(fMat);
      const fMesh = new THREE.Mesh(fGeo, fMat);
      fMesh.renderOrder = 3;
      primaryGroup.add(fMesh);
    }

    // 4. Delicate lower-left counterweight liquid-glass fold (desktop & tablet)
    if (currentConfig.showCounterFold) {
      const cU = Math.max(24, Math.round(currentConfig.counterSegsU * segScale));
      const cV = Math.max(16, Math.round(currentConfig.counterSegsV * segScale));
      const counterGeo = buildParametricMembraneGeometry(THREE, cU, cV, 'counter');
      const counterMat = createLiquidGlassMaterial({
        layerPhase: 4.1,
        deformAmp: 0.58,
        opacity: 0.72,
        tint: 0.82,
        isCounter: true,
      });
      disposableGeometries.push(counterGeo);
      const counterMesh = new THREE.Mesh(counterGeo, counterMat);
      counterMesh.renderOrder = 1;
      counterGroup.add(counterMesh);
    }

    const dpr = isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, currentConfig.maxPixelRatio);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    sharedUniforms.uResolution.value.set(window.innerWidth, window.innerHeight);

    canvas.dataset.sceneReady = 'true';
    canvas.dataset.sceneMode = 'liquid-glass-sculpture';
    canvas.dataset.sculptureTier = tier;
    canvas.dataset.softwareGl = String(isSoftwareGl);
  }

  function getScrollProgress() {
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    return clamp(window.scrollY / maxScroll, 0, 1);
  }

  // Smoothly damped scroll, continuous autonomous clock, and pointer state
  let targetScroll = getScrollProgress();
  let smoothedScroll = targetScroll;
  let simTime = 0;
  const ambientTimeScale = prefersReducedMotion ? 0.22 : 0.34;

  const pointerNdc = { x: 0.45, y: 0.05 };
  let pointerMovedRecently = false;
  let lastPointerMoveMs = 0;

  let rippleState = {
    x: 4.8,
    y: 0.0,
    energy: 0,
    ripplePhase: 0,
  };

  const raycaster = new THREE.Raycaster();
  const rayNdc = new THREE.Vector2();
  const interactionPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 1.0);
  const projectedCursor = new THREE.Vector3(4.8, 0.0, -1.0);

  function projectPointerToSculpturePlane() {
    rayNdc.set(pointerNdc.x, pointerNdc.y);
    raycaster.setFromCamera(rayNdc, camera);
    const hit = raycaster.ray.intersectPlane(interactionPlane, projectedCursor);
    if (!hit) {
      projectedCursor.set(pointerNdc.x * 6.0, pointerNdc.y * 3.8, -1.0);
    }
  }

  function applyChoreography(scrollVal, timeSec) {
    const width = window.innerWidth;
    const camState = computeSculptureCamera(scrollVal, width);
    const placement = computeSculpturePlacement(scrollVal, width);

    // Gentle continuous breathing parallax (primary fluid motion lives inside the shaders)
    const breathScale = prefersReducedMotion ? 0.45 : 1.0;
    const breathX = Math.sin(timeSec * 0.22) * 0.08 * breathScale;
    const breathY = Math.cos(timeSec * 0.18) * 0.07 * breathScale;

    camera.position.set(camState.x + breathX, camState.y + breathY, camState.z);
    camera.lookAt(camState.lookX, camState.lookY, camState.lookZ);
    camera.updateMatrixWorld();

    // Combine scroll-based base lighting with continuous autonomous directional light drift
    const driftedLight = computeAutonomousLightDir(
      camState.lightDirX,
      camState.lightDirY,
      camState.lightDirZ,
      timeSec
    );
    sharedUniforms.uLightDir.value.set(driftedLight.x, driftedLight.y, driftedLight.z);

    sharedUniforms.uScrollPhase.value = camState.scrollPhase;
    sharedUniforms.uCardSubtlety.value = camState.cardSubtlety;

    const p = placement.primary;
    primaryGroup.position.set(p.x, p.y, p.z);
    primaryGroup.scale.setScalar(p.scale);
    primaryGroup.rotation.set(
      p.rotX + Math.sin(timeSec * 0.20) * 0.028 * breathScale,
      p.rotY + Math.cos(timeSec * 0.16) * 0.036 * breathScale,
      p.rotZ + Math.sin(timeSec * 0.12) * 0.018 * breathScale
    );

    if (innerMeshRef) {
      // Overlapping inner membrane drifts gently out-of-phase for layered refractive depth
      innerMeshRef.rotation.y = 0.14 + Math.sin(timeSec * 0.26 + 1.1) * 0.062 * breathScale;
      innerMeshRef.rotation.x = 0.08 + Math.cos(timeSec * 0.21) * 0.040 * breathScale;
      innerMeshRef.position.z = -0.58 + Math.sin(timeSec * 0.24) * 0.14 * breathScale;
    }

    if (primaryMeshRef) {
      primaryMeshRef.position.y = Math.sin(timeSec * 0.19) * 0.07 * breathScale;
    }

    const c = placement.counter;
    counterGroup.position.set(c.x, c.y, c.z);
    counterGroup.scale.setScalar(c.scale);
    counterGroup.rotation.set(
      c.rotX + Math.cos(timeSec * 0.18) * 0.028 * breathScale,
      c.rotY + Math.sin(timeSec * 0.14) * 0.036 * breathScale,
      c.rotZ
    );

    interactionPlane.constant = -p.z;
  }

  function renderSingleFrame(timeSec, dt) {
    smoothedScroll = dampValue(smoothedScroll, targetScroll, 5.2, dt);
    sharedUniforms.uTime.value = timeSec;

    applyChoreography(smoothedScroll, timeSec);

    if (currentConfig && currentConfig.enableCursorRipple && !prefersReducedMotion) {
      const now = performance.now();
      const activeMove = pointerMovedRecently && now - lastPointerMoveMs < 180;
      projectPointerToSculpturePlane();
      rippleState = stepCursorRippleState(
        rippleState,
        projectedCursor.x,
        projectedCursor.y,
        activeMove,
        dt
      );
      sharedUniforms.uCursorWorld.value.set(rippleState.x, rippleState.y, primaryGroup.position.z);
      sharedUniforms.uCursorEnergy.value = rippleState.energy;
      sharedUniforms.uRipplePhase.value = rippleState.ripplePhase;
    } else {
      sharedUniforms.uCursorEnergy.value = 0;
    }

    renderer.render(scene, camera);
  }

  // Initial setup
  buildSculptureForTier(getViewportTier(window.innerWidth));
  renderSingleFrame(simTime, 0.016);

  // Animation loop with continuous delta-time clock, tab visibility pause, and software-WebGL pacing
  const scheduleNext = createFramePacer(renderer, isSoftwareGl);
  let frameHandle = null;
  let isRunning = false;
  let lastFrameMs = performance.now();

  function tick() {
    if (!isRunning) return;
    const now = performance.now();
    const rawDt = (now - lastFrameMs) / 1000;
    lastFrameMs = now;

    // Smooth continuous time accumulation; always animates independently of cursor/scroll
    const dt = clamp(rawDt, 0.001, 0.08);
    simTime = advanceSimTime(simTime, rawDt * ambientTimeScale, false);

    renderSingleFrame(simTime, dt);

    if (isRunning) {
      frameHandle = scheduleNext(tick);
    }
  }

  function startLoop() {
    if (isRunning) return;
    isRunning = true;
    lastFrameMs = performance.now();
    frameHandle = scheduleNext(tick);
  }

  function stopLoop() {
    isRunning = false;
    cancelScheduledFrame(frameHandle);
    frameHandle = null;
  }

  // Always animate the liquid-glass background continuously, even without cursor or scroll input
  startLoop();

  // Event listeners
  function onScroll() {
    targetScroll = getScrollProgress();
  }

  function onPointerMove(e) {
    if (!currentConfig || !currentConfig.enableCursorRipple || prefersReducedMotion) return;
    pointerNdc.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    pointerNdc.y = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    pointerMovedRecently = true;
    lastPointerMoveMs = performance.now();
  }

  function onPointerLeave() {
    pointerMovedRecently = false;
  }

  let resizeTimer = null;
  function onResize() {
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
    sharedUniforms.uResolution.value.set(window.innerWidth, window.innerHeight);

    const nextTier = getViewportTier(window.innerWidth);
    if (nextTier !== currentTier) {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        buildSculptureForTier(nextTier);
        renderSingleFrame(simTime, 0.016);
      }, 120);
    } else if (currentConfig) {
      const dpr = isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio || 1, currentConfig.maxPixelRatio);
      renderer.setPixelRatio(dpr);
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      if (prefersReducedMotion) {
        renderSingleFrame(simTime, 0.016);
      }
    }
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
    }
  }

  function cleanup() {
    stopLoop();
    window.clearTimeout(resizeTimer);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('beforeunload', cleanup);
    disposeTierResources();
    atmosphereGeometry.dispose();
    atmosphereMaterial.dispose();
    renderer.dispose();
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerleave', onPointerLeave, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('beforeunload', cleanup);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLiquidGlassScene, { once: true });
} else {
  initLiquidGlassScene();
}
