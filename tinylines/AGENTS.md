# Tiny Lines agents

An original transport game on a hex sphere, its own name, look and texts. `index.html`; `src/hexsphere.js` (the grid, from
Bomb Earth), `src/world.js` (terrain, towns, industries, all from the seed), `src/game.js` (the rules, no drawing),
`src/models.js` (models from plain solids), `src/view.js` (drawing, camera), `src/ui.js` (components), `src/main.js`
(hands, panels, clock).

- A track's curve through a cell is one function, `View.bend`: the track drawn and the vehicle on it both take it.
- The relief: a height per corner, the mean of the three cells it joins (`relief`, world.js), so the ground is one surface. Levels change
  in play (`Game.dig` what would change, `Game.shape` does it), never by more than STEEP from a cell to the next.
  `View.surface` gives its height anywhere: tracks, vehicles, houses and trees all stand on it. No model for mountains.
- A planet saved before the `late` industries keeps its own places: they are laid after all the others.
- A town's great places (`PLACES`) are dead ends by construction: no street leaves from them.
- `Game.who`: the company at work (null: you). `Game.as(rival, work)` runs the same rules with its purse; `owner` on a stop or
  a line: a rival's number, nothing for yours.
- Towers (`BUILDS`) are drawn apart (`drawTall`, `tallVersion`): they grow without the map being drawn again.
- What is built stands on a slab cut from its own cell (`drawSlabs`): laid on the relief where tracks enter, a level terrace
  elsewhere (`terraced`, `floor`). No square base in a model.
- Textures are made in the shaders (`earthMaterial`, `grained`), from noise in space: no picture, no seam.
- Houses and trees stand at a cell's corners, tracks leave by its edges: they never meet.
- A cell is 0.6 wide on every size: the planet's radius is size / 2.
- Links: `?seed=7` a planet, `&size=` 10 to 48, `&demo` a network at work, `&far=` the camera, `&sun=` where the sun starts (0 over the first town, 3.1 its night), `&tab=Lines`. A linked
  game is never saved; without a link, the game is kept in localStorage (`tiny-lines`).
- Local server: 8370, the agent `com.tinylines.server-8370`. Hidden browser: `node tools/browser.js`, port 9470.
