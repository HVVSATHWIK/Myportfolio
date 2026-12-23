/**
 * Parametric liquid-glass sculpture geometry math, scroll choreography,
 * and damped physical cursor ripple dynamics.
 *
 * Pure JS math module with zero DOM or Three.js dependencies so it can be
 * verified deterministically with node:test.
 */

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const span = edge1 - edge0;
  if (span === 0) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

export function dampValue(current, target, lambda, delta) {
  const safeDelta = clamp(delta, 0, 0.1);
  return lerp(current, target, 1 - Math.exp(-lambda * safeDelta));
}

export function getViewportTier(viewportWidth) {
  if (viewportWidth < 768) return 'mobile';
  if (viewportWidth < 1120) return 'tablet';
  return 'desktop';
}

/**
 * Responsive geometry & shader density budgets per viewport tier.
 */
export function getSculptureTierConfig(tier) {
  if (tier === 'mobile') {
    return {
      primarySegsU: 60,
      primarySegsV: 42,
      innerSegsU: 44,
      innerSegsV: 30,
      showCounterFold: false,
      counterSegsU: 32,
      counterSegsV: 20,
      filamentCount: 1,
      filamentSegments: 48,
      enableCursorRipple: false,
      maxPixelRatio: 1.5,
    };
  }
  if (tier === 'tablet') {
    return {
      primarySegsU: 88,
      primarySegsV: 58,
      innerSegsU: 62,
      innerSegsV: 40,
      showCounterFold: true,
      counterSegsU: 48,
      counterSegsV: 28,
      filamentCount: 2,
      filamentSegments: 64,
      enableCursorRipple: true,
      maxPixelRatio: 1.75,
    };
  }
  return {
    primarySegsU: 118,
    primarySegsV: 76,
    innerSegsU: 84,
    innerSegsV: 54,
    showCounterFold: true,
    counterSegsU: 64,
    counterSegsV: 36,
    filamentCount: 2,
    filamentSegments: 80,
    enableCursorRipple: true,
    maxPixelRatio: 2.0,
  };
}

/**
 * Evaluates a point on one of the sculpted asymmetric folded liquid-glass surfaces
 * for normalized coordinates u, v in [-1, 1].
 *
 * Variants:
 *  - 'primary': Monumental folded silk-glass ribbon membrane curving in an asymmetric
 *    S-fold with helical depth pleats and organic tapered wings.
 *  - 'inner':   Partially overlapping counter-folded inner optical membrane creating
 *    layered translucent glass depth and intersecting Fresnel rims.
 *  - 'counter': Delicate outer lower-left liquid fold complementing the primary sculpture
 *    while leaving the central viewport completely dark and uncluttered.
 */
