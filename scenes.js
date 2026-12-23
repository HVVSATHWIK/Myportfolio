// Where the camera stands for each part of the page.
// `from` is the camera, `to` is what it looks at, `night` runs from sunset (0) to full night (1).
// `side` moves the subject away from the words: 1 is the far right of the screen, 0 the middle.
// `photo: 0` switches the hologram off, where it would stand behind the words.
export const SCENES = {
  top: { from: [8.4, 8.2, 31.5], to: [0, 2.1, 0], night: 0, side: 0.32, spin: true },
  about: { from: [0.55, 2.62, 6.35], to: [0, 2.32, 1], night: 1, side: 0.42 },
  dojo: { from: [9.6, 3.5, 9.2], to: [5.25, 1.95, 2.8], night: 1, side: 0.4 },
  farm: { from: [-9.3, 3.7, 8.7], to: [-5.2, 1.25, 3.2], night: 0.92, side: 0.4 },
  dome: { from: [-7.2, 5.0, 2.4], to: [-3.5, 5.0, -4.2], night: 1, side: 0.4 },
  city: { from: [12.6, 5.9, -1.2], to: [5.0, 2.6, -3.4], night: 1, side: 0.42, photo: 0 },
  mast: { from: [-3.4, 7.6, 1.6], to: [0.7, 5.7, -5.9], night: 0.55, side: 0.4 },
  contact: { from: [23.5, 6.4, -21.5], to: [0, 2.9, 0], night: 0, side: 0.3, spin: true },
};
