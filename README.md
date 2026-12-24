# Portfolio of Veerendranath VS Hari

Source for [veerhari.vercel.app](https://veerhari.vercel.app/): a 3D island where every place is a project. Scrolling moves the camera from sunset to night and back to sunrise.

Plain HTML, CSS and JavaScript with no build step.

| File | What it holds |
| :-- | :-- |
| `index.html` | All the words, projects and links |
| `scenes.js` | Where the camera stands for each section, and the time of day |
| `world.js` | The island, sea, sky and hologram |
| `life.js` | The people, and the gulls that pick their own routes and landing spots |
| `main.js` | Ties the scroll position to the camera |
| `island/` | The Python scripts that model the island and work out its light |

## How it stays fast

Light and shadows are worked out ahead of time in Blender, once for sunset and once for night, and stored in textures. The browser only blends the two. Before the first picture appears, the page times itself and picks a picture size the machine can keep up with. It draws at full speed only while the view moves, reuses the last water reflection while it stands still, and stops drawing when nobody has touched the page for 40 seconds or the island is out of view.

The motion button pauses everything, and visitors whose device asks for less motion start with it paused. Without WebGL, a picture of the island takes its place.

## Run it

```bash
npm install
npm run dev    # http://localhost:3000
```

To rebuild the island (Python 3.13, about an hour on two processor cores):

```bash
pip install bpy numpy scipy pillow opencv-python
cd island
python photo.py            # cuts out the photo for the hologram
python build.py bake 1     # models the island and bakes its light
python build.py rock       # only after changing the rock: bakes just the ground again
python build.py crops      # grows the greenhouse plants and bakes theirs
python pack.py             # writes assets/island
```

`vendor/three.js` is a trimmed build of [Three.js](https://threejs.org/) 0.188.0 (MIT). The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License).
