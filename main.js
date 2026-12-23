import { STOPS } from './stops.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hero = document.querySelector('.hero');
const card = document.querySelector('#card');
const places = document.querySelector('#places');
const light = document.querySelector('#light');
let world = null;
let current = null;
let night = false;

const make = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function setNight(on) {
  night = on;
  hero.classList.toggle('night', on);
  light.textContent = on ? 'Turn on the sun' : 'Turn off the sun';
  world?.setNight(on);
}

function go(id) {
  if (id === current) return;
  const left = current;
  current = id;
  const stop = STOPS.find((s) => s.id === id);
  card.hidden = !stop;
  for (const button of places.children) button.setAttribute('aria-pressed', button.dataset.stop === id);
  hero.classList.toggle('visiting', Boolean(stop));
  if (stop) {
    const at = STOPS.indexOf(stop);
    const next = STOPS[(at + 1) % STOPS.length];
    const heading = make('h2', { tabIndex: -1, textContent: stop.name });
    card.replaceChildren(
      heading,
      make('p', { className: 'stack', textContent: stop.stack }),
      make('p', { textContent: stop.text }),
      make('p', { className: 'links' }, ...stop.links.map(([textContent, href]) => make('a', { textContent, href }))),
      make('p', { className: 'controls' },
        make('button', { type: 'button', textContent: `Next: ${next.name}`, onclick: () => go(next.id) }),
        make('button', { type: 'button', textContent: 'Back to the island', onclick: () => go(null) })),
    );
    heading.focus({ preventScroll: true });
  } else {
    places.querySelector(`[data-stop="${left}"]`)?.focus({ preventScroll: true });
  }
  if (id === 'library') setNight(true);
  else if (left === 'library') setNight(false);
  world?.goTo(id);
}

for (const { id, name } of STOPS) {
  const button = make('button', { type: 'button', textContent: name, onclick: () => go(id) });
  button.dataset.stop = id;
  button.setAttribute('aria-pressed', 'false');
  places.append(button);
}
light.addEventListener('click', () => setNight(!night));
hero.addEventListener('keydown', (e) => { if (e.key === 'Escape' && current) go(null); });

try {
  const { createWorld } = await import('./world.js');
  world = createWorld(document.querySelector('#world'), STOPS, { still, onPick: go });
  for (const button of places.children) world.attachLabel(button.dataset.stop, button);
  if (night) world.setNight(true);
  if (current) world.goTo(current);
  hero.classList.add('ready');
} catch (error) {
  console.warn('3D view unavailable', error);
  hero.classList.add('flat'); // The buttons still open every project.
}
