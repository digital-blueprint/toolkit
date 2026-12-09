---
name: dbp-icon
description: Draw, adapt, and review SVG icons that match the toolkit's bundled UI icons. Use for new dbp-icon assets, icon variants, and matching SVG exports.
---

# Draw icons for `dbp-icon`

Paths below are relative to the toolkit repository root.

## Pick references

1. Check `packages/common/src/icon-names.js` first for icons with a similar
   meaning or design. If one exists, name it and ask whether to reuse it or
   create a new icon. If the user wants a new icon, ask how it should differ.
   Wait for the user's decision and design direction before drawing or adding
   the new icon.
2. Use the list containing the icon name to find its matching subdirectory
   under `packages/common/assets/icons/`. Read and preview two or three related
   SVGs. Pick one for the silhouette and another for any shared detail, such as
   an arrow or status mark. Favor related UI glyphs over brand logos and filled
   variants.

| Drawing                              | Reference SVGs                                                    |
| ------------------------------------ | ----------------------------------------------------------------- |
| Arrows, angled joins, and open ends  | `arrow-right.svg`, `chevron-down.svg`, `plus.svg`                 |
| Folders and document variants        | `folder.svg`, `empty-file.svg`, `add-file.svg`, `remove-file.svg` |
| Status marks inside a silhouette     | `cloud.svg`, `cloud-upload.svg`, `cloud-check.svg`                |
| Enclosures and transparent interiors | `checkmark-circle.svg`, `lock.svg`, `envelope.svg`                |

## Draw the SVG

- Use `xmlns="http://www.w3.org/2000/svg"` and `viewBox="0 0 100 100"`. As a
  starting point, leave about 2–5 units of clearance at the ends of the
  dominant axis, including the outline. Keep naturally narrow or wide glyphs
  proportioned like their references. Center by eye as well as by bounds.
- Start at **5.5 units of visible line weight** on the 100-unit grid (about
  1.3 px at 24 px). Match the weight of the closest reference, including
  interior marks.
- Use simple straight segments and smooth curves. For variants, keep the base
  silhouette and align the added mark as in sibling icons. Drop details that
  disappear or merge at small sizes.
- Draw monochrome geometry on a transparent canvas. Centerline strokes with
  round caps are useful for drafting; prefer closed, filled paths for delivery.
  Use reversed inner contours or `fill-rule="evenodd"`
  for holes. A white cutout still paints opaque pixels: `dbp-icon` uses the
  SVG as a CSS mask and applies the host's `currentColor`.
- Keep the SVG self-contained. Omit fixed pixel dimensions, editor metadata,
  background fills, and external dependencies. If adapting source paths, check
  `packages/common/assets/icons/LICENSE.md` for licensing and attribution.

### Round ends and corners

Use these starting points on the 100-unit grid, then match the closest
reference:

- **Exposed line ends:** Use semicircular caps with a radius of half the
  visible line weight (about **2.75 units** for a 5.5-unit line), as in
  `plus.svg` and `arrow-right.svg`. In a stroked draft, use
  `stroke-linecap="round"`.
- **Box-like outlines:** Start with a **4–6 unit radius on the outer contour**.
  `empty-file.svg`, `envelope.svg`, and `folder.svg` are about 4.3, 4.8, and
  5.8 units respectively at their box corners. Their inner corners are much
  tighter; keep them sharp or nearly sharp where the reference does.
- **Distinctive angles:** Round selectively. `chevron-down.svg` softens the
  outside of its bend and keeps the inside crisp. Keep arrow tips and paper
  folds recognizable; avoid rounding every join uniformly.

## Preview and deliver

Parse the SVG as XML. Render it next to the closest reference at **16, 24, and
32 px** and at the target size if different. Check relative weight and scale,
cap and corner rounding, and whether interior holes and gaps remain open.
Iterate based on the small previews. Use a browser with equally sized images,
or render PNGs with Inkscape from the repository root:

```sh
# Use the candidate and its closest reference.
candidate=path/to/new-icon.svg
reference=packages/common/assets/icons/custom/add-job.svg
preview_dir=$(mktemp -d)

for size in 16 24 32; do
    inkscape "$candidate" --export-width="$size" --export-filename="$preview_dir/new-$size.png"
    inkscape "$reference" --export-width="$size" --export-filename="$preview_dir/reference-$size.png"
done
printf '%s\n' "$preview_dir"
```

For a bundled `dbp-icon`, save the new SVG as
`packages/common/assets/icons/custom/<name>.svg` with a unique lowercase
kebab-case name. Add the same basename without `.svg` to the `custom` list in
`packages/common/src/icon-names.js` so `<dbp-icon name="<name>">` resolves it.
For an SVG-only request, return the markup or save it at the requested path.
