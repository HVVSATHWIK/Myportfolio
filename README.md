# Portfolio of Veerendranath VS Hari

Source for [veerhari.vercel.app](https://veerhari.vercel.app/): a 3D island where every place is a project. Scrolling moves the camera from sunset to night and back to sunrise. You can also step onto the island and walk around: open the dojo, use the instruments in the observatory, or shrink down to street size in the city. The water of the waterfall forms a welcome as it falls, and a 3D me next to it says who I am when tapped.

Plain HTML, CSS and JavaScript with no build step.

| File | What it holds |
| :-- | :-- |
| `index.html` | All the words, projects and links |
| `scenes.js` | Where the camera stands for each section, and the time of day |
| `world.js` | The island, sea and sky |
| `falls.js` | The waterfall whose water writes the welcome |
| `person.js` | Me in 3D: joints, waving, talking and blinking |
| `life.js` | The people, and the gulls that pick their own routes and landing spots |
| `places.js` | The rooms and streets people can walk into, with their moving parts |
| `walk.js` | Walking: keys, mouse and touch, what is solid, doors, sounds and grass |
| `main.js` | Ties the scroll position to the camera, and starts the walk |
| `island/` | The Python scripts that model the island and work out its light |

## Walking

Press **Walk around the island**. <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> walks, holding the right mouse button and dragging looks around, <kbd>Shift</kbd> runs, <kbd>E</kbd> opens and uses things, <kbd>N</kbd> switches between day and night, and <kbd>Esc</kbd> leaves. On a phone, the left thumb walks and the right thumb looks.

## How it stays fast

Light and shadows are worked out ahead of time in Blender, once for sunset and once for night, and stored in textures. The browser only blends the two. Before the first picture appears, the page times itself and picks a picture size the machine can keep up with. It draws at full speed only while the view moves, reuses the last water reflection while it stands still, and stops drawing when nobody has touched the page for 40 seconds or the island is out of view.

The rooms and streets are fetched after the page has settled, or when someone starts to walk on a phone. The rooms behind the city's windows are not modelled: the shader works out which wall you would see through each window.

The motion button pauses everything, and visitors whose device asks for less motion start with it paused. Without WebGL, a picture of the island takes its place.

## Run it

```bash
npm install
npm run dev    # http://localhost:3000
```

To rebuild the island (Python 3.13, about two hours on two processor cores):

```bash
pip install bpy numpy scipy pillow opencv-python pyoidn
cd island
python build.py bake 1     # models the island and bakes its light
python build.py crops      # grows the greenhouse plants and bakes theirs
python build.py falls 44   # models the waterfall, and bakes it and the ground around it
python tiles.py            # paints the close-up materials
python build.py places 40  # builds the dojo, observatory and city, and bakes their light
python pack.py             # writes assets/island
python pack_places.py      # writes the places, and the map of where people can walk
```

The 3D me is made in `island/person`: `measure.py` finds the points of the face in two photos (which are not in this repository), `fit.py` shapes a base head to them, `tex.py`, `hair.py` and `body.py` add skin, hair and clothes, and `join.py` packs it all. The base body is from [MakeHuman](https://github.com/makehumancommunity/makehuman) (CC0), and the face points come from [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0).

`vendor/three.js` is a trimmed build of [Three.js](https://threejs.org/) 0.188.0 (MIT). The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo) (SIL Open Font License).
