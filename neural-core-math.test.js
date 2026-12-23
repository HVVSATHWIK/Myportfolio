import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  lerp,
  smoothstep,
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

test('core interpolation helpers clamp and damp smoothly', () => {
  assert.equal(clamp(1.8, 0, 1), 1);
  assert.equal(clamp(-2, 0, 1), 0);
  assert.equal(lerp(4, 10, 0.5), 7);
  assert.equal(smoothstep(0, 1, 0), 0);
  assert.equal(smoothstep(0, 1, 1), 1);
  const d = dampValue(0, 10, 4, 0.016);
  assert.ok(d > 0 && d < 10);
  assert.equal(dampValue(5, 10, 4, 0), 5);
});

test('evaluateMembranePoint creates asymmetric non-spherical folded 3D geometry', () => {
  const pLeft = evaluateMembranePoint(-0.8, 0.2, 'primary');
  const pRight = evaluateMembranePoint(0.8, 0.2, 'primary');
  const pTop = evaluateMembranePoint(0, 0.9, 'primary');
  const pBot = evaluateMembranePoint(0, -0.9, 'primary');

  // Substantial vertical span and folded depth variation
  assert.ok(pTop.y - pBot.y > 7.5);
  assert.notEqual(Math.round(pLeft.z * 100), Math.round(pRight.z * 100));

  // Inner and counterweight variants return valid finite coordinates
  const inner = evaluateMembranePoint(0.3, -0.4, 'inner');
  const counter = evaluateMembranePoint(-0.2, 0.5, 'counter');
  assert.ok(Number.isFinite(inner.x) && Number.isFinite(inner.z));
  assert.ok(Number.isFinite(counter.x) && Number.isFinite(counter.y));

  // Embedded filament stays aligned with the primary fold surface
  const fil = evaluateFilamentPoint(0.5, 0);
  assert.ok(Number.isFinite(fil.x) && Number.isFinite(fil.y) && Number.isFinite(fil.z));
});

test('computeSculpturePlacement frames primary sculpture on the right clear of centered hero text', () => {
  const desktop = computeSculpturePlacement(0, 1440);
  assert.ok(desktop.primary.x >= 5.0, `Expected right-flank x >= 5.0, got ${desktop.primary.x}`);
  assert.ok(desktop.counter.x <= -5.5, `Expected lower-left counterweight x <= -5.5, got ${desktop.counter.x}`);

  const scrolled = computeSculpturePlacement(0.8, 1440);
  assert.notEqual(desktop.primary.rotY, scrolled.primary.rotY);
  // Subtle viewing-angle shift only, never full rotation
  assert.ok(Math.abs(scrolled.primary.rotY - desktop.primary.rotY) < 0.8);

  const mobile = computeSculpturePlacement(0, 390);
  assert.ok(mobile.primary.scale < desktop.primary.scale);
});

test('computeSculptureCamera evolves gradually on scroll and adapts across viewport tiers', () => {
  assert.equal(getViewportTier(1440), 'desktop');
  assert.equal(getViewportTier(960), 'tablet');
  assert.equal(getViewportTier(390), 'mobile');

  const deskCfg = getSculptureTierConfig('desktop');
  const mobCfg = getSculptureTierConfig('mobile');
  assert.ok(mobCfg.primarySegsU < deskCfg.primarySegsU);
  assert.equal(mobCfg.enableCursorRipple, false);
  assert.equal(mobCfg.showCounterFold, false);

  const top = computeSculptureCamera(0, 1440);
  const bottom = computeSculptureCamera(1, 1440);
  assert.ok(top.y > bottom.y);
  assert.notEqual(top.lightDirX, bottom.lightDirX);
});

test('stepCursorRippleState injects energy on movement and relaxes calmly when idle', () => {
  let state = { x: 0, y: 0, energy: 0, ripplePhase: 0 };
  state = stepCursorRippleState(state, 3.5, 1.0, true, 0.016);
  assert.ok(state.energy > 0.05);

  const peakEnergy = state.energy;
  for (let i = 0; i < 40; i++) {
    state = stepCursorRippleState(state, state.x, state.y, false, 0.05);
  }
  assert.ok(state.energy < peakEnergy * 0.25, `Expected energy to relax, got ${state.energy}`);
});

test('autonomous light direction drifts continuously and simTime advances smoothly without jumps', () => {
  const l0 = computeAutonomousLightDir(0.68, 0.56, 0.47, 0);
  const l5 = computeAutonomousLightDir(0.68, 0.56, 0.47, 5);
  const l12 = computeAutonomousLightDir(0.68, 0.56, 0.47, 12);

  // Always normalized unit vectors
  assert.ok(Math.abs(Math.hypot(l0.x, l0.y, l0.z) - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(l5.x, l5.y, l5.z) - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(l12.x, l12.y, l12.z) - 1) < 1e-6);

  // Visibly evolves over idle seconds without returning to identical state
  const delta05 = Math.hypot(l5.x - l0.x, l5.y - l0.y, l5.z - l0.z);
  const delta512 = Math.hypot(l12.x - l5.x, l12.y - l5.y, l12.z - l5.z);
  assert.ok(delta05 > 0.08, `Expected visible light drift over 5s, got ${delta05}`);
  assert.ok(delta512 > 0.08, `Expected continued light drift over 7s, got ${delta512}`);

  // Continuous simTime clamps huge tab-resume spikes and freezes cleanly when paused
  assert.equal(advanceSimTime(10, 5.0, true), 10);
  assert.equal(advanceSimTime(10, 5.0, false), 10.08);
  assert.ok(Math.abs(advanceSimTime(10, 0.016, false) - 10.016) < 1e-6);
});

