# A rally in the rain

[Watch the comparison](https://nanolize.github.io/nanolize-rally/) · [Put the videos on the left](https://nanolize.github.io/nanolize-rally/?layout=video-left) · [Blender project](https://github.com/NVlabs/nanolize/tree/code2video-rally)

We used GPT-6.3 Astra with the nano-code2video harness to recreate OpenAI’s [GPT-Ada rally demo](https://openai.com/index/voyager/#animation-and-game-development) in Blender. This site compares a 13-second section of the two drives. Drag a divider to inspect the mesh and the finished render at the same instant. The players start with playback and dividers linked. Use the two switches to control them independently.

## Run locally

Clone the repository and serve its root with any static HTTP server. For example, with Python 3 installed, run the following commands.

```sh
git clone https://github.com/nanolize/nanolize-rally.git
cd nanolize-rally
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the default layout](http://127.0.0.1:8000/) or [the video-left layout](http://127.0.0.1:8000/?layout=video-left). There is no build step. The site works at a domain root or under a project path.

## How it works

- `index.html` and `style.css` define the responsive layouts, introduction, controls and film gallery.
- `rally.js` synchronizes playback, seeking, mesh reveals, fullscreen controls and quality switching. `instruments.js` supplies the time-based readouts below the players.
- `media/` contains the comparison clips, posters, film stills, logos, local fonts and font licenses. Each clip spans 312 frames at 24 fps. At 720p the mesh and render are stacked in one stream per player. At 1080p and 4K the two views use separate streams. The 4K GPT-Ada view is upscaled from a 1080p source.
- Auto mode adapts to connection and playback conditions. To test a specific resolution, use `?quality=hd`, `?quality=1080p` or `?quality=4k`. Combine either layout with a quality setting, for example `?layout=video-left&quality=1080p`.

## Publishing

GitHub Pages serves the root of `main` with `.nojekyll`. If the site moves, update the canonical and social preview URLs in `index.html`. Other hosts should support HTTP byte ranges for video seeking.

The [rally scene source](https://github.com/NVlabs/nanolize/tree/code2video-rally) lives in NVlabs/nanolize. The [six other films](https://github.com/ggeeyyi/nanolize#nano-code2video) open from their linked originals. OpenAI Sans loads from OpenAI’s CDN with a local DM Sans fallback. The original reference footage, logos and fonts belong to their respective owners.
