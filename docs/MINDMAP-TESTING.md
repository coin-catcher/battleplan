# Mindmap testing framework

## Pipeline (drag-drop)

See `src/app/core/mindmap-drag-pipeline.ts` for the call graph and pure helpers.

| Layer | Location | Command |
| --- | --- | --- |
| Pipeline unit tests | `mindmap-drag-pipeline.test.ts`, `mindmap-placement-migration.test.ts`, `mindmap-pin-coords.test.ts`, `mindmap-placement.service.test.ts`, `mindmap-idb-migration.test.ts` | `npm run test:local` |

## Pin persistence (single service)

All UI mindmap pin writes go through `MindmapPlacementService` (`persistTaskPin` / `persistProjectPin`). `LocalEngine.updateTask` / `updateProject` flush `task_graphs.json` and push to the Source Branch when git-backed graphs are enabled.

## Legacy coordinate migration (one-time)

Projects created before the world-canvas mindmap store small legacy `map_x` / `map_y` pins. On project load, Battleplan detects that layout and opens **Convert mindmap coordinates**. After conversion, **Accept new layout** finalizes `mindmap_placement_version` 4 (new format only) or **Revert** restores the captured legacy snapshot. A pending revert snapshot is stored on the project in IndexedDB until accept/revert. Use **Convert mindmap coordinates…** on the mindmap toolbar if you dismissed the offer.
| Mindmap scenarios / coverage | `mindmap-scenarios.test.ts`, `mindmap.test.ts` | `npm run test:coverage` |
| Harness drag (Puppeteer, no Angular) | `e2e/mindmap-drag.test.ts` | `npm run test:mindmap-e2e` |
| **Angular UI (Playwright)** | `playwright/mindmap-drag.spec.ts` | `npm run test:playwright` |

## Playwright (preferred UI)

1. Seeds IndexedDB + `localStorage` via `playwright/helpers/seed-mindmap.ts`.
2. Starts `ng serve` automatically (`playwright.config.ts` `webServer`).
3. Uses real pointer input on `.map-node[data-node-id="…"]`.
4. Asserts DOM ↔ IndexedDB pin after drag and after reload.

Install browsers once: `npx playwright install chromium`.

## Definition of done (mindmap features)

1. Add or update pipeline unit tests for each new step in the call graph.
2. Run `npm run test:local` and `npm run test:coverage` (mindmap modules ≥ 80% lines).
3. Run `npm run test:playwright` for any change that affects pointer interaction or persistence.
4. If a test fails, fix the product code and re-run the full suite before marking the feature done.
5. Optionally keep `npm run test:mindmap-e2e` for fast harness-only regression checks.

## Improvements

- Add Playwright specs for project drag, link-handle drag, marquee selection, and graph-recovery staged reveal.
- Wire `test:playwright` into CI after `build:electron`.
- Export a small `BattleplanStore` test double to assert `commitMindmapPosition` → `placeNode` without a browser.