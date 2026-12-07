# Design system: Etwatwa TV Awards site

Direction: **the category standard, done properly** (chosen 7 Dec 2026), then pushed further with an unslop pass the same day.
Quiet chrome, with the colour spent on one moment: the phone in the hero showing a Best DJ vote landing, with the WhatsApp share beside it.
Signature: the gold ballot-number square, used wherever a finalist appears.

## Colors
- Navy `#0b1530`: header, footer, demo bar (`--navy-2`), admin sidebar.
- Royal `#1646c4`: the hero ground (their awards-stage blue) and step numbers.
- Gold `#f2b705`: primary actions, ballot-number squares, the voted state, the "Live" pill, the focus ring and text selection. Nothing else. Never used as body text on white; use `--gold-ink #7a5800` for that.
- Surfaces: page `#f5f6f9`, cards white, borders are navy at 10% (`--line`) or 18% (`--line-2`).
- Text: `#0b1530`, `#3f4760`, `#626a82`. On dark grounds, tints of blue (`#d3dbf3`, `#a9b6dd`), never grey.
- State: ok `#17734a` on `#e5f3eb`, error `#b42318`.

## Typography
- One family, **Archivo** (variable, self-hosted at `/fonts/archivo-latin.woff2`, 90 KB).
- Headings use weight 600 at `font-stretch` 106–115%. Wide, not heavy. Nothing above 600.
- Body uses 400/500/600 at normal width, 16 px minimum and 18 px for lead text.
- Numbers always use `tabular-nums`. The only monospace is `ui-monospace`, for vote hashes in the admin.

## Components
- No labels above headings and no section numbers. The 1-2-3 steps are allowed because they are a real sequence.
- No coloured left-border callouts. Notices are full tinted blocks: gold (open), green (voted), raised grey (locked or closed).
- A finalist without a photo shows their **ballot number** in the category, never initials.
- The categories are a ruled two-column programme list (number, name, finalist names), not a card grid.
- The countdown is one line of text in the hero ("Voting opens in 9 days, 0 hours"), updated every 15 seconds. No ticking seconds.
- Per-finalist Vote buttons are navy; gold is kept for the one button that casts the vote.
- Empty states sit under a navy rule, left-aligned, with no icon in a circle and no card.
- Facebook graphics follow the same rules: weight 600, gold number squares for finalists, only the leader gold in "Leading the vote".
- Radii: 8 for controls, 10 for buttons and inputs, 12 for cards, 16 for panels, 20 for sheets.
- Focus ring: 3 px gold. Tap targets are at least 40 px, 48 px for primary actions.
- Motion: sheets rise with `cubic-bezier(.16,1,.3,1)`, the voted tick pops in, list rows take a white background on hover. Everything respects `prefers-reduced-motion`.
- The Facebook graphics embed Archivo inside the SVG, so the PNG matches the site.
