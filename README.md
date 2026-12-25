# A rally in the rain

[Watch the comparison](https://nanolize.github.io/nanolize-rally/) · [Blender project](https://github.com/NVlabs/nanolize/tree/code2video-rally)

We used GPT-6.3 Astra with the nano-code2video harness to recreate OpenAI’s [GPT-Ada rally demo](https://openai.com/index/voyager/#animation-and-game-development) in Blender. This site compares a 13-second section of the two drives. Drag a divider to inspect the mesh and the finished render at the same instant. The players start with playback and dividers linked. Use the two switches to control them independently.

Below the first screen, a ride laboratory puts the film’s clay cutaway of the car on a road. It replays the film’s own 480 Hz vehicle record, or runs the same ride model live in the browser on a test road, and traces each bump from the tyre to the suspension, the seat, the driver’s helmet and the camera mount.

A second chapter looks closer. One frame of the film is shown at its full 3840 × 2160 with the film’s own mesh pass under a divider, and the view flies to eight details: the driver’s hands, the wheel and its display, the switch panel, the forest, the visor, the wet road, standing water and the drops on the glass. Four clay cutaways of the same car play in the same stage.

The next chapter sets one moment beside GPT-Ada: the reference picture and our frame at the same elapsed time, each over its own mesh pass, with a view that flies all four pictures to the same part: the hands, the display, the switch panel, the road and standing water. Both films are shown at 1920 × 1080, the size of the GPT-Ada pictures.

Another chapter shows the weather. The film was rendered three times from the same drive, Rainy, Dry and Sunny; the chapter plays all 40 seconds of the three as upright bands of one picture, always on the same frame, with two dividers to move and four places to stop at.

The last chapter puts rain on the windscreen. It steps the rules of the film’s water simulation live: every drop lands, sits, runs, merges and is wiped, and the ford’s muddy water crosses the glass as a sheet that flows, tears and dries to a film. It is drawn over a dry-weather frame of the film, beside the film’s own clay pass and frames of the same glass.

## Run locally

Clone the repository and serve its root with any static HTTP server. For example, with Python 3 installed, run the following commands.

```sh
git clone https://github.com/nanolize/nanolize-rally.git
cd nanolize-rally
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the comparison](http://127.0.0.1:8000/). There is no build step. The site works at a domain root or under a project path.

## How it works

- `index.html` and `style.css` define the responsive layout, introduction, controls and film gallery.
- `rally.js` synchronizes playback, seeking, mesh reveals, fullscreen controls and quality switching. `instruments.js` supplies the time-based readouts below the players.
- `media/` contains the comparison clips, posters, film stills, logos, local fonts and font licenses. Each clip spans 312 frames at 24 fps. At 720p the mesh and render are stacked in one stream per player. At 1080p and 4K the two views use separate streams. The 4K GPT-Ada view is upscaled from a 1080p source.
- `more.css` styles the chapters below the first screen with the same tokens as `style.css`.
- `lab.js` draws the ride laboratory: the car, the five traces and their controls. `ride.js` is a JavaScript port of the vertical part of `scene/simulate.py` in the rally source (same constants, same fourteen substeps per 480 Hz record), with the driver’s helmet and the camera’s soft mount. `roads.js` builds the test roads on the film’s 5 cm grid. On load the page feeds the port the recorded road and prints how closely it follows the film’s suspension records.
- `media/lab/chassis.bin` is the car in the laboratory: the rolling chassis of the film’s clay cutaway (roll cage, seat, driver, dashboard, steering wheel and running gear), taken from the scene file of the clay edit at frame 742, where the front wheels point straight. It holds 510,837 triangles in 68 meshes, one for each material of each part that moves on its own: the body, the head, and for a front and a rear corner the knuckle, the rolling wheel, the strut, its coil, its piston rod and four links. The right-hand corners are drawn as mirrors of the left. The driver’s gloves, suit and helmet are decimated to 16,000, 40,000 and 32,000 triangles, parts smaller than 15 mm and surface dirt are left out, and the motion-blurred spoke disc is replaced by the twelve spokes it stands for. The file is a gzip stream of a JSON header and the meshes, with positions as 16-bit steps across each mesh’s box. `lab.js` seats each corner as `clay/chassis.py` in the rally source does, from the suspension travel in the record. The camera and its mount are not in the clay scene and are built in `lab.js`.
- `media/data/telemetry.bin` holds 44 channels of the film’s 480 Hz record (19,201 rows, 16 bits each) behind a JSON header. `media/data/stage.json` holds the run’s statistics and events.
- `media/vendor/three.module.min.js` is three.js r170 under the MIT license in `three-LICENSE.txt`.
- The laboratory takes its state from the address for testing: `?road=stage|tarmac|gravel|washboard|potholes|brow`, `kmh=40–125`, `keys=24|60|120|480`, `view=front|side|wheel|driver`, `rate=1|0.25|0.05`, `shake=8`, `t=seconds`, `play=0`, and for stills `eye=bearing,elevation,distance,x,y,z` for any viewpoint and `fine=1` to keep shadows and full resolution on a slow machine.
- `look.js` runs the “look closer” chapter: the divider, the marks and the flights to each detail, and the clay clips. Its captions quote constants of the rally source. `media/look/f306.webp` and `f152.webp` are frames 306 and 152 of the Rainy film at 3840 × 2160 (`-s` copies are 1280 wide and load first), `m306.webp` and `m152.webp` are the same frames of the film’s mesh pass, and `clay-*.mp4` are the four clay takes at 1080p with their posters. For testing, `?look=hands|wheel|switches|forest|visor|road|water|drops|chassis|paddle|suspension|camera` opens on that view and `split=0–100` places the divider.
- `rain.js` draws the rain panel with WebGL 2 and wires its controls. `pane.js` is a JavaScript port of the pane rules in `water/wet.py` of the rally source: drop sizes and fall speeds, what holds a bead and what moves it, merging, shed beads and trails, the blade, and the thrown sheet on its grid. Two things are not the film’s: the pane’s slope and glass area are fitted to the film’s 125,692 recorded landings (33° from level, 1.19 m²), and water standing more than 2.5 mm thick is removed, because the film’s flow law otherwise lets it pile up where air and gravity balance.
- `media/lab/cab.jpg` is frame 1933 of the dry-weather film with the parked wiper painted out, `cab-glass.png` is the matte of its windscreen, and `glass.json` maps the pane’s chart onto the frame and holds the blade’s geometry. `media/lab/splash.mp4` stacks the clay pass over the finished frames of the ford.
- The rain panel takes its state from the address too: `?rain=light|film|steady|heavy|burst`, `rkmh=0–125`, `wiper=off|film|fast`, `glass=cab|glass|close`, `alone=1`, `rrate=1|0.25|0.05`, `rplay=0`, and for stills `warm=seconds` of rain before the first picture and `wash=seconds` since the ford’s wave was thrown.
- `pair.js` runs the chapter beside GPT-Ada. In `media/pair/`, `a306.webp` is the reference picture that stands at the elapsed time of film frame 306 (picture `round((306 - 1) × 1.25)` of its 30 fps), `am306.webp` is the same moment of the reference mesh clip, `n306.webp` is frame 306 of the Rainy film scaled down from 3840 × 2160, and `nm306.webp` is that frame of our mesh pass; the `152` files are the same four for frame 152. All are 1920 × 1080. Each pair in `pair.js` is two windows of one width, one on each film, because the two models do not put a part at the same pixel. For testing, `?pair=hands|display|switches|road|water|whole|152` opens on that view.
- `sky.js` runs the weather chapter. `media/sky/weather.mp4` is the three films stacked in one stream, Rainy over Dry over Sunny, each 1280 × 720, all 960 frames at 24 fps; `weather-s.mp4` is the same at 768 × 432 a film for phones and small stages, and `weather.webp` is the still of frame 152 shown before the stream arrives. The page draws three bands of the present frame onto a canvas, so the weathers cannot drift apart. Gear and speed on its rail come from `media/data/telemetry.bin`, the record all three films were rendered from. The table and captions quote the rally source (`scene/look.py`, `render/rainy.py`, `render/dry.py`, `render/sunny.py`). For testing, `?sky=all|rainy|dry|sunny` or `cut=a,b` places the dividers, `place=bend|mist|ford|tunnel` or `frame=1–960` opens paused there, and `film=small|big` picks the stream.
- Auto mode adapts to connection and playback conditions. To test a specific resolution, use `?quality=hd`, `?quality=1080p` or `?quality=4k`.

## Publishing

GitHub Pages serves the root of `main` with `.nojekyll`. If the site moves, update the canonical and social preview URLs in `index.html`. Other hosts should support HTTP byte ranges for video seeking.

The [rally scene source](https://github.com/NVlabs/nanolize/tree/code2video-rally) lives in NVlabs/nanolize. The [six other films](https://github.com/ggeeyyi/nanolize#nano-code2video) open in new tabs on X. OpenAI Sans loads from OpenAI’s CDN with a local DM Sans fallback. The original reference footage, logos and fonts belong to their respective owners.
