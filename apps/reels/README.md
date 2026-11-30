# Reels

The web app's real pages with made-up data, played by scripts. The
public site runs them live in an iframe; they can also be recorded.

- `src/scenes/<name>/scene.svelte.ts` exports `scene: Scene`
  (`src/stage/types.ts`): the first page, the data and the script.
- `src/kit/` replaces SvelteKit and every `*.remote.ts`. A scene gives
  one handler per remote function. A handler may read `$state`; when
  the script changes that state the UI follows.
- `src/stage/director.svelte.ts` is what a script can do: `click`,
  `type`, `key`, `move`, `zoom`, `wide`, `title`, `wait`, `go`,
  `open_tab`, and `emit` (a server event to an EventSource path).
- `src/stage/defaults.ts` is the workspace every scene starts with.
- The app's pages come from `@werkerai/web/reels`
  (`apps/web/src/reels.ts`), which only this workspace may import.

```sh
pnpm reels:dev                                    # port 5240
pnpm reels:record <scene>                         # out/<scene>.mp4
pnpm reels:record <scene> --theme=dark            # out/<scene>-dark.mp4
pnpm reels:record <scene> --out=out-check         # another folder
```

`pnpm reels:build` builds the stage into
`apps/site/static/reels/build/` (not in git), which the site needs to
run them. After it, `pnpm reels:stills` takes each reel's first frame
into `apps/site/src/lib/reels/`, which the site shows until the reel
runs.

`pnpm reels:play` plays every built reel to its end, as CI does, so a
change to the app that breaks one is caught.

Recording needs `ffmpeg` and Playwright's Chromium. Preview:
`http://localhost:5240/?scene=<name>&theme=dark`; the camera only
shows in a recording. A target that is not found fails the recording.
Restart the dev server if a new scene folder is not found.