export function evaluateMembranePoint(u, v, variant = 'primary', out = { x: 0, y: 0, z: 0 }) {
  if (variant === 'inner') {
    // Intertwined inner translucent fold with steeper helical twist and deeper depth wave
    const widthProfile = 1.0 - 0.34 * v * v + 0.14 * Math.sin(v * 2.4 + 0.5);
    const localU = u * 2.15 * widthProfile;
    const spineX = 0.35 * Math.sin(v * 1.9 + 0.7) - 0.28 * v * v;
    const spineY = v * 3.85;
    const spineZ = -0.72 + 0.65 * Math.cos(v * 1.65 - 0.3);

    const twist = 0.62 * v + 0.32 * Math.sin(v * 1.8);
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    const foldWave =
      0.58 * Math.sin(localU * 1.35 + v * 1.6) +
      0.24 * Math.cos(localU * 2.2 - v * 2.1);

    const rx = localU * cosT - foldWave * sinT;
    const rz = localU * sinT + foldWave * cosT;

    out.x = spineX + rx;
    out.y = spineY + 0.28 * Math.sin(localU * 1.2 + v);
    out.z = spineZ + rz - 0.25 * u * u;
    return out;
  }

  if (variant === 'counter') {
    // Delicate lower-left sweeping translucent ribbon fold (outer framing accent)
    const widthProfile = 0.85 - 0.42 * v * v;
    const localU = u * 1.35 * widthProfile;
    const spineX = v * 2.45 + 0.35 * Math.sin(v * 2.2);
    const spineY = 0.78 * Math.sin(v * 1.55 - 0.5) - 0.42 * v * v;
    const spineZ = -1.6 + 0.52 * Math.cos(v * 1.7 + 0.4);

    const twist = 0.55 * v + 0.4;
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);
    const pleat = 0.34 * Math.sin(localU * 1.8 + v * 1.9);

    out.x = spineX + pleat * 0.45;
    out.y = spineY + localU * cosT - pleat * sinT;
    out.z = spineZ + localU * sinT + pleat * cosT;
    return out;
  }

  // 'primary': Monumental, deliberately asymmetric folded liquid-glass sculpture
  // Variable width creates organic billowing lobes and pinched fluid waists
  const widthProfile =
    1.0 -
    0.26 * v * v +
    0.2 * Math.sin(v * 2.15 - 0.4) +
    0.09 * Math.cos(v * 3.6 + 0.6);
  const localU = u * 3.15 * widthProfile;

  // Sweeping S-curved sculptural spine extending above and below the viewport
  const spineX =
    0.72 * Math.sin(v * 1.55 - 0.35) +
    0.34 * Math.cos(v * 2.6 + 0.4) +
    0.22 * v * v;
  const spineY = v * 4.85;
  const spineZ = 0.88 * Math.cos(v * 1.4 + 0.25) - 0.38 * Math.sin(v * 2.5);

  // Smooth helical twist + multi-scale architectural glass pleats
  const twist = 0.52 * v + 0.38 * Math.sin(v * 1.45 + 0.3);
  const cosT = Math.cos(twist);
  const sinT = Math.sin(twist);

  const primaryFold = 0.82 * Math.sin(localU * 1.05 + v * 1.45 + 0.4);
  const secondaryPleat = 0.34 * Math.cos(localU * 1.85 - v * 1.95);
  const curledRim = -0.42 * Math.pow(Math.abs(u), 2.4) * (1.0 + 0.35 * Math.sin(v * 2.0));
  const surfaceDepth = primaryFold + secondaryPleat + curledRim;

  const rx = localU * cosT - surfaceDepth * sinT;
  const rz = localU * sinT + surfaceDepth * cosT;

  out.x = spineX + rx;
  out.y = spineY + 0.38 * Math.sin(localU * 0.95 - v * 1.2);
  out.z = spineZ + rz;
  return out;
}

/**
 * Evaluates a graceful curved optical light filament embedded along the primary
 * sculpture's natural liquid ridge (t in [0, 1]).
 */
export function evaluateFilamentPoint(t, index = 0, out = { x: 0, y: 0, z: 0 }) {
  const v = lerp(-0.92, 0.92, t);
  const uBase = index === 0 ? -0.32 + 0.14 * Math.sin(v * 2.1) : 0.24 + 0.12 * Math.cos(v * 1.8);
  evaluateMembranePoint(uBase, v, 'primary', out);
  // Slight offset forward along Z so the optical caustic ridge sits cleanly on the glass fold
  out.z += index === 0 ? 0.14 : -0.1;
  return out;
}

/**
 * Computes continuous scroll-linked camera rig and evolving cinematic lighting direction.
 * Never jumps abruptly or zooms aggressively; reveals different sweeping facets of
 * the same liquid-glass sculpture as the visitor scrolls through sections.
 */
export function computeSculptureCamera(scrollProgress, viewportWidth) {
  const s = clamp(scrollProgress, 0, 1);
  const tier = getViewportTier(viewportWidth);

  const baseZ = tier === 'mobile' ? 10.6 : tier === 'tablet' ? 9.8 : 9.2;
  const scrollX = Math.sin(s * Math.PI * 1.15) * (tier === 'mobile' ? 0.22 : 0.58);
  const scrollY = lerp(0.18, -0.78, s);
  const scrollZ = baseZ + Math.sin(s * Math.PI) * 0.65;

  // Lighting evolves gracefully across sections so specular folds catch shifting cyan/teal glints
  const lightAzimuth = lerp(0.55, 1.55, s);
  const lightElevation = lerp(0.62, 0.28, s);

  return {
    x: scrollX,
    y: scrollY,
    z: scrollZ,
    lookX: scrollX * 0.25,
    lookY: scrollY * 0.42,
    lookZ: -1.4,
    lightDirX: Math.cos(lightAzimuth) * Math.cos(lightElevation),
    lightDirY: Math.sin(lightElevation),
    lightDirZ: Math.sin(lightAzimuth) * Math.cos(lightElevation),
    scrollPhase: s * 1.85,
    // Slightly soften intensity behind dense Skills/Projects cards while keeping sculptural beauty
    cardSubtlety: 1.0 - 0.16 * Math.sin(s * Math.PI),
  };
}

/**
 * Computes the asymmetrical placement and subtle viewing-angle evolution of the primary
 * sculpture and its lower-left counterweight fold.
 * The primary sculpture sits on the right side and extends partially beyond the right
 * viewport edge, leaving the central hero typography completely dark and unobstructed.
 */
