import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, HemisphereLight, MathUtils,
  PCFShadowMap, PerspectiveCamera, PointLight, Points, PointsMaterial, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { Robot3DModel } from './vendor/robot.js';
import { glowing, makeCloud, makeIsland, makeStop } from './models.js';

const RADIUS = 9.4;
const REACH = 6.15;
const FACING = 0.6; // The side of the island the camera looks from.
const { damp, lerp, clamp, degToRad } = MathUtils;

export function createWorld(canvas, stopList, { moving, onPick, freeSpace }) {
  let still = !moving;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 1, 240);
  const island = new Group();
  scene.add(island);

  const sky = new HemisphereLight('#dff1ff', '#b98f5e', 1.5);
  const sun = new DirectionalLight('#ffe9c4', 3.3);
  sun.position.set(-7, 14, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sky, sun);

  const stops = stopList.map((stop) => {
    const a = degToRad(stop.angle);
    return { ...stop, x: Math.cos(a) * REACH, z: Math.sin(a) * REACH };
  });
  island.add(makeIsland(stops, RADIUS));
  for (const stop of stops) {
    Object.assign(stop, makeStop(stop.id));
    stop.group.position.set(stop.x, 0, stop.z);
    stop.group.rotation.y = FACING;
    stop.group.traverse((part) => { part.userData.stop = stop.id; });
    island.add(stop.group);
  }
  const lamp = new PointLight('#ffc46b', 0, 7, 1.6);
  const book = stops.find((s) => s.id === 'library');
  lamp.position.set(book.x + 0.2, 2, book.z - 0.2);
  island.add(lamp);

  const clouds = [[-9, 5.4, -6, 3], [8, 6.6, -9, 8], [14, 4.6, -5, 21], [-15, 2.6, -4, 34]].map(([x, y, z, seed]) => {
    const cloud = makeCloud(seed);
    cloud.position.set(x, y, z);
    cloud.userData.x = x;
    scene.add(cloud);
    return cloud;
  });

  const dots = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i++) {
    const a = i * 2.399;
    const y = -12 + ((i * 61) % 260) / 7;
    dots.set([Math.cos(a) * 42, y, Math.sin(a) * 42], i * 3);
  }
  const starShape = new BufferGeometry();
  starShape.setAttribute('position', new BufferAttribute(dots, 3));
  const stars = new Points(starShape, new PointsMaterial({ color: '#ffffff', size: 0.22, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(stars);

  // The guide, and its rival in the ring. Both use the game's own animation code.
  const makeFighter = (accent, glow) => {
    const model = new Robot3DModel({ primaryColor: '#f4f1e8', accentColor: accent, emissiveColor: glow });
    const holder = new Group();
    holder.add(model.group);
    holder.scale.setScalar(0.34);
    island.add(holder);
    model.group.traverse((part) => { if (part.isMesh && !part.material.transparent) part.castShadow = true; });
    return {
      model, holder, look: new Vector2(0.56, 0.83),
      state: { x: 400, y: 0, z: 0, facing: 1, animState: 'idle', hitFlash: 0, lastAction: 'idle', strikeHand: 0 },
    };
  };
  const guide = makeFighter('#2563eb', '#38bdf8');
  const rival = makeFighter('#d9463b', '#ff6a4d');
  guide.model.group.traverse((part) => { part.userData.guide = true; });

  const ring = stops.find((s) => s.id === 'dojo');
  const across = new Vector2(Math.cos(FACING), -Math.sin(FACING)); // Left to right, as the camera sees it.
  const corner = (side) => new Vector2(ring.x + across.x * side, ring.z + across.y * side);
  const rivalSpot = corner(0.62);
  rival.holder.position.set(rivalSpot.x, 0.38, rivalSpot.y);
  rival.look.copy(across).negate();

  let route = [];
  let current = null;
  let night = 0;
  let nightGoal = 0;
  let clock = 0;
  let last = 0;
  let frame = 0;
  let onScreen = true;
  let wide = true;
  let spin = 0;
  let spinGoal = 0;
  let zoomOut = 1;
  let drop = 0; // How far below the middle the island sits on narrow screens.
  let dropGoal = 0;
  let trickEnds = 0;
  const target = new Vector3(0, 0.4, 0);
  const view = { distance: 34, height: 0.52 };
  const pointer = new Vector2();

  const standAt = (stop) => {
    if (stop.id === 'dojo') return corner(-0.62);
    const length = Math.hypot(stop.x, stop.z);
    const d = length - 2.55;
    // Stand to one side of the city, which would otherwise be hidden.
    const aside = stop.id === 'city' ? 1.5 : 0;
    return new Vector2((stop.x / length) * d + across.x * aside, (stop.z / length) * d + across.y * aside);
  };

  function walk(delta) {
    const { holder, look, state } = guide;
    const next = route[0];
    state.lastAction = next ? 'moveLeft' : 'idle';
    if (next) {
      const dx = next.x - holder.position.x;
      const dz = next.y - holder.position.z;
      const gap = Math.hypot(dx, dz);
      const step = delta * 4.2;
      if (gap <= step) {
        holder.position.x = next.x;
        holder.position.z = next.y;
        route.shift();
      } else {
        holder.position.x += (dx / gap) * step;
        holder.position.z += (dz / gap) * step;
        look.set(dx / gap, dz / gap);
      }
    } else if (current?.id === 'dojo') look.copy(across);
    else if (current) look.set(0.56, 0.83);
    else look.set(0.56 + pointer.x * 0.9, 0.83 - pointer.x * 0.6);
    // Step up into the ring.
    const toRing = Math.max(Math.abs(holder.position.x - ring.x), Math.abs(holder.position.z - ring.z));
    holder.position.y = damp(holder.position.y, toRing < 1.75 ? 0.38 : 0.05, 14, delta);
  }

  function spar() {
    const fighting = current?.id === 'dojo' && !route.length;
    const beat = Math.floor(clock * 1.7);
    const phase = clock * 1.7 - beat;
    const turn = beat % 6;
    const swing = phase < 0.45;
    const moves = ['punching', 'kicking', 'punching'];
    for (const [me, mine] of [[guide, turn % 2 === 0], [rival, turn % 2 === 1]]) {
      const { state } = me;
      if (!fighting) {
        state.animState = me === guide && clock < trickEnds ? 'kicking' : 'idle';
        state.hitFlash = 0;
        continue;
      }
      state.strikeHand = beat % 4 < 2 ? 0 : 1;
      state.animState = swing ? (mine ? moves[turn >> 1] : 'blocking') : 'idle';
    }
  }

  function pose({ model, look, state }, delta) {
    // Unwind full turns so the robot always takes the short way round.
    const goal = Math.atan2(look.x, look.y);
    const { rotation } = model.group;
    while (rotation.y - goal > Math.PI) rotation.y -= Math.PI * 2;
    while (rotation.y - goal < -Math.PI) rotation.y += Math.PI * 2;
    model.updatePose(state, { x: 400 + look.x * 300, z: look.y * 440 - 8, y: 0 }, delta);
  }

  const dayTint = [new Color('#dff1ff'), new Color('#7f94dd')];
  const sunTint = [new Color('#ffe9c4'), new Color('#9db4ff')];

  function paint(delta) {
    clock += delta;
    const quick = still ? 1000 : 1;
    walk(still ? 10 : delta);
    spar();
    pose(guide, delta);
    pose(rival, delta);

    night = damp(night, nightGoal, 3.2 * quick, delta);
    sky.color.lerpColors(...dayTint, night);
    sky.intensity = lerp(1.5, 0.75, night);
    sun.color.lerpColors(...sunTint, night);
    sun.intensity = lerp(3.3, 0.95, night);
    glowing.emissiveIntensity = night * 2.1;
    lamp.intensity = night * 11;
    stars.material.opacity = night * 0.9;
    for (const stop of stops) stop.update?.(clock, current?.id === stop.id, still, night);
    if (!still) {
      island.position.y = Math.sin(clock * 0.7) * 0.1;
      clouds.forEach((cloud, i) => { cloud.position.x = cloud.userData.x + Math.sin(clock * 0.09 + i * 2) * 1.6; });
    }

    const rate = 2.6 * quick;
    target.x = damp(target.x, current ? current.x * 0.94 : 0, rate, delta);
    target.z = damp(target.z, current ? current.z * 0.94 : 0, rate, delta);
    target.y = damp(target.y, current ? 1 : -0.3, rate, delta);
    view.distance = damp(view.distance, current ? 17 * zoomOut : 39 * zoomOut, rate, delta);
    view.height = damp(view.height, current ? 0.4 : 0.5, rate, delta);
    spin = damp(spin, spinGoal, 7 * quick, delta);
    const around = FACING + spin + (still || current ? 0 : pointer.x * 0.06);
    camera.position.set(
      target.x + Math.sin(around) * Math.cos(view.height) * view.distance,
      target.y + Math.sin(view.height) * view.distance,
      target.z + Math.cos(around) * Math.cos(view.height) * view.distance,
    );
    camera.lookAt(target);
    if (!wide) {
      drop = damp(drop, dropGoal, rate, delta);
      const { clientWidth: w, clientHeight: h } = canvas;
      camera.setViewOffset(w, h, 0, -h * drop, w, h);
    }
    renderer.render(scene, camera);
    if (wide) pinLabels();
  }

  const spot = new Vector3();
  function pinLabels() {
    const { clientWidth: w, clientHeight: h } = canvas;
    for (const stop of stops) {
      if (!stop.label) continue;
      spot.set(stop.x, stop.height + island.position.y, stop.z).project(camera);
      stop.label.style.transform = `translate(${((spot.x + 1) / 2) * w}px, ${((1 - spot.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  }

  function loop(now) {
    frame = 0;
    const delta = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    paint(delta);
    if (onScreen && !document.hidden && !still) frame = requestAnimationFrame(loop);
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(loop); };
  // With reduced motion on, draw a few settled frames instead of animating.
  const refresh = () => {
    if (!still) return wake();
    for (let i = 0; i < 30; i++) paint(0.05);
  };

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    wide = matchMedia('(min-width: 60rem)').matches;
    renderer.setPixelRatio(Math.min(devicePixelRatio, wide ? 2 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // On wide screens the words sit on the left, so slide the island right.
    if (wide) camera.setViewOffset(w, h, -w * 0.185, -h * 0.02, w, h);
    frameIsland();
    camera.updateProjectionMatrix();
    refresh();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) wake();
  }).observe(canvas);
  document.addEventListener('visibilitychange', wake);

  // Fit the island, or the place being visited, into the part of the screen
  // that the words and buttons leave free.
  function frameIsland() {
    const { clientHeight: h } = canvas;
    for (const cloud of clouds) cloud.visible = wide; // On phones they would sit behind the words.
    if (wide) {
      zoomOut = Math.max(1, 1.55 / camera.aspect);
      return;
    }
    const { top, bottom } = freeSpace();
    const room = Math.max(0.2, (bottom - top) / h);
    dropGoal = (top + bottom) / 2 / h - 0.5;
    zoomOut = current
      ? Math.max(1.02 / camera.aspect, 0.8 / room)
      : Math.max(1.02 / camera.aspect, 0.76 / room);
  }

  const ray = new Raycaster();
  const under = (e) => {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    return ray.intersectObject(island, true)[0]?.object.userData ?? {};
  };
  let grip = null;
  canvas.addEventListener('pointerdown', (e) => {
    grip = { x: e.clientX, spin: spinGoal, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (grip) {
      if (Math.abs(e.clientX - grip.x) > 6) grip.moved = true;
      if (grip.moved) spinGoal = clamp(grip.spin - (e.clientX - grip.x) * 0.005, -1.1, 1.1);
      if (still) refresh();
    } else if (e.pointerType === 'mouse') {
      const hit = under(e);
      canvas.style.cursor = hit.stop || hit.guide ? 'pointer' : 'grab';
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (grip && !grip.moved) {
      const hit = under(e);
      if (hit.stop) onPick(hit.stop);
      else if (hit.guide) trickEnds = clock + 0.5;
    }
    grip = null;
  });
  canvas.addEventListener('pointercancel', () => { grip = null; });
  addEventListener('pointermove', (e) => { pointer.x = (e.clientX / innerWidth) * 2 - 1; });

  return {
    attachLabel(id, element) {
      stops.find((s) => s.id === id).label = element;
    },
    // Walk back through the plaza, then out along the next path.
    goTo(id) {
      const next = stops.find((s) => s.id === id) ?? null;
      if (next === current) return;
      const here = guide.holder.position;
      route = Math.hypot(here.x, here.z) > 1.6 ? [new Vector2(0, 0)] : [];
      if (next) route.push(standAt(next));
      current = next;
      spinGoal = 0;
      frameIsland();
      refresh();
    },
    setMotion(on) {
      still = !on;
      refresh();
    },
    setNight(on) {
      nightGoal = on ? 1 : 0;
      refresh();
    },
  };
}
