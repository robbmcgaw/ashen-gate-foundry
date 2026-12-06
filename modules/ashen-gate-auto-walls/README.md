# Ashen Gate | Auto Walls

Module ID `ashen-gate-auto-walls` · Foundry V14 · any system. Walls a scene from its map image. GM only.

Open it from **Walls controls → Auto Walls** (the wand button). The window sits beside the map; the preview is drawn on the map and updates as you change a setting. **Create walls** makes them; nothing changes before that.

## How it finds walls

All in the browser, from the map image of the viewed scene (the viewed level's background on a scene with levels). No outside service.

- **Floor outline**: brightness splits the map into floor and not-floor (Otsu's threshold, moved by **Sensitivity**), small specks are cleared, and the edge of the floor is traced (marching squares). The map's own border is not walled.
- **Drawn lines**: the wall strokes are kept (areas thicker than about two thirds of a square are not strokes and are dropped), thinned to their centre line (Zhang-Suen) and followed between ends and junctions. Short loose spurs are dropped.
- Both are straightened (Douglas-Peucker, **Straighten**), placed on the scene (the image fills the scene rectangle, shifted by its offset), squared up (runs within 5° of level or upright are made exact), snapped to the grid (**Snap to grid**; hex grids never snap), and repeated segments and segments lying along a longer one are removed.
- **Suggest doors**: two wall ends or corners 0.6 to 1.6 squares apart, where the wall on each side runs on in line with the gap and nothing closes it, get a closed door between them.
- **Skip walls already there**: a segment lying on an existing wall (within a fifth of a square) is left out.

**Detail** is analysis pixels per grid square; very large maps are read at most at 3 million pixels.

## Walls it makes

Ordinary walls and closed doors (Foundry's defaults for movement, sight, light and sound). Each carries `flags.ashen-gate-auto-walls.batch`. **Undo last walls** deletes the last batch made in this session on this scene; **Remove auto walls…** (asks first) deletes every flagged wall on the scene. Walls without the flag are never touched.

## API

`game.modules.get('ashen-gate-auto-walls').api.open()` opens the window (GM only).

## Files

- `scripts/detect.mjs`: image to polylines (pure).
- `scripts/walls.mjs`: polylines to wall segments, snapping, doors, wall data (pure).
- `scripts/scene.mjs`: which image, where it sits, the grid, the toolbar button (pure, takes Foundry objects).
- `scripts/view.mjs`: the window markup and Help.
- `scripts/main.mjs`: Foundry glue (window, image loading, preview, hooks).
