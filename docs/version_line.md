# `version_line.json` (D11 A′)

Path: `battleplan/projects/{project_id}/version_line.json` on the project **Source** branch (`develop`).

```json
{ "major": 1, "minor": 5, "label": "optional note" }
```

Battleplan reads the **develop** tip only. The shared **`applicable`** / **`rules`** CLI and in-app extractor bind semver windows using **`binding_major_minor`** = `major.minor` with patch forced to **0** (fix-forward policy).

See `src/app/core/version-line.ts` and `src/app/core/applicable-rules.ts`.