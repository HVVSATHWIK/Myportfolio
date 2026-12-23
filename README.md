# Portfolio

Source for [veerhari.vercel.app](https://veerhari.vercel.app/): a small 3D island where every place is a project.

Plain HTML, CSS and JavaScript with no build step.

| File | What it holds |
| :-- | :-- |
| `stops.js` | The projects on the island. Edit this to change names, text or links |
| `models.js` | The island and its buildings, made from simple shapes |
| `world.js` | Camera, light, day and night, and the robot guide |
| `main.js` | The project cards and buttons |

The guide is the fighter from [Robo-Dojo](https://github.com/HVVSATHWIK/RL-Playground), running that project's own animation code. If the browser has no WebGL, the buttons still open every project.

```bash
npm install
npm run dev    # http://localhost:3000
```

`vendor/three.js` is a trimmed build of [Three.js](https://threejs.org/) 0.188.0 (MIT). The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License).
