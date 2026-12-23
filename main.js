const root = document.documentElement;
const motion = document.querySelector('#motion');
const scenes = [...document.querySelectorAll('.scene')];
const solid = document.querySelector('.solid');
const scrim = document.querySelector('.scrim');
const rail = [...document.querySelectorAll('.rail a')];
let world = null;
let position = 0;

// Start still for people whose device asks for less motion. The button overrides it.
let moving = !matchMedia('(prefers-reduced-motion: reduce)').matches;
try {
  moving = JSON.parse(localStorage.getItem('moving')) ?? moving;
} catch { /* Storage is blocked, so use the device setting. */ }

// ---- scrolling: each scene is pinned for a while, and the camera travels in between
let marks = [];
function measure() {
  const view = innerHeight;
  marks = scenes.map((scene) => {
    const start = scene.getBoundingClientRect().top + scrollY;
    return { start, end: start + Math.max(scene.offsetHeight - view, 0) };
  });
  update();
}

function update() {
  const y = scrollY;
  position = scenes.length - 1;
  for (let i = 0; i < marks.length - 1; i++) {
    if (y >= marks[i + 1].start) continue;
    position = y <= marks[i].end ? i : i + (y - marks[i].end) / (marks[i + 1].start - marks[i].end);
    break;
  }
  const target = moving ? position : Math.round(position);
  world?.scrollTo(target);
  scenes.forEach((scene, i) => {
    const away = Math.abs(position - i);
    scene.firstElementChild.style.opacity = moving && away > 0.001 ? Math.max(0, 1.25 - away * 2.6) : 1;
  });
  const near = Math.round(position);
  scrim.style.opacity = near === 0 ? 0.75 : 1;
  const covered = solid.getBoundingClientRect();
  world?.setAwake(!(covered.top <= 0 && covered.bottom >= innerHeight));
  root.classList.toggle('reading', covered.top < innerHeight * 0.5 && covered.bottom > innerHeight * 0.5);
  for (const link of rail) {
    if (link.hash === `#${scenes[near].id}`) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  root.classList.toggle('arrived', position > 0.5 && position < scenes.length - 1.5);
}

let queued = false;
addEventListener('scroll', () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; update(); });
}, { passive: true });
new ResizeObserver(measure).observe(document.body);
addEventListener('resize', measure);

// Links to a place on the island fly straight there, instead of scrolling past the others.
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (!link || !world || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const to = scenes.findIndex((scene) => `#${scene.id}` === link.hash);
  if (to < 0) return;
  e.preventDefault();
  history.pushState(null, '', to ? link.hash : location.pathname);
  world.flyTo(to);
  scrollTo({ top: marks[to].start + (marks[to].end - marks[to].start) * 0.3, behavior: 'instant' });
  const copy = scenes[to].querySelector('.copy');
  copy.classList.remove('arriving');
  void copy.offsetWidth; // Restarts the fade.
  copy.classList.add('arriving');
  copy.tabIndex = -1;
  copy.focus({ preventScroll: true });
});

function setMotion(on) {
  moving = on;
  root.classList.toggle('still', !on);
  motion.querySelector('span').textContent = on ? 'Pause motion' : 'Play motion';
  motion.setAttribute('aria-label', on ? 'Pause motion' : 'Play motion');
  world?.setMotion(on);
  update();
}
motion.addEventListener('click', () => {
  setMotion(!moving);
  try {
    localStorage.setItem('moving', moving);
  } catch { /* Not remembered, but still applied. */ }
});
measure();
setMotion(moving);

try {
  const { createWorld } = await import('./world.js');
  world = await createWorld(document.querySelector('#world'), { moving, onReady: () => root.classList.add('ready') });
  motion.hidden = false;
  setMotion(moving);
  const names = { dojo: ['Robo-Dojo', [5.3, 3.7, 3.0]], farm: ['AgriResolve AI', [-5.3, 2.0, 3.5]], dome: ['LitasDark', [-3.7, 5.5, -4.2]], city: ['SmartCity', [5.0, 4.6, -3.4]], mast: ['NetMonit', [0.7, 7.3, -5.9]] };
  for (const [id, [name, at]] of Object.entries(names)) {
    const node = Object.assign(document.createElement('a'), { href: `#${id}`, textContent: name, tabIndex: -1 });
    document.querySelector('#labels').append(node);
    world.addLabel(node, at);
  }
  addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (Math.round(position) % (scenes.length - 1) === 0) world.turnBy(e.key === 'ArrowLeft' ? -0.35 : 0.35);
  });
  window.island = world;
} catch (error) {
  console.warn('3D view unavailable', error); // A picture of the island stays behind the words.
}
