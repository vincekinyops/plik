# Plik logo

One paperclip wire bent into a **p**: it holds your receipts together. The wordmark spells "plik" with the same
wire, so the clip is its p.

## Files

| File | Use |
| --- | --- |
| `plik-symbol.svg` | The clip in brand blue. Default. |
| `plik-symbol-white.svg`, `-black.svg` | On dark or photo backgrounds; one-colour print. |
| `plik-logo.svg` (+ `-white`, `-black`) | Clip + "lik" wordmark. |
| `plik-app-icon.svg` | Square app-icon art (the phone rounds the corners). |
| `build.py` | Draws all of the above and the app's icons and splash (`assets/`). Run `python3 design/logo/build.py` after changing the drawing (needs `rsvg-convert`: `brew install librsvg`), then copy CLIP/LIK into `src/components/logo.tsx`. |

## Colours

| | Hex | Where |
| --- | --- | --- |
| Royal | `#334eac` | The logo on light backgrounds; app buttons |
| Navy → royal | `#081f5c` → `#1c3a8f` → `#334eac` | App icon background (same as the app's summary cards) |
| Sky | `#7096d1` | The logo on dark backgrounds (dark-mode splash) |

## Rules

- Keep space around the logo at least the width of the wire's loop (the gap inside the p).
- Smallest size: the clip 16 px tall; the wordmark 20 px tall.
- Use only blue, white or black. Don't stretch, rotate, outline, add shadows, or redraw the wordmark in a font.
- It's an original drawing, but no trademark search was done.
