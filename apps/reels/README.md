# Reels

The web app's real pages with made-up data, played by scripts. The
public site runs them live in an iframe.

- `src/scenes/<name>/scene.svelte.ts` exports `scene: Scene`
  (`src/stage/types.ts`): the first page, the data and the script.
- `src/kit/` replaces SvelteKit and every `*.remote.ts`. A scene gives
  one handler per remote function. A handler may read `$state`; when
  the script changes that state the UI follows.
- `src/stage/director.svelte.ts` is what a script can do: `click`,
  `type`, `key`, `move`, `zoom`, `wide`, `title`, `wait`, `go`,
  `open_tab`, and `emit` (a server event to an EventSource path).
- A scene plays in two shapes (`frames` in `src/stage/camera.ts`):
  wide, and tall, the app as on a phone. In the tall one `zoom` only
  scrolls to its target, and a script can ask `director.phone` for a
  step it needs there.
- `src/stage/defaults.ts` is the workspace every scene starts with.
- The app's pages come from `@werkerai/web/reels`
  (`apps/web/src/reels.ts`), which only this workspace may import.

```sh
pnpm reels:dev                                    # port 5240
```

`pnpm reels:build` builds the stage into
`apps/site/static/reels/build/` (not in git), which the site needs to
run them. After it, `pnpm reels:stills` takes each reel's first frame
in both shapes into `apps/site/src/lib/reels/`, which the site shows
until the reel runs.

`pnpm reels:play` plays every built reel to its end in both shapes, as
CI does, and fails one that asks to scroll past its page's end, so a
change to the app that breaks one is caught.

Preview one scene without the camera:
`http://localhost:5240/?scene=<name>&theme=dark`. A target that is not
found fails the reel. Restart the dev server if a new scene folder is
not found.
