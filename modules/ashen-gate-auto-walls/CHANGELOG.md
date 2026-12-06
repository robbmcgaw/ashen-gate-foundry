## 0.1.0 — 2026-12-06

First version. **Auto Walls** walls a scene from its map image.

- **Walls toolbar → Auto Walls** (GM only) opens a small window beside the map. Every change runs again in the browser and redraws a preview on the map: walls are orange lines, doors are blue lines with a ring in the middle. Nothing is made until you choose **Create walls**.
- Two methods: **Floor outline** walls the edge of the floor (rooms on a dark or plain background, caves), **Drawn lines** follows wall strokes and walls their middle (ink-style maps); solid dark areas are not strokes, so use Floor outline for rooms on a dark background. **Walls and empty space are** Auto, Darker or Lighter.
- **Sensitivity** and **Detail** sliders; **Fine-tuning** has Smoothing, Ignore specks, Shortest loose wall, Straighten and Snap to grid (off, quarter, half or whole square, half by default; hex grids never snap). Nearly level and upright walls are made exact first, so a straight wall snaps as one.
- **Suggest doors**: a gap about one square wide in a straight wall becomes a closed door.
- **Skip walls already there** leaves out walls the scene already has, so you can run it again after changing the settings.
- **Undo last walls** and **Remove auto walls…** delete only walls Auto Walls made (each carries the module's flag); walls you drew stay.
- Scenes with more than one level: it reads the viewed level's map and puts the walls on that level.
- Tests cover the detection, snapping, doors, placement on the scene and the toolbar button (mocked). Check the window, the preview and the walls in Forge.