export function computeSculpturePlacement(scrollProgress, viewportWidth) {
  const s = clamp(scrollProgress, 0, 1);
  const tier = getViewportTier(viewportWidth);

  const isMobile = tier === 'mobile';
  const isTablet = tier === 'tablet';

  const primaryX = isMobile ? 2.35 : isTablet ? 4.15 : 5.05;
  const primaryY = isMobile ? 0.22 : 0.05;
  const primaryZ = isMobile ? -2.25 : isTablet ? -1.4 : -1.0;
  const primaryScale = isMobile ? 0.78 : isTablet ? 0.9 : 1.06;

  // Subtle viewing-angle shift on scroll (NOT a planet-like continuous spin)
  const rotX = lerp(-0.08, 0.14, s);
  const rotY = lerp(-0.34, 0.08, s);
  const rotZ = lerp(-0.14, -0.04, s);

  return {
    primary: {
      x: primaryX - Math.sin(s * Math.PI) * (isMobile ? 0.12 : 0.28),
      y: primaryY + lerp(0.28, -0.32, s),
      z: primaryZ - Math.sin(s * Math.PI) * 0.35,
      scale: primaryScale,
      rotX,
      rotY,
      rotZ,
    },
    counter: {
      x: isTablet ? -5.1 : -6.15,
      y: -3.25 + lerp(0.18, -0.15, s),
      z: -2.2,
      scale: isTablet ? 0.78 : 0.94,
      rotX: 0.18 - s * 0.12,
      rotY: 0.32 + s * 0.18,
      rotZ: 0.24,
    },
  };
}

/**
 * Updates damped physical cursor ripple state (energy injects smoothly on movement
 * and relaxes gently back to 0 when the pointer rests so the liquid surface settles).
 */
export function stepCursorRippleState(state, targetX, targetY, hasMoved, dt) {
  const safeDt = clamp(dt, 0, 0.1);
  const prevX = state.x;
  const prevY = state.y;

  const nextX = dampValue(prevX, targetX, 6.5, safeDt);
  const nextY = dampValue(prevY, targetY, 6.5, safeDt);
  const speed = Math.hypot(nextX - prevX, nextY - prevY) / Math.max(safeDt, 0.004);

  const injected = hasMoved ? clamp(speed * 0.075, 0, 0.85) : 0;
  const targetEnergy = Math.max(injected, hasMoved ? 0.22 : 0);
  const decayLambda = targetEnergy > state.energy ? 7.0 : 1.45;
  const nextEnergy = clamp(dampValue(state.energy, targetEnergy, decayLambda, safeDt), 0, 1);

  return {
    x: nextX,
    y: nextY,
    energy: nextEnergy,
    ripplePhase: state.ripplePhase + safeDt * (1.6 + nextEnergy * 2.2),
  };
}

/**
 * Computes a continuously drifting directional light vector around a scroll-defined
 * base direction using incommensurate slow frequencies so specular highlights and
 * studio reflections evolve organically even when completely idle.
 */
export function computeAutonomousLightDir(baseX, baseY, baseZ, timeSec) {
  const t = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);

  // Non-repeating slow orbital drift in azimuth and elevation
  const driftAz =
    0.34 * Math.sin(t * 0.23 + 0.4) +
    0.18 * Math.cos(t * 0.137 - 0.9) +
    0.09 * Math.sin(t * 0.083 + 1.7);
  const driftEl =
    0.22 * Math.cos(t * 0.19 - 0.3) +
    0.11 * Math.sin(t * 0.113 + 0.8);

  const cosA = Math.cos(driftAz);
  const sinA = Math.sin(driftAz);

  // Rotate base vector gently around Y, then tilt elevation smoothly
  const rx = baseX * cosA - baseZ * sinA;
  const rz = baseX * sinA + baseZ * cosA;
  const ry = baseY + driftEl;

  const len = Math.hypot(rx, ry, rz) || 1;
  return {
    x: rx / len,
    y: ry / len,
    z: rz / len,
  };
}

/**
 * Advances continuous shader simulation time smoothly without resetting on idle
 * or jumping when resuming from a hidden browser tab.
 */
export function advanceSimTime(currentSimTime, deltaSec, isPaused = false) {
  if (isPaused) return currentSimTime;
  const safeDt = clamp(Number.isFinite(deltaSec) ? deltaSec : 0, 0, 0.08);
  return currentSimTime + safeDt;
}

