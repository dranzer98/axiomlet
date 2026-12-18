# Brand assets

Primary mark: outlined letter **A** (flat top, open counter) with a nested bright-blue plus between the legs, plus the **Axiomlet** wordmark for the horizontal lockup.

Assets are raster derivatives of the approved original lockup JPG (not a geometric redraw). Auto-traced SVG was evaluated and rejected because JPEG edge noise made paths jagged.

| File | Use |
| --- | --- |
| [logo.png](./logo.png) | Primary horizontal lockup (icon + wordmark) for README and page showcase |
| [logo-mono.png](./logo-mono.png) | Monochrome horizontal lockup (print / light backgrounds) |
| [logo-icon.png](./logo-icon.png) | Standalone color symbol cropped from the lockup (transparent) |
| [logo-icon-mono.png](./logo-icon-mono.png) | Monochrome standalone symbol (transparent) |
| [icon-512.png](./icon-512.png) | GitHub avatar / app icon (512 px square, opaque white background) |
| [favicon-32.png](./favicon-32.png) | Favicon 32 px (opaque white background) |
| [favicon-16.png](./favicon-16.png) | Favicon 16 px (opaque white background) |

## GitHub Marketplace Action badge

GitHub Actions Marketplace does **not** use these PNG files for the listing badge. `action.yml` `branding.icon` must be a [Feather v4.28.0 icon name](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax#brandingicon) (not an emoji and not an image path). Axiomlet uses `icon: check-square` with `color: blue`. Use `icon-512.png` when setting a repository or profile avatar separately.

Tagline: **Check the patch, not just the code.**

## Palette

| Token | Hex | Use |
| --- | --- | --- |
| Navy | `#061D38` | A outline and wordmark |
| Signal blue | `#0082FD` | Nested plus |
| Mono ink | `#111111` | Light-background mono variants |

## Source

Lockup and symbol crops come from the user-approved original horizontal artwork. Prefer these PNG files over any earlier Concept B tile SVGs or redrawn geometric SVGs in git history.
