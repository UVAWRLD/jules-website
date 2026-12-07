# Halftone morph hero

Scroll and cursor driven halftone landscape for Jules Bockelee Morvan's personal site.
Three places (Cassis, Paris, New York) share one fixed dot lattice. Each dot resizes and
changes opacity to the ink coverage of whichever photograph is currently dominant, so the
image transitions without the dots ever moving.

It started as a prototype extracted from a browser artifact, and is framework agnostic on
purpose: plain HTML, CSS and ES modules, no build step. It is deployed by Vercel from GitHub.

## Repository layout

```
site/          the site, and only the site: this is what Vercel serves (vercel.json
               outputDirectory). Its URLs are the paths inside it: /timeline, /public/img/...
tools/         bake scripts, build scripts and the dev server; never deployed
design/        working material, never deployed: references/ (the halftone reference art the
               sources are built from), wireframes/, photos/ (the original photographs, no
               longer used), logo/ (the logo's source SVG)
archive/       the first one-file prototype and the zip of the first export
README.md      the repo's front page on GitHub
CLAUDE.md      these notes
```

**Paths in the rest of these notes are inside `site/`** (`src/halftone.js` is
`site/src/halftone.js`), except those starting `tools/`, `design/` or `archive/`, which are at
the top. Reorganised 2026-10-08 from a single `halftone-hero/` folder, which held the site, the
tools and these notes together (so the tools sat in the served folder), with the references,
wireframes and old prototype loose at the top. No URL changed.

## Run it

```
python3 tools/devserver.py 8765
```

It serves `site/` with clean URLs as on Vercel, and `tools/` under `/tools/` (for
`tools/crow-preview.html`). `.claude/launch.json` starts the same thing.

## Files

```
index.html            the home page: markup and its CSS, plus the tuning panel
robots.txt, sitemap.xml, llms.txt, llms-full.txt   for crawlers (tools/build_seo.py)
timeline.html         the Timeline page: static, plus the live crow (src/crowstage.js)
projects.html         the Projects page (Figma: Projects portfolio, node 2315:386)
bookshelf.html        the Bookshelf page ("Library" in the navs): my books as 3D books on a
                      shelf (src/bookshelf.js, public/books/books.json, public/img/books/)
src/projects.js       the Projects page: builds the cards from public/projects, and its controls
src/pjdither.js       the Projects prints' halftone reveal
src/plane.js          the paper plane the email links send; src/mailplane.js binds the links
public/projects/      exported by the project database (never edit by hand): projects.json and
                      each card's prints, <slug>/1-10.jpg
src/site.css          shared by every page: fonts, colour tokens in both themes, the page,
                      the logo, the page bar, the footer, the theme cross-fade
src/halftone.js       the whole renderer: WebGL2 setup, shader, scroll and cursor wiring
src/crow.js           the crow: loads the baked cloud, skins it, runs the state machine
src/crowui.js         around the crow, on every page: his card, its leader, the hit area,
                      the red dot pointer
src/crowstage.js      the crow alone on a transparent canvas, for pages without the landscape
                      (and the paper plane there)
src/loader.js         the loading screen: hourglass and the dot build into the page
src/chain.js          the pull chain that switches light and dark
src/tlcards.js        the Timeline's detail cards: their text, the pop-up, Previous / Next
src/tldots.js         the dot screen behind a detail card, built in at random
src/pinup.js          the photo clipped beside the Timeline title: the clip, the swing, the fall
thoughts.html         the Thoughts page: the essays as cards
thoughts/<slug>.html  each essay, its full text in the HTML (src/thoughts.css for both, src/reader.js
                      the reading bar, src/share.js the Share buttons); public/img/thoughts/ covers
public/img/projects/  the Projects page's icons, from Figma (search, sliders-horizontal)
public/models/        crow-cloud.bin, crow-anim.bin, crow.json, hourglass.bin, hourglass.json
                      (baked; see tools/MODELS.md). The source models are not committed.
public/img/*.jpg      descreened reference art (tools/build_sources.py), 2048 wide
public/img/*-depth.jpg  depth maps (tools/build_depth.py), white near, black far
tools/                build_sources.py (descreen refs), build_depth.py (depth maps),
                      build_single.py (one-file HTML), bake_crow.py, bake_hourglass.py (models
                      to point clouds), crow-preview.html (crow poses), devserver.py
public/img/dot-lut.png  256 entry lookup: dot radius as a function of ink coverage
public/img/favicon.svg  the logo mark (Jules's Vector.svg, its source in design/logo/): ink on a
                      light tab, #ECECEC on a dark one, by prefers-color-scheme inside the SVG.
                      favicon-32.png and apple-touch-icon.png (on the paper, 180px) for Safari
                      and the home screen; favicon.ico (16+32) at the root.
public/img/email/     mark-spin.gif, the turning mark in Jules's email signature. **Do not remove
                      it**: every email Jules has sent loads it from this address, and they
                      break without it (it was removed once and had to be restored). Linked
                      from no page; noindex in vercel.json. The signature itself lives outside
                      this repo, in ~/Developer/prj_jules_email_signature.
public/img/timeline/  the Timeline page's assets, from Figma (rule, rings, connectors,
                      certificate dashes, back link icon and underline), and portrait.jpg, the clipped
                      photo: Jules's print straightened (it came tilted 5.6 degrees) and cut
                      from its border, which the page draws, 440px wide
```

## How the renderer works

One fullscreen triangle, one fragment shader, no geometry per dot. Everything happens
per pixel.

1. **Lattice.** `cid = floor(px / cell)` where `cell = bandWidth / dotsAcross`. The grid is
   orthogonal at 0 degrees with round dots, matching the reference halftones. The lattice is
   anchored to the band, not to the image, which is what makes the morph work.

2. **Tone pipeline, per cell, in the shader.** The photographs are sampled as colour and
   converted live, so every tone control is a uniform rather than a baked asset:
   - greyscale weights, lerped between Rec.709 luma and a blue-heavy mix (`blue filter`)
   - local contrast: `d + amount * (d - blurred)`, where the blur is the same texture at
     `lod + 1.32`, roughly 2.5 cells. This is not optional. Without it the Cassis water
     collapses into a dead mass, because the screen eats exactly the frequencies that make
     water read as water.
   - levels and gamma: `pow(clamp((d - black) / (white - black)), gamma)`
   - a 1.2% toe, so skies land at exactly zero coverage and draw nothing

3. **Mipmapped sampling.** `lod = log2(cell * textureWidth / drawnWidth)` gives each dot a
   proper area average of the photograph at any pitch. This is why `dotsAcross` can run
   90 to 560 without aliasing.

4. **Radius from coverage.** For a square lattice of circles, coverage is `pi * rho^2` up to
   `rho = 0.5` (78.5% coverage, circles touching), then bends through an overlap branch and
   saturates at `rho = 0.7071`. That curve has no clean closed form, so it lives in
   `dot-lut.png`. Do not replace it with `sqrt(coverage)`: the shadows then never merge into
   solid black with white pinholes, which is most of what makes it read as printed.

5. **Per dot stagger.** A hash of the cell id delays each dot's transition, so the change
   sweeps through the field instead of cross fading. Stagger 0 is a plain dissolve.

6. **Opacity depth.** `alpha *= mix(1.0, 0.18 + 0.82 * coverage, depth)`. Light dots recede.
   Above about 0.7 this stops being a halftone and starts being a greyscale image with dots
   on it, because a partly transparent dot is arithmetically a lighter ink.

7. **Text keep-out.** Distance from each cell centre to the copy block's live bounding box.
   Dots inside the padding are dropped whole, never clipped mid dot, with a fade band
   outside. Open question below.

8. **Ink opacity.** A global alpha multiplier, 0.70 by default, so the field sits lighter
   than the reference art.

9. **Hue.** Each place has an ink (Cassis marine pine, Paris warm sepia, New York cool
   graphite). Light dots carry the full hue, heavy dots pull to neutral, mimicking ink
   density. Inverts in dark mode.

## Sources: reference art, not photographs

The tone sources are the halftone reference images in `design/references/`, not the photographs.
No tone curve on a photo reproduces them (Cassis pines are bright in the photo, black in
the art). `tools/build_sources.py` notches the art's own screen out of the spectrum
(it sits at ~17.5px pitch, 233 dots across, the same for all three) and keeps sub-dot
detail. The renderer re-screens it on our lattice at 233 dots across.

- **Detail** pulls each pixel's tone from under that pixel instead of the cell centre,
  sampled about a quarter cell wide, so edges cut through dots as in the art.
- **Softness** (per place) blends in continuous tone. The art is 28 to 47% mid-grey
  pixels; Paris is the most photographic.
- Tone is neutral: black 0.075 is the `#ECECEC` paper the art was exported on.

## Depth (prototype, branch `depth-prototype`)

The dots never move, but what each dot samples does. `tools/build_depth.py` runs
Depth Anything V2 Small (~100MB, HF `depth-anything/Depth-Anything-V2-Small-hf`, MPS on
this Mac) over each source and writes a pixel aligned depth map, normalised per image on
its 1st/99th percentiles: white near, black far. The maps are committed, so the site never
touches torch; rerun the script only when a source image changes.

Why this model and not the others considered: diffusion-point-cloud generates 3D shapes
rather than reading depth from a photograph, and Depth Anything 3 is built around
multi-view geometry, which is a heavier setup for one still image per place.

Three uses of depth, all per pixel in the fragment shader:

1. **Parallax.** The viewpoint leans toward the cursor (`uSway`, damped, -1..1 on each
   axis). Each pixel's sample point moves by `sway * parallax * (depth - 0.5)`, converted
   from pixels to uv per source. Two refinement steps against the depth map, so a near
   edge can cover what sits behind it rather than smearing through it. The lattice stays
   fixed in screen space, which is what keeps the halftone reading as print rather than as
   a texture wrapped on geometry.
2. **Aerial fade.** `coverage *= mix(1, 0.45 + 0.55 * depth, fog)`. Distance thins the ink.
3. **Relief.** `radius *= mix(1, 0.72 + 0.56 * depth, relief)`. Near dots grow, far ones
   shrink, so the screen itself has some depth even when the cursor is still.

Depth is read at `lod + 2`, deliberately blurrier than the art, so dot-scale noise in the
map cannot jitter the sampling. Panel: "Show depth map" draws depth in place of the art.

Open questions: parallax past about 40px starts to smear the edges of buildings, because a
single depth map cannot show what is hidden behind them. Relief above ~0.6 changes the
tone balance, since dot size is carrying two signals at once.

**Tilt, on phones and tablets.** With no cursor to lean toward, the device's own tilt
drives the same `sway` (`onTilt` / `tiltLean` in `src/halftone.js`). The lean is measured
from a baseline that follows the hand with a 3.5s time constant (`TILT_SETTLE`), so a turn of
the wrist moves the picture, holding still lets it settle, and the resting angle can be
anything. 22 degrees from rest is a full lean (`TILT_RANGE`; 16 was a touch strong). Axes are remapped for landscape.
The sign follows the cursor's convention, eye position: tipping the right edge away looks
from the left. If it feels backwards on a phone, flip the minus in `tiltLean`.
iOS only sends orientation after the visitor allows it, and only asks from inside a gesture
it trusts. So there are three ways in: a quiet `requestPermission()` on load, which resolves
at once if it was already allowed; the loading screen's **"Enable tilt" button** (`enableTilt()`
in `src/halftone.js`, called from the tap); and any other tap on the page also asks, until
iOS answers yes or no. A refusal for want of a gesture throws,
and is not an answer, so asking continues. The first version asked once, on the first tap
anywhere, and gave up if iOS did not count that tap: tilt silently never started.
Android needs no permission. Reduce Motion turns tilt off along with the parallax, on purpose.
No library: `deviceorientation` plus `DeviceOrientationEvent.requestPermission` is all of it.
Testing: the preview pane denies the permission, so `?tilt` skips the prompt, or replace
`DeviceOrientationEvent.requestPermission` with one resolving `"granted"` after load and tap
the button (it is looked up at call time). Orientation is faked by dispatching
`new DeviceOrientationEvent("deviceorientation", {beta, gamma})`.

**`?debug`** overlays what the device reports, refreshed five times a second: inner, visual
viewport and client heights, svh/lvh/dvh, the canvas and picture size, the copy's position,
the tilt state and raw angles, the sway, and reduce motion / pointer / touch points. It exists
for phones, where the only way to see these is a screenshot from the visitor.

## Search and AI (tools/build_seo.py)

Added 2026-10-08, with the rule that nothing visible changes (checked by comparing every
element's box, font and colour before and after, on desktop and phone: identical; only the tab
titles changed, from "Jules B. M." to the full name). `tools/build_seo.py` writes:

- **each page's head**, between `<!-- seo:head -->` markers: title, description, canonical, Open
  Graph and X tags (image `public/img/share.jpg`, a 1200 x 630 frame of the home page), and one
  JSON-LD graph: the Person (`#jules`: name, job, Paris and New York, LinkedIn, X, Parsons, ISP,
  the degree and certificates, languages), the WebSite, and the page (ProfilePage for home and
  Timeline; CollectionPage with an ItemList of the projects or the books). The words are in
  `PAGES` and `PERSON` at the top of the script; edit them there, not in the HTML.
- **the text of what scripts draw**, between `<!-- seo:body -->` markers, in a `.seo-text` block
  (clipped to nothing in `src/site.css`; screen readers still read it): every project, every
  book, every Timeline card. Most AI crawlers do not run JavaScript, and to them Projects was an
  empty list. `src/projects.js` and `src/bookshelf.js` remove theirs once they have drawn the real
  thing; the Timeline keeps its, since the cards' text exists only while one is open.
- `sitemap.xml` (lastmod from git), `llms.txt` (a summary and links for AI tools) and
  `llms-full.txt` (everything as plain text), both `noindex` in vercel.json so they do not show
  in Google. `robots.txt` is by hand: everything open to every crawler.

Run it after the projects export (which now calls it), a change to `books.json`, or to `CARDS`
in `src/tlcards.js` (read by running node on the array). The home page's name is now its `h1`
(it was a `b`), styled the same. Never put Cape's client in `PERSON` or `PAGES`.

## The Timeline page

`timeline.html`, served at `/timeline` (Vercel `cleanUrls`; `tools/devserver.py` does the
same locally). Built from Figma: V4.0 / **Timeline WIP** (node 1700:2). The home page's
"Timeline" nav link points to it; the logo and the page bar's "← Back ⌂" link home. It scrolls.

- **One scale factor.** The frame was scaled up 1.2665x in Figma, uniformly (the column went
  from 537 to 680px, the title from 24 to 30.4px). Every size on the page is the first cut's
  value times `--k`: 1.1332 on a computer, halfway between the first cut and the Figma update
  (1.26648 read as too big), and 1 on phones, where larger type did not fit the rail and
  date column. The column sits 164px down, as in the frame.
- **Layout in flow, not at the frame's coordinates.** The header (Libre Caslon Condensed
  Medium title and the rule; the back link that sat on the title's baseline moved to the page
  bar), the intro, then the sections in a column 118 x k
  in and 355 x k wide. At 1440 the header and intro land on the frame's numbers; the sections
  sit ~17px higher, because the browser wraps the intro in 4 lines where Figma wraps it in 5.
- **The markers are per entry.** Each `.tl-item` draws its own hollow ring and a connector
  fading toward the text, both centred on `--cy`, the middle of the year's digits (its baseline
  less half Satoshi's cap height, 6.4 x k down; the design's 9 x k sat 3px low); in the Experience list (`.tl-rail`) each also draws the rail from
  under its ring, through the gap, to the next ring. The li reaches 62 x k left of the column
  (negative margin, equal padding) so the rail can be a background inside it: it stays joined
  however the text wraps, where the design's rail is one fixed dashed line.
- **The Figma vectors are masks** filled with colour tokens (`--strong`, `--body`, `--faint`,
  `--muted`, `--ink`), like the logo, so they turn with the dark theme instead of staying black.
- **The markers' spotlight** (a mouse only). An invisible soft circle, 70px (`--R`), follows the
  cursor and touches only the markers: the rail and connectors darken toward `--strong` per
  pixel, so only the stretch near the cursor changes, and each ring darkens and fills to a
  solid circle as the cursor nears it (`--hot`, 0..1, by distance to the ring's centre). A
  small script tells every entry where the cursor is relative to it (`--mx`, `--my`) on
  pointer move and on scroll; each marker's background is a radial gradient centred there,
  inside the Figma shape's mask, and the ring's mask gains a disc whose alpha is `--hot`.
- **The crow is the live bird** (`src/crowstage.js`, `dir: -1`): he flies in from the right,
  lands on the rule under the title (centred on it, feet on the line), and on a click leaves
  off the left edge, back ten seconds later. Hovering him opens his card, a tap does on a
  phone, exactly as on the home page (`src/crowui.js`). The stage's canvas is fixed and the
  perch is read every frame, so he rides the rule as the page scrolls. It replaced the
  design's static render of him, a 2.1MB mask for a 129px bird.
- **The detail cards** (`src/tlcards.js`; Figma: V4.0 / detail-card-1 to 8, and card 1 open
  over the page in the second Timeline frame). Every entry, ring or text, is a button that
  opens its card: the six jobs, Parsons, the International School of Paris (added 2026-10-08: the
  bilingual IB, 2016-2020, its subjects, personal project and activities, from Jules), the
  certificates, and volunteering, in that order. The card's text
  lives in `CARDS` in the script, copied from Figma (straight apostrophes made curly, and the
  design's "associate Data Analyst" capitalised). One dialog is reused for all eight.
  Opening: the page goes under a fine hex dot screen (the design's pattern fill: 1.8px dots,
  3.6px across, 3.12px between rows) over a grey wash and a light blur of the page. The dots are
  built in the way the loader builds the home page (`src/tldots.js`, a small WebGL2 shader on a
  canvas in the veil): each comes on at its own moment within 0.7s, 75% random and 25% low
  frequency noise, popping a little large and dark before it settles. Meanwhile the whole veil
  eases from nothing to full strength over 1.1s, so it arrives gradually rather than at full
  strength from the first dot. (The first version grew out of the clicked ring as a circle at
  full strength; Jules preferred the random build.) Without WebGL2 the dots are CSS gradients,
  all at once. The card unrolls from its top edge, tipped back a little in perspective, and
  its lines wave in one after another. Previous / Next (and the arrow keys) wave the old text
  out sideways, the new in, while the card eases to its new height; they loop, so Previous on
  the first gives the certificates. Close ×, Escape or a click on the dots rolls it back up, the
  dots go out at random (the build backwards, 1.7x faster) and the veil fades; focus returns
  to the entry. The page does not
  scroll while one is open (the scrollbar's width is kept so nothing shifts), Tab stays inside
  the card, and Reduce Motion makes every step instant. Sizes are the open card's in Figma,
  divided by the frame's 1.26648 and times `--k`, like the rest of the page; the card centres
  in the window and scrolls inside itself if taller. Satoshi stands in for the design's Inter;
  Inconsolata for the meta line and Previous / Next as designed. The certificate's name, issuer
  and year use the page list's sizes, since the card's came out at 7 to 8px. The stray house
  icons beside Close / Previous / Next on cards 4, 7 and 8 were left out as copy leftovers.
  **Corners and logos** (2026-10-27): the card has 12px corners (between the Projects cards' 8 and
  the Thoughts cards' 14) and more room inside (22 / 30 / 20 x k). Each name in a card carries a
  small grey logo (`LOGOS` in the script, files in `public/img/timeline/logos/`), in the
  certificates and volunteering beside the issuer (`ISSUER_LOGO`). They are masks filled with a
  grey near the body grey, centred on the capitals, and sized to cover about the same area
  (`sqrt(1.2 / aspect)`, held 0.6-1.15), so a tall mark stands taller and a wordmark lower. The
  name's last word and its logo never part. Sources: the firms' own sites, Simple Icons (Renault,
  Google, DataCamp), Wikimedia (MIT, UNICEF, Parsons); Vybe's from its project print; ISP is its
  "isp" mark alone. Refletée has none: none was found. In the list too, as in the card: after
  the name, or after the issuer for a certificate or volunteer post. (Set at the right edge of the
  description text below was tried first; Jules preferred them beside the name.)
- **The clipped photo** (`src/pinup.js`; Figma: Timeline WIP, the print left of the title). A
  wallet-size photo print of Jules (64 x 89mm) held by one paperclip over its top edge. The print
  is the photo on a paper-coloured card (the border in CSS, in the source's proportions) with
  layered shadows; the photo itself is shown exactly as it is, in both themes (a sliding sheen
  and a shaded corner were tried and dropped: Jules wanted the picture to look the same
  throughout).
  **The paperclip** (`drawClip`) is a 28mm Gem clip in 0.82mm steel wire, to the photo's scale
  (the print is 64mm wide, so 1mm is about 1.36px on a computer): three bends, one loop inside
  the other, leaning 2 degrees off square to the edge, 68% across, 8mm of it above the edge. The
  photo sits between the loops, so the clip is drawn on two canvases in two boxes, one under the
  print (the outer loop, which the photo hides below its edge) and one over it (the bend over the
  edge and the inner loop). Each is stroked in layers, lit from the upper left like the rest of
  the site: a dark edge, a lighter body, bounced light on the shadow side, a thin white highlight
  on the lit side, and a small shadow cast down and right (further off for the front half, which
  stands off the photo). Earlier: a red pushpin, first as an SVG, then screened in dots like the
  crow; both read as too big and not natural enough.
  Everything turns about the clip (68% across, on the top edge): with a mouse, the print lifts
  toward you and tips toward the cursor, and brushing past it swings it on the clip (a damped
  spring). Scrolling nudges it too, on every device: the page moves and the print's bottom lags,
  tipping it back or forward a couple of degrees and settling, which is what gives it life on a
  phone before it is tapped. **The clip has its own spring** (`--cw`, `--cx` on the button): it
  follows the print's swing and tip at 40% and 30%, a beat behind, so the wire seems to flex as
  the photo moves in it and settles after it. (A clip fixed rigidly read as too still.)
  **A click, tap or Enter knocks it down**: the clip gets a push as the photo slides out and
  rings to rest through the same spring, and the print moves to a layer fixed to the window where it was and falls like a leaf. The swing starts as it leaves the clip, building over
  0.45s from its first frame (a version that dropped straight for a moment first read, on a
  computer, as two animations joined together), then it rocks side to side on an arc, level and
  fastest through the middle of each swing, its outer edge tipping up as it slows at each end,
  turning into each swing and lying back as it drops. **No two falls are alike**: smooth noise
  (a few slow sines with random rates and phases, so nothing repeats or jumps) varies the swing's
  rate (about 18%) and width (about 35%, around 30-46px), lets its middle drift off to one side,
  varies the tip and turn, and adds a quick flutter of a few degrees. At the end of a swing there
  is a 30% chance, once the first half second is over, of it tipping over further (32-50 degrees
  toward edge on) for half a second or so, falling faster while it does, then righting itself.
  It goes on until it has left the bottom of the window. Its pivot moves from
  the clip to its middle as it leaves, with the layer taking up the difference, so there is no
  jump. The clip stays, now showing its whole back loop. (The first fall hopped up, slid off on a straight diagonal
  and tumbled on a fixed spin, which did not read as paper.)
  It comes back only with a new visit: a reload, or returning to the page, including from the
  back/forward cache (`pageshow` with `persisted` restores it). Reduce Motion: no swing, and the
  print fades instead of falling. Testing: the preview pane pauses animation frames while it is
  hidden; replace `requestAnimationFrame` with a queue and step it by hand to see the fall.
  **Placement at every size**: on a wide screen it hangs in the margin left of the header, as
  in the frame, 77 x k wide (87px on a computer), its right edge 25 x k short of the column and
  its top 16 x k above the header's. Under 900px that margin is too narrow, so it is floated
  into the top right of the intro instead (70 x k wide, 70px on a phone) and the text wraps
  round it; after it falls the space stays, with the clip in it. The intro is a `flow-root` at
  those sizes so it contains the photo: left hanging below the paragraph, the float narrowed the
  whole timeline beneath it, because the sections are a flex box and a flex box keeps clear of
  floats.
- **Where the design was inconsistent, one choice was made:** Satoshi throughout (the design
  sets the dates and the Education and Certificates titles in Inter, the rest in Satoshi;
  all three section titles are Satoshi Black here). Company names keep the design's casing
  (two are not in capitals) and the smaller role size on the later entries.
- **Skills & Tools, and Languages** (added 2026-10-08, after the certificates; from Jules's CV,
  with C++ added under Code). Side by side (`.tl-pair`): skills in the wider column, languages
  in a 118 x k column beside them, 44 x k apart (22 read as cramped); stacked on phones. The pair starts on the rings' line
  (`margin-left: -62 x k`, the reach of a timeline entry): it has no rings, so it takes their margin
  (Jules: left-align it with the line). Plain rows, no rings and no cards. Skills
  are a definition list (`.tl-kv`), the label 46 x k wide beside the languages, in the years'
  column (58.775 x k) on a phone. Each language has five dots (`.tl-dots`), filled for each step
  and hollow rings for the rest, its level under its name: English 5 Bilingual, French 5 Mother
  tongue, Spanish 4 Professional proficiency, Hebrew 1 Beginner, learning. (A first version had
  the languages under the skills with a dashed leader to the level.)
- **Volunteering** (2026-10-08), the last section, built like the certificates: one entry with a
  ring, the two side by side (`.tl-vols`), each as wide as its text with the long fading dash in
  the flow between them (at the certificates' fixed widths the short first entry left a gap): Youth Advocate, UNICEF, 2016-2020, and Sustainable Development
  Project, Namibia, International School of Paris, 2017. It opens a card like the certificates'
  (`VOLUNTEERING` in `CARDS`, after them), whose entry names link out to UNICEF's Youth Advocates
  page and ISP's page on the trip (Otjimanangombe, a primary boarding school, per that page). The
  li carries `data-name` so its button is labelled "Volunteering". It first sat under the
  languages in the side column; Jules wanted it like the certificate block. Jules called it
  "associative work"; the heading is the English word.
- **Phones**: `--k` 1, the column fills the width less 24px a side, the sections move to 62px
  in. Certificates go two a row: the dash between the first two stays (12px, in the 18px gap),
  the second goes, and the third, alone on the next row, gets a ring and connector of its own
  (pseudo elements on it, the ring's and connector's masks; no spotlight, which needs a mouse).
  Volunteering: each entry as wide as its text at every size, the dash between with equal gaps
  (fixed certificate columns left an odd gap). Languages: the block is as wide as its heading
  (`width: fit-content`; the level under each name is zero-width so it never widens a row), so
  the dots end where "LANGUAGES" ends (on a computer; on a phone the rows run to 260px, the dots
  out to the right, where Jules marked them), with a hairline leader of fine dashes (2px on, 2 off, half a
  pixel tall) from each name to its dots. From Jules's marked-up phone screenshots.
- **The loader plays once a visit** (`sessionStorage` "loaderSeen", set at the reveal), so
  coming back from the Timeline does not mean four more seconds of hourglass.

**The crow on other pages.** `src/crowstage.js` is the home page's two crow passes lifted
out: splat the posed cloud into an offscreen buffer with a depth test, then screen it on his
lattice (3x3 tap, dark edge, far side thinned, the shared dot curve), with the home page's
size and pitch from the same band, so it is the same bird. `createCrowStage({perchOn, perchAt,
dir})` perches him on the bottom edge of any element. `src/crow.js` takes `{dir}`: -1 mirrors
the flight paths across the window and the model in screen space after the pose, with the
light kept at the upper left, so he is lit the same way facing either way.
**Scrolling in flight.** The flight paths are laid out in window coordinates when he sets off, so
each frame they are shifted by how far the perch has moved since (`from` in `src/crow.js`): the
end of the arrival goes with the perch, so he still lands on the line, and so does the start of
the departure. `?grab` exposes him as `window.__crow` here too (`bbox`, `phase`); headless Chrome
needs `--use-angle=swiftshader --enable-unsafe-swiftshader`, or there is no WebGL and no bird.
`src/crowui.js` is the card, the leader, the hit area and the red dot pointer, moved out of
`src/halftone.js` so every page with the bird shares them; it adds its own markup if a page
lacks it, and the page's renderer calls `update(canvasRect)` once a frame. Their CSS is in
`src/site.css`.

## The page bar, on every page but the home page

Opposite the logo, on its line and at its inset (4.86% on a computer, 24px on a phone): the
site's pages, **Timeline**, **Projects**, **Thoughts**, **Library** (the Bookshelf page, still at
`/bookshelf`), then **← Back ⌂** home (Figma: the page header). The page you are on is ink, bold,
and underlined with a 1.5px rule (`aria-current="page"`; an essay marks Thoughts the same way with
`aria-current="true"`, and it stays a link); the others are muted with a small ↗ and darken on
hover. The order is fixed, so nothing moves between pages. Under 520px the five do not fit beside
the logo: the ↗ go and Back is the house alone (its label stays "Back home"), 14px apart; at 360
and under 9px apart in 12px type, which leaves 19px clear of the logo at 320. It is absolute at the top like the logo and scrolls away with it. The CSS (`.pagenav`) is
in `src/site.css`; the markup is written into each page. **Every new page other than the home
page gets it**, with its own entry added to every page's bar. It replaced the "← Back ⌂" that
sat on the title row of the Timeline and Projects pages.

## Message me

"Message me." on the home page is a `mailto:hello@julesbockelee.com` (forwarded to Jules's Gmail by
ImprovMX; the MX and SPF records are on Vercel DNS, and Gmail sends as hello@ through
smtp.gmail.com with an app password). A click sends a **paper plane, drawn in the crow's dots**
(`src/plane.js`), from the end of the link to the right edge of the window; the mail opens as its
nose reaches the edge, and it flies on out of sight. Like the pull chain it hands the renderer
shaded points each frame (`window.flyPlane(x, y, onEdge)`, set by `src/halftone.js`), splatted
into the crow's buffer and screened on the crow's lattice.

- **The model** is a paper plane GLB sent by a friend of Jules. Only its shape is used: its six
  triangles were read out of the GLB into `PANELS` (two broad wings drooping a little from the
  spine, two keel leaves; the inner wing layers left out). Its own animation, a loop the loop, is
  not. The triangles are sampled under a pixel apart and shaded with the crow's light and rim,
  folds and edges darker, the keel darker again. Seen a little above and in front (yaw -0.3,
  tilt 0.45), rolled 0.2 rad about its long axis toward you (Jules: slightly turned on x). 4.2% of
  the window wide (44-64px; 6.2% read as too big); on a phone (820px and under) 8.5% of the width,
  30-38px (the 44px floor was big on a 375px screen), and it climbs more there, 30-42% of its
  height above 60px (90-220px), so it rises up and away to the side where it can be seen: about
  35px wide, climbing 113-159px over 1.6-2.2s in a 375px simulation.
- **The flight is simulated and different every time**: thrown, it starts fast and settles to a
  cruise set so it takes about 2-2.7s to the edge on any screen; gusts (three slow sines each,
  random rates and phases) vary its speed and height and bank and rock it; the nose follows its
  path with a little lag. **It never sinks**: its height is sprung toward a line climbing 40-90px
  from the throw, with a hard floor 6px below it. Jules did not want it to read as falling,
  least of all over the New York skyline (the halftone city under the copy); simulated over 20
  flights it never went below its throw and climbed 46-101px.
- **On every page**: any link with `data-plane` sends the plane (`src/mailplane.js`,
  `bindPlaneLinks()`): "Message me." on the home page and the footer address on the Timeline,
  Projects and Bookshelf. On the home page the renderer draws it; on the others `src/crowstage.js`
  does, on the crow's stage, so it is the same dots. Its pace is set from the distance to the edge
  (about 2.1-2.7s on any screen, up to 600px/s from a footer on the far left); the mail also opens
  after 6s if frames stall.
- Earlier: a flat SVG plane seen from above darting off to the top right with a dotted trail;
  then a dart modelled by hand on a fixed gliding path. Without the renderer, with Reduce Motion,
  or on a cmd/ctrl click, the mail opens at once. `?grab` exposes it as `window.__plane`; to look
  at a frame, step `update()` by hand to the time wanted and then freeze `performance.now`.

## The home page nav, and the Projects page

The nav is the name, then **Timeline**, **Projects**, **Thoughts** and **Library** (2026-11-06,
from Jules's mark-up; the last two sat in an "Other…" drop-down menu until then). The links
are 12px apart (the name stays 19px from them; `a+a` pulled in 7px, above 520px), so Library ends
2px inside the longest line of text below, about 397px into the 420px column. A longer label
would break that. The name's box did not change, so
the crow lands where he did. On a screen under 520px the five do not fit one line (the name alone
is 143px), so the links go under the name, spaced by baseline so that name to links and links to
the first line of the copy are about the same (35px and 33px on a 375px phone). The
break is an empty element (`.nav-br`) taking a line of its own: the first version stretched the
name to the full width instead, and since the crow stands 62% of the way along the name's box,
he landed out in the empty space to its right.

## The Projects page

`projects.html`, served at `/projects`. Built from Figma: **Projects portfolio** (node 2315:386),
a 1440 frame, at the frame's own sizes (no `--k`): the header column and the list are 920 wide
and centred; the logo and the page bar are the site's (the frame's logo is the same mark; its
bar has Projects first, but the site keeps Timeline first, as Jules asked).

- **Header.** "Projects" in Libre Caslon Condensed Medium at 38px (30 on a phone), the note on
  the right (SELECTED WORK, 2022—2026 · New York / Paris), the rule under both, which the crow
  lands on, then the intro and the count ("02 projects", which follows the filters). The intro is
  450 wide where the frame says 535: the frame sets it in Inter and Satoshi is narrower, so 450
  keeps its three lines and everything below it where the frame has it. Under 520px the note
  goes under the title.
- **The cards come from the project database** (`~/Developer/prj_jules_projects`, kept apart
  from this repo). Its `tools/export_site.py` writes `public/projects/projects.json` and web
  sized prints into this folder: the **Featured and Selected** tiers (32 projects; the Archive is
  left out) in the database's `rank` order. `src/projects.js` fetches that file and builds the
  cards. To change the page, change the database, run the export, and commit here. Up to seven
  prints a card (ten when the database gives the project `max_prints`; Cape has ten, and three
  extra slots in `arrange()` take them: behind past the inner edge, below the outer bottom corner,
  in front high on the inner edge). Cape's client is not to be named on the site: every mention
  of it, "Confidential" and the club's brand name is blurred in the database's images, found from
  the PDF's text and by OCR (macOS Vision) and checked by OCR again. A deck (one board of slides) is cut into whole slides: where each slide sits is
  saved in the database. Most boards are an even grid of 16:9 slides (the columns read off by
  eye, the rows spaced evenly down the board), so the cuts follow that grid; the few that are not
  (NYC Students, the LVMH value chain, Titanic, IKEA) have hand set quadrants. Edge detection
  between slides was tried first and cut into Talaria, RL Prestige, Garrett and Ben Sharf. The
  prints are the first slide plus five or six spread through the first 85% of the deck, each
  trimmed by 1.5%. App screens are never cut through: a long scroll is split where one section
  ends and the next begins (saved as `screens` on its media, e.g. Vybe's discover feed after
  Suggested Friends), each part shown once. `sips` silently returns the whole image for a crop
  that reaches its right or bottom edge, so the export keeps every crop a pixel short and checks
  the result. The selection leans on strategy and UX work, alternating near the top, with product design after and graphic design last; single event
  flyers are in the Archive (Jules, 2026-09-30).
- **Each card is shaped by its content** (the frame's two cards were an example, not a
  template). `arrange()` in `src/projects.js` lays the prints out from their own proportions: the
  main print gets about 98,000px² (at most 470 x 310), so a poster stays tall and a board stays
  wide; the others, a fifth to a third of its area, overlap its corners (behind at the outer top,
  in front at the outer bottom, in front at the inner bottom; with more, further out: peeking
  over the inner top, well out past the outer edge, above and below the middle), each turned 2.5
  to 6 degrees. The
  sizes, overlaps and turns come from a small random seeded by the project's slug, so the page
  varies from card to card but reloads the same. `place()` fits the group: on a wide screen the
  card's width is its pictures plus its words (260px, 300 for a long description), so a set of
  posters makes a narrower card than a wide board; below 980 the words go under the pictures,
  which scale to the card's width. A set that is mostly phone screens (Vybe) is stacked like a hand of
  cards instead: every screen at the same height, each overlapping the next by about a third,
  turned more the further it is from the middle, the middle one on top, a logo among them at half
  height. **The screens' exports carry a white band** (3-6px down the sides and foot, and white
  outside the phone's rounded corners), which drew a white outline round every dark Vybe screen:
  a screen in that hand (`scr`) is cropped 2% each side and 3% off the foot, in the page
  (`.pj-layer.scr img`) and in its halftone (`SCR_CROP` in `src/pjdither.js`), and its corners are
  rounded like the phone's, 5% of its width (2026-10-27). Other prints have 2.5px corners and a
  light shadow (`--layer-shadow`), squarer and lighter than the first 4px and heavier shadow.
  The prints hang up to 14px over the card's outer edge (8 on a
  phone). Pictures alternate sides down the cards that are showing, and layout reruns on a change
  of width, a sort or a filter. On hover the card lifts 3px and each print moves 9px away from the
  middle of the group (16 for the outer ones) and turns a touch further; **a click (or tap) on the
  pictures fans them right out**, over the card's edges, and a second click, or a click anywhere
  else, brings them back.
- **A card can carry a 3D phone** (2026-12-06, the Bandol card, TC Bandol Padel Horizon): when
  the database gives a project `phone` (a looping screen recording and its first frame), the export
  copies them as `phone.mp4` and `phone.jpg` and the card gets a `.pj-phone` in front of the inner
  bottom corner of its prints (`arrange()` keeps that spot free for it). `src/phone3d.js` builds the
  phone from simple shapes (titanium frame, screen, island, the camera plateau on the back; no model
  file) and plays the recording on its screen. It sways a little; dragging it turns it (a flick
  keeps it turning), and it settles back 1.8s after. It turns 63 degrees either way and no further, so
  its back never shows (Jules); a drag past that gives a little and springs back. A drag is not a click, so it does not fan
  the prints. three.js (0.171, the same as /bandol, through the importmap in `projects.html`) and
  the module load only when the card is within 600px of the screen; it draws only while on screen.
  Until it is drawn, the first frame stands in as a flat phone. The Bandol prints are desktop
  screenshots of /bandol with no browser frame (a Safari bar was tried; Jules wanted it gone), the
  main one the opening view seen from over the sea, as Jules picked it, and the loop is the site on a phone in Projet
  view (Réel, Maquette, Réel), both captured frame by frame in WebKit.
  **Script versions**: `projects.html` loads `src/projects.js?v=…` and that loads `phone3d.js?v=…`
  (8 hex of each file's MD5). An iPhone kept running a stale `projects.js` after the phone went live
  (the new cards, laid out by the old code, with no phone), so **change the `v` whenever either file
  changes**: phone3d.js's in projects.js first, then projects.js's in projects.html. The phone also
  shows in 3D with its first frame on the screen where video will not autoplay (Low Power Mode).
- **The filter menu stays on top**: a card is `isolation: isolate`, so its prints' z-index (up to
  20) stays inside it, and the controls bar is `z-index: 20`. Before, the prints of the first card
  covered the Add Filter menu (a family member could not read the options).
- **The prints open in halftone and turn to colour by themselves** (`src/pjdither.js`). Each
  print on screen when the page opens gets a canvas over its picture with a one-bit ordered dither
  of it (Bayer 8 x 8, one dot per screen pixel, up to two a CSS pixel, after a light unsharp mask so
  small type survives; the tones stretched between the 1st and 99th percentiles, in the darker and
  lighter of `--ink` and `--surface`). When they are ready (2.5s at most), after a 0.25s beat, the
  dither is wiped away in 2px cells in a seeded random order (a 64px tile; each step one
  `destination-out` pattern fill): 1.5s from first to last, each print over 1.1s, starting up to
  0.4s apart. Prints below the first screen are in colour from the start and never dithered; a
  page restored by the back button plays it again. **History**: it first revealed a card on hover
  (with a mouse) or as it reached the middle of the screen (touch), staying in colour once seen;
  Jules found the hover and scroll triggers intrusive (2026-10-05) and wanted it on load instead.
  The picture is hidden (`.pj-dither`) until its dither is ready, so it never flashes in colour
  first. A soft shadow (`.pj-more`, `--more-shade`) sits along the bottom of the screen while more
  projects are below and fades out at the end of the list.
- **Text**: tags are the database's `discipline` and `context`; the year is `year` or `years`
  (undated projects show none). The heading is `headline` when the database has one (with the
  project's name above it in small capitals), else the title; then `description`, and
  CONTRIBUTION when `contribution` (or `role`) is set. On a phone the type is a size smaller
  (heading 18px, text 11.5) and the spacing tighter. No "View case study" yet: there are no case
  studies.
- **Controls** (`src/projects.js`): **Search** opens into a field inside the pill and narrows the
  cards to those whose words contain it; **Sort** steps through the database's order ("Sort"),
  newest first and oldest first (undated last); **+ Add Filter** drops a menu of the cards' tags,
  each chosen tag becomes a chip (× to remove), and a card shows only with every chosen tag. The
  count follows. "Nothing matches" when nothing does. Escape closes the menu and clears the search.
- **Footer** (the same on the Timeline, Projects, Bookshelf and Thoughts pages; its CSS is
  `.pj-foot` in `src/site.css`, the markup is written into each page): a faint rule, the mark,
  "From idea to something real." (it was "Have a complicated thing to make clear?" until
  2026-10-27, Jules's pick from a list of lines), hello@julesbockelee.com (a `mailto:` that sends the
  paper plane first), the LinkedIn, X and Substack pills (`.soc`, below) and © 2026. Made smaller
  the same day: the line 19px (16 on a phone, where it now fits on one line), the mark 18px, less
  room above and inside. X replaced
  Instagram 2026-10-05; Substack was added 2026-10-27, when the plain text links became pills.
  Under 820px the pills take a line of their own under the address, lined up with its text (37px
  in), the year at the right; three pills did not fit beside the address the way two text links
  had. The footer sits closer to the page there (48px above, 36 inside).
- **The social pills** (`.soc` in `src/site.css`; Jules's reference: soft tinted labels with an
  icon): small (22px tall), light grey, the service's mark and name in the body grey, on a very
  soft, diffused shadow, darkening on hover. A first version tinted each in its brand colour
  (LinkedIn blue, Substack orange); Jules wanted them without colour. The marks are masks in
  `public/img/social/` (linkedin, x, substack, share), so they take the text colour.
- **Colours are tokens** in `src/site.css` (`--surface`, `--pill`, `--hairline`, `--lift-shadow`,
  `--layer-shadow`, in both themes; the frame's #11110F, #50504C, #85847E are the ink, body and
  muted), so the page takes the dark theme.
- **Under 980px** a card's pictures go on top (no wider than 574) and its words under them; under
  820 the page takes the phone sizes.
- Verified against the frame with a headless Chromium screenshot at 1440 (the preview pane scales
  wide viewports badly): title, rule, intro, heading and cards land on the frame's positions.

## The pull chain

`src/chain.js`. A small chain hangs just right of the place caption; pulling it down switches
light and dark, like a lamp cord. It has no canvas of its own: every frame it hands the renderer
shaded points, which are splatted into the crow's buffer and screened by the crow's pass, so the
chain is made of the bird's dots, on the bird's lattice, and takes the ink of the theme the same
way. An invisible button (`#chainPull`) covers the whole chain, from just above the mount to just
below the pull (44px wide by touch, 32 with a mouse), and takes the grab: it first covered the
pull alone, which was hard to catch with a finger. Taken anywhere along the chain, the drag counts
from the end (the chain still out below the finger is added to its distance from the mount), so
pulling down 20px from the middle pulls the chain down 20px. The grab area never covers the caption: tapping the
place names steps the places, and the widened area reached over the end of the caption on a
phone and took those taps as pulls. A notch is cut from its top left corner where the caption
is (`clip-path`, which clips the hit area too), so below the caption it keeps its full width. And for half a second after a pull ends, the chain catches
the click the browser sends when the finger lifts (a capture listener on the window): that click
goes to whatever is under the finger by then, often the caption, and every pull on a phone also
stepped to the next city (Jules's screen recording, 2026-09-30).

**Physics.** A verlet rope: 22 points, gravity, and distance constraints that only resist
stretching, so the chain can go slack and bunch the way a chain does. It hangs 64px (72 on
touch; 56 read as short on a phone, 84 as a touch long), shortened only when a line of text actually reaches under
it, so that even pulled halfway it stops 30px above that line. It measures the lines themselves
(a Range over the copy), not the copy's box: on a phone the box runs the full width while its
top lines, the name and the links, end well short of the chain, and judging by the box cut the
chain to its 30px minimum whenever the copy sat high. It re-measures on resize, on the visual
viewport's resize, when the fonts arrive and a few times in the first seconds, since the phone
layout places the copy after load. The mount sits
14px right of the caption, whose right edge is where it is pinned, so it does not move when
the place names change width (it first hung on the left, and slid with every change); if the
layout moves it, it glides there and the chain swings from the move rather than jumping.
The cursor brushing past it sets it swinging; on a phone the device tilt (`sway`) leans its
gravity. Reduce Motion damps it heavily.

**The pull.** Dragging the bead down feeds more chain out of the mount, up to `MAX_PULL`
(30px); past `PULL_AT` (19px) it clicks, vibrates on Android, and the theme flips, once per
pull. On release the extra chain springs back in with a little bounce. A plain tap on the
bead, or Enter / Space when it has focus, does a whole pull by itself. The button's label
says which way the next pull goes.

**Drawing, in dots: a ball chain.** Modelled on a lamp pull chain: beads 3.2px across on a
4.4px pitch, joined by a hairline wire, ending in a turned pull (neck, cone, flange ring, groove,
rounded body, nub; `profile()` gives its radius by height). The beads slide out of a small cup
at the mount as it is pulled. Every surface is sampled at a third of a pixel and each point
carries the crow's format (x, y, depth, ink), shaded with the crow's formula from its normal:
spheres for the beads, a surface of revolution for the pull (tipped up where it widens), and
the groove under the flange darkened.
**Its own lattice.** At the bird's ~2px pitch a 3px bead is one dot and cannot show depth, so
the chain is screened on a lattice of its own, `uCellChain` = max(1.05px, 2 device px). The
splat pass tags chain points in the buffer's blue channel (`uFlag`); the crow's screen ignores
tagged pixels and a second screen in the main shader draws them at the fine pitch, with a
light 5 tap average rather than the crow's 3x3 blur, so a bead is a few dots across: small
dots on its lit upper left, large on its shadow side. That is what shows it as round.
Earlier versions: solid lines on a 2D canvas, then interlocking links in the crow's dots,
which at the bird's pitch read as a thick dotted cord.

**The theme.** `setTheme()` in `src/halftone.js` sets or clears `data-theme="dark"` and
remembers the choice in `localStorage` ("theme"); a small script in `<head>` applies a saved
dark before the first paint, so there is no flash of light. The default is still light.
During the switch `html.theming` cross-fades colours for half a second; the halftone and the
crow follow by themselves, since the renderer reads the page's ink every frame.

## The loading screen

`src/loader.js`. A screen of the page's own paper colour with an hourglass drawn in the crow's dots, the sand running,
then a halftone sweep into the page. It has its own canvas and WebGL context, fixed over
everything (`#loader`, z-index 100), since it must cover the copy and logo too; once the sweep
is done it removes itself and loses its context. `?noloader` skips it.

**Model.** A rigged hourglass GLB with its sand animated by morph targets.
`tools/bake_hourglass.py` reads the GLB (no loader library) into `hourglass.bin` (169KB) and
`hourglass.json` (the layout). The model is three rigid parts: frame and glass on one bone,
sand on another, whose shape is morph targets (the top drains, the stream falls, the pile
grows). Its 10s animation drains set A for 4s, flips in the 5th, then repeats with set B. The
halves look alike, so only 0-5s and set A are kept, and looped: flipped with B full on top at
5s is the same picture as upright with A full at 0s. The last frame is held, not lerped into
the first, or it would spin back.

**Runtime.** Frame and glass points are stored in bind space with a smoothed normal and baked
occlusion; sand points as a triangle plus barycentrics, so they ride the morph. Each frame:
morph the sand, recompute its vertex normals, apply the two bones' matrices (lerped between
the 30fps frames), turn it slowly about the vertical (`SPIN`) and look down a little (`PITCH`)
so it reads as 3D. The stream mesh is a smooth rod that reads as still, so ~90 loose grains
drop through it from the neck to the top of the pile.
Shading is the crow's: frame = key light + occlusion + rim (a little lighter than the crow,
so the sand reads against it); sand darker, with a per grain jitter. **Glass** is drawn last,
blended and without writing depth, with alpha from the rim only: the bulbs show as outlines
and the sand shows through them.
Screening is the crow's too: 3x3 tap, dark edge, far side thinned, the shared dot curve; the
cell is held at the crow's pitch, `clamp(height / 80, 1.8, 2.6)` px.
**Size**: on a computer 13% of the screen height, held between 96 and 130px (about 117 on a
laptop); on touch screens 20%, between 120 and 190px: bigger than the crow (35-56px)
but a small object on the page. The first version was 40% of the height, which was too much.

**The cursor pushes its dots** (`disturb()` in `src/loader.js`, after dobre.agency's particle hero,
which Jules liked but wanted gentler; their widget is a repel field with a core and a tail, a
spring home, damping, curl and per-particle randomness, and this is the same idea at a fraction of
its strength). Each point carries its own screen offset on a damped spring (40/s², damping 6.2:
home in about two thirds of a second, a little overshoot). Within 60% of the hourglass's height of
the cursor it is pushed: away from the cursor, half along its own normal on screen (so the form
bulges rather than slides), a little swirl (curl 0.35), each point's push scaled by its own random
(±45%) and turned its own way (up to ±0.55 rad) so they scatter, strongly inside 24% of the height
(5200 px/s²) and softly beyond (900), harder the faster the cursor moves (35% when still). Offsets
are capped at 12% of the height, speeds at 700px/s; pushed points come a touch nearer, so they
print larger. The points are re-screened on the lattice every frame, so it reads as the hourglass
bulging and breaking into loose dots where the cursor goes, then settling. Touch drags push it
too. Reduce Motion turns it off. `?grab` exposes `window.__hg` (the offsets, the cursor speed):
a quick sweep in headless Chrome moved 4,400 points, at most 13.7px; 0.6s later the largest was 1.8.

Paper and ink are read from the page's computed `body` colours, so the loader is the hero's
`#ECECEC` (it was white) and would follow a dark theme.

**Timing.** Desktop (fine pointer): the sweep starts 9s after the hourglass first draws, which
is when the model's sand runs out the second time (it was 4s, the first time; Jules wanted it
about twice as long, so there is time to play with the dots). Touch: an "Enable tilt" button sits under the
hourglass, a pill like the Projects page's Search and Sort (the pill grey, body grey type, no
outline) with a thin line icon of a phone leaning between two turn arrows (`public/img/tilt.svg`); the tap calls `enableTilt()` (iOS shows its prompt) and the sweep starts once there is
an answer, allow or not; the hourglass keeps draining and flipping while it waits. Either way
the sweep also waits for the page's textures. The crow's arrival is restarted at the reveal
(`crow.replay()`), or he would already be perched behind the loader.

**The build.** Not a sweep: a first version climbed the page as a ragged front with a dark
band behind it, which read as a wipe. Now a lattice of fine cells (3.5px, 3 on phones; 7px read as coarse) covers
the loader, and each cell starts at its own moment within `SPREAD` (0.6s): 75% pure random,
25% low frequency noise, so there is a little clustering and no direction. In `CELL_DUR`
(0.32s) a cell flicks on a small dark dot (`uMid`, the reference's near black), which then
becomes the opening, a dot of the page that grows until it meets its neighbours. The dark dot
and the opening never share a cell: drawn together they made rings, and the screen read as a
scatter of little o's. The page is built out of scattered dots in about 0.9s. Reduced motion
gets a 0.4s fade instead.

Testing: the preview pane's emulated phone sizes offset where taps land, so press the button
with `document.getElementById("loaderTilt").click()`; stub
`DeviceOrientationEvent.requestPermission` to resolve `"granted"` to test the allow path.

## The crow (prototype)

A rigged model, baked to a point cloud, posed by our own state machine.

**Model.** A rigged crow glTF. 2.2k
triangles, 92 bones, one 10.5s animation, `root|TakeOff`.

**Bake.** `tools/bake_crow.py` reads the glTF itself, with no loader library, and writes:

```
crow-cloud.bin   6000 points sampled over the surface by triangle area, in bind space,
                 each with a smoothed normal, baked ambient occlusion, and its four
                 bone indices and weights                             (140KB)
crow-anim.bin    per frame skinning matrices, 317 frames x 92 joints, 3x4 each,
                 int16 at 1e-4 of a body length                       (683KB)
crow.json        fps and the three segment ranges
```

It also normalises the model: +x forward, +y up, one unit from beak to tail tip, centred.
Which end is forward comes from the head joint, not from the longest axis, or the bird
flies backwards. Rerun it only if the model changes; the site never sees the glTF, and
there is no three.js. `BAKE` in `src/crow.js` is the file layout version and is used as a
cache buster: bump it whenever the bake's layout changes.

**The animation is one continuous take**, performed in place, which the bake splits by how
much the wings are moving:

| range | frames | what it is |
|---|---|---|
| idle | 0–196 | sitting, looking about, **pecking** |
| takeoff | 196–256 | the crouch, the leap, the first beats |
| flight | 256–296 | the wingbeat cycle, looped. The end is found by matching poses
  against the first frame: the take runs to 317, but the beat comes back round at 296, and
  looping on 317 snapped the bird mid air |

**We supply the performance**: where it is on the page, which way it faces, when it lands
and when it leaves. It waits 1.1s, flies in over 2.1s, perches on the name (feet on the top
of the type), plays the idle at 0.72 speed, and on a click leaves over 2.5s. The arrival
ends on `PERCH_YAW`, the same angle it perches at, or it turns with a jolt as it lands. Ten seconds
after it is gone it comes back and the whole thing runs again. `src/crow.js` skins the cloud on the CPU (6000 points x 4 bones, about
290k multiplies a frame), projects it, and hands the renderer screen space points. Phase
changes crossfade the pose over about a sixth of a second, so nothing pops.

**Drawing, and why the bird is shaded.** A flat silhouette screens into a solid mass of
identical dots. What makes the reference art read is that the dot sizes follow the form, so
the bird is lit and the screen turns that into a tonal range:

- the points carry **smoothed normals** (averaged over 18 neighbours at bake time, or the
  low poly model's facets come out as mottling) and **baked ambient occlusion** (how much
  of the neighbourhood sits in front of each point, so creases go dark)
- `src/crow.js` turns those into ink per point: a key light from the upper left front, the
  occlusion, and the turn of the form away from the viewer
- the crow pass writes that ink premultiplied into an offscreen buffer **with a depth test**,
  so only the near surface is screened, not the far side of the body
- the halftone pass averages a 3x3 tap at one cell spacing, adds a dark edge where the
  buffer's coverage falls off, and thins the ink on the bird's own far side (its depth, the
  same idea as the landscape's aerial fade)

**The crow has its own lattice**, 593 dots across the band (445 before he was made a quarter smaller) against the picture's 311. It is
small on the page, so at the picture's pitch there were only about 13 dots across it, too
few to show any form; at 445 there are about 19. The two screens are computed separately,
each with its own cell, radius from the same ink curve, and relief, and composited by
taking whichever dot is more opaque. Since the bird is drawn on a different grid it no
longer has to share phase with the landscape, which is what lets its pitch differ at all.

Splat size follows the bird's size on screen, which keeps its coverage solid at any scale.
It is perched three quarters on (yaw -0.62): side on, the tail fans across the view axis
and collapses to a line.

The canvas spans the whole window rather than just the band, so the crow can fly the full
width; the picture still occupies the centred band, which `bandW()` derives from
`--band-k`, and the dot pitch is still band width over dots across.

**Frame grabs.** `tools/devserver.py` serves the folder and accepts `POST /_grab?name`
with a data URL, writing `tools/grabs/<name>.png`. With `?grab` in the page URL the drawing
buffer is preserved so a frame can be read back. This is the only reliable way to judge the
screen: a screenshot of the preview pane is downsampled, which destroys the dots.

Open items: the takeoff animation ends the moment the bird leaves, so a long flight loops
the wingbeat with no glide. There is no landing in the take, so the fly in uses the flight
loop and our own descent, which reads as a fast approach rather than a flare. The idle
alternates standing and pecking, and the pecking frames are hunched, so the bird spends a
fair amount of its time low; a tighter idle range would keep it upright if that reads
better on the page.

## The crow card

Hovering the perched bird opens a card naming him (Figma: `Hero - With box`, node 1601:437).
It is a plain DOM card, not part of the screen: 280px wide on the paper colour with a
`#D9D4D4` hairline, and a leader line drawn as an SVG polyline — a dashed hop off his
shoulder, a 45 degree run up, then a short horizontal into the card's left edge. Both follow
his live bounding box, so they track him rather than sitting at fixed coordinates.

**By touch, the first tap opens the card and the second sends him off**, since there is no
hover to open it with; a tap anywhere else closes it. With a mouse, hover opens it and one
click sends him off.

**It only answers while he is still.** `crowHit` is hidden unless the phase is `perched` and
more than `SETTLE` (1s) has passed since he landed, so the hover is dead through the whole
arrival, for a second after touchdown, and from the instant he is clicked. Clicking hides
the card and sends him off in the same gesture.

Fonts: Satoshi for the page and Libre Caslon Condensed are self hosted from `public/fonts`
(one 42KB variable file covers every Satoshi weight; Caslon in three cuts: SemiBold for the
card's word, Medium for the name on the home page and the Timeline title, Regular unused
for now), with their licences beside them. The home page's grey copy and nav links are a shade darker than `--muted` (85% muted, 15% ink, halfway between the old grey and a first try at 70%;
feedback that the grey read light). The name "Jules Bockelee Morvan" is Caslon Medium
at 1.15em (16.1px), a step above the links so it reads as the heading: at 0.96em its capitals
would stand exactly as tall as Satoshi Bold's beside it (0.762 em against 0.731, measured in
the browser), which read as too small. The nav is aligned on its baseline. It is 143px wide,
where Satoshi at 14px was 150; the crow perches on it all the same. Only Inconsolata, for the
pronunciation line, still comes from Google.

**His dot pitch has a floor too**, `CROW_MIN_CELL` = 0.8px (and the same in
`src/crowstage.js`). The pitch is the band over 593, which on a phone is about 0.6px, a single
device pixel a dot: too fine to draw as dots, and the bird smeared into a few blotches. 0.8px is
what he had there before he was made a quarter smaller. At his phone size (35px) that is fewer
dots across him than before, which is the cost of the smaller bird.

**His size is held between a floor and a ceiling.** It follows the band, which runs away on
a large monitor and collapses on a phone, so it is clamped: `clamp(35px, band × 0.048, 56px)`.
That is the first rule, `clamp(46, band × 0.064, 74)`, scaled by 0.75 throughout, after he
read as too big on a 1880 x 1135 window (70px there, 52 now; about 47 on a laptop, 35 on a
phone). His lattice was scaled with him, 445 to 593 dots across the band, so he keeps the
same ~20 dots across his body and reads the same, only smaller. The same numbers are in the
tuning panel's defaults and reset, and in `src/crowstage.js` for the other pages.

**The card takes the theme.** Its hairline and shadow are tokens (`--card-line`,
`--card-shadow`) and its type uses `--ink` and `--muted`, so the dark scheme inverts with
everything else instead of leaving black text on a dark card.

**The leader adapts.** The card is placed first, clamped to the window, and the line is then
built from wherever it landed: off his right shoulder as in the design, off his left when
there is no room that side, or straight up (or down) when the card ends up over him, which
is what a phone gets. The rise shortens to whatever fits and the dashes shorten with it. If
the line cannot be drawn without crossing him, it is dropped rather than drawn through him.

**The pointer is a 7px dot in `#F13A0D`,** above everything (z-index 120, so it shows over the
loading screen too; at 20 it sat under the loader, whose page hides the native cursor, so there
was no cursor at all while the hourglass played), with the native cursor hidden. It is an element
rather than a cursor image, so it stays crisp on a retina screen, and it is moved inside the
pointer handler rather than the frame loop, so it does not trail the hand. Over the bird it hollows into a
ring of the same size rather than growing — without a pointer that is the only thing left to
say "this is clickable" — and it grows to 11px while the button is down. Coarse pointers keep the normal cursor.

## Layout, all measured from the mockups, not chosen

Reference frame is 1440 x 1024.

| | value |
|---|---|
| Band | on a desktop, centred, width `min(0.96 × viewport height, viewport width)`: height-driven, so the picture keeps the same vertical composition at any window shape (was 14.31% to 85.26% of width), and never wider than the screen, so the landscape is never cropped. **Below 820px the picture is 96% of the screen width** (never less than 92% unless the copy has nowhere left to climb; capped at 34% of the visible height, for the tallest place), sits 16px off the bottom, and the copy is placed above it by `layoutPhone()`. See below |
| Text column | centred on the window, 420px wide, 14 / 21px. On a tablet (`navigator.maxTouchPoints > 1`, or `?tablet`) `layoutTablet()` lifts it so the tallest place reaches at most 45% of the way up the copy (`TABLET_REACH`): a landscape iPad went from Paris covering 244px of the copy to 141, and moved the copy up 82px. Portrait iPads never overlap that much and are unchanged; so are laptops. The narrow breakpoint pins it left and must clear the centring transform, or the block slides off screen |
| Logo | `public/img/logo.svg` (from `public/img/Logo 1 B/Vector.svg`), 27px at 4.86% / 5.18vh. Drawn as a CSS mask filled with `--ink`, so one file serves light and dark; the source art is off-white, which would be invisible on paper if used as an image |
| Page | `#ECECEC` paper, near `#0A0A0A` ink. The site is light whatever the browser prefers: `prefers-color-scheme` is deliberately not followed; dark only happens with `data-theme="dark"`, which the pull chain sets and remembers |
| Cassis | aspect 2.530 (reference art), bottom on the fold |
| Paris | aspect 1.830 (reference art), bottom on the fold |
| New York | aspect 2.292 (reference art), bottom on the fold |

Every image is drawn at the full band width, so the width is identical across all three.
Only the vertical offset differs. The crops were recovered by correlating each master
photograph against the mockup exports; see the numbers in `PLACES`.

## The tuning panel

`index.html` contains a control panel that writes straight into the renderer's uniforms.
It is a development tool. **Strip it before shipping**, along with the `.panel` CSS and the
control wiring in `halftone.js`, and replace the slider reads with a plain config object.
Copy config emits that object as JSON.

## Open items

1. **The keep-out is a rectangle** and shows as a rectangular void where the field behind
   the text is dense. Two candidate fixes: mask per line of text rather than per block, or
   fade dots by opacity near the text instead of removing them so the field stays continuous.
   The second is probably the right one.
2. ~~Cursor drive on one continuous distance axis~~ Resolved: cursor mode now uses nested
   zones around the copy (outside = Cassis, middle ring = Paris, tight ring = New York,
   rounded like a distance field). Zone sizes are a share of the band width (5.3% and 10.5%, so 70px and 140px at a 1330px band) and scale with the picture; hysteresis is 0.9%. Entering a zone starts a fixed-length
   morph (1.6s per step, eased), and Cassis to New York passes through Paris. Scroll mode is
   still continuous. The "Zones" panel button draws the rings.
3. **Mobile.** 311 dots across a 390px viewport is a 1.25px cell. Needs a breakpoint dropping
   to roughly 110 to 130, which is a visibly coarser artwork. Decide whether that is
   acceptable before shipping.
4. **Paris resolution.** Its crop is 778px wide out of a 2046px panorama. Fine at 311 dots,
   soft past about 400 while the other two stay sharp. Re-crop wider or source a better frame.
5. **Local contrast halos.** Above roughly 2.5 expect visible halos along hard edges, most
   obviously the New York skyline against sky. The fix is a wider blur radius, not less
   amount, which means exposing the `+1.32` lod offset as a fourth tone control.
6. **Accessibility.** `prefers-reduced-motion` is honoured (no damping, no drift). The canvas
   is decorative and has no alt text; add an `aria-hidden` and make sure the copy reads
   standalone.

## Constraints worth not breaking

- The band is `pointer-events: none` so the canvas never eats clicks on the copy.
- The paper colour lives on `html`, not just `body`, and `overscroll-behavior-y: none` is
  set: without both, a phone's rubber band scroll shows a band of bare page under the
  sticky screen at the end of the scroll, black in a dark browser.
- The sticky screen is `lvh`, not `svh`: it has to stay as tall as the window even when the
  phone browser hides its toolbar, or the same strip appears. The picture is lifted clear of
  the fold on phones, so nothing important hides behind the toolbar.
- **A phone does not scroll at all.** The page is one screen, sized from `--vh`, which is
  `visualViewport.height` measured in JS and updated as the browser's bars move. Neither
  `svh` nor `lvh` matched what iOS actually leaves visible: with `svh` the landscape ended up
  under the floating toolbar. Measure, do not guess, and the scroll only ever existed to drive the morph. Tapping the
  caption, which already names where you are and where you are going, steps through the
  places instead (`mode === "steps"`). This is what finally stopped the strip of bare page
  appearing under the sticky screen: there is nothing to scroll, so there is no end to
  scroll past. Scroll mode survives for tablets and for desktop scroll mode.
- **On a phone the picture is the fixed element and the copy is the one that moves.**
  `layoutPhone()` (run from `resize()`) gives the picture 96% of the screen width, capped at
  34% of the visible height, 16px off the bottom, and puts the copy 20% of the way down the
  visible height. If they would come within 16px, the picture gives way first, but only down to
  92% of the width (`PHONE_W_MIN`; it was 80%, and on a tall copy in Safari the cities read as
  small); then the copy climbs, never above 68px (the logo ends at 51), and after that the picture
  shrinks again. On a 393 x 745 iPhone view the picture is 362px, where it was about 315. The copy holding its share of the height is
  what makes browsers look alike: when the copy climbed first, Comet's shorter screen squeezed
  it up toward the logo (17.7% down against Safari's 20%). All three
  places are sized from the tallest aspect (Paris), so they stay the same size through the
  morph.
  The version before this sized the picture from the room left under the copy, and it broke
  across browsers: width is that room times the aspect, so it amplified every difference in
  toolbar height by nearly two. Comet's taller bar gave a picture 216px wide against Safari's
  355, below one device pixel per dot, which reads as mush. The copy also sat at `22vh`, and
  on a phone `vh` is the height *with the toolbar hidden*, so a taller bar pushed it further
  down. Anything vertical on a phone must come from `--vh`, never `vh`.
  Width is the one measurement no browser's chrome changes, so the picture now comes from it,
  and Safari and Comet get the identical picture; only the copy's position differs.
- **Short phones** (`max-height:640px`, an iPhone SE in Safari leaves about 550) tighten the
  copy to 13/18px with smaller paragraph gaps. Without it the copy alone is 357px tall there
  and the picture fell to 43% of the width; with it, 87%.
- **The visible height is re-measured** on `visualViewport` resize and scroll, on
  `orientationchange` and `pageshow`, and at 0.15, 0.5, 1.2 and 2.5s after load, since not
  every browser has its bars in place when the page first runs. The layout reruns only when
  the height has actually changed.
- **The dot pitch has a floor**, `MIN_CELL` = 1.1 css px. Below about a pixel a dot is not a
  dot, and a picture that small drops dots across rather than turning to mush.
- Premultiplied alpha, `blendFunc(ONE, ONE_MINUS_SRC_ALPHA)`, canvas cleared to transparent.
  The page shows through, so paper colour is never painted and cannot mismatch the CSS.
- `UNPACK_FLIP_Y_WEBGL` is true for the photographs and false for the LUT. Getting this
  wrong flips the images or reverses the dot curve.
- `devicePixelRatio` is capped at 2. Uncapped it kills performance on 3x phones for no
  visible gain at this dot size.

## Port to Astro

Straight lift. `index.html` becomes a page or layout, the `<script>` becomes
`client:visible`, `public/img` stays as it is. The renderer has no dependencies and no build
step. Do not reach for three.js: it is 150KB to draw one triangle.


## Bookshelf (bookshelf.html, src/bookshelf.js)

Jules's Goodreads books (2026-10-01: the Read shelf, 18 books, from a screenshot; his rating is
the stars he gave), as solid CSS 3D books standing covers-out on white floating shelves (after
his references: a "My bookshelf" grid of white shelves, Stripe Press's spines), linked as Library
in the navs. The first version, spines out on one thin plank with Open Library covers, read
as coloured blocks and the covers were poor; he asked for better covers and books that look like
books.

- **Covers**: the editions on his Goodreads shelf (the most-rated Goodreads edition of each, its
  ISBN from the book page, or a print edition with the same cover where Goodreads had an ebook),
  at full size from Amazon's image server (`images/P/<ISBN10>.01._SCRMZZZZZZ_.jpg`, 1500-2500px),
  saved 800px tall in `public/img/books/`. `public/books/books.json` has each book's ISBN, format
  (hard, paper, pocket), pages, rating, `read` month where Goodreads has one, `status` ("read" or
  "reading"), and the spine colour (median of the cover's left edge) with a text colour to suit.
- **A book** is a box W x H x T at its edition's real size (Jules wanted more variation): H its
  height in inches (`height_in` in the json: pocket books about 7, trade paperbacks 8, hardbacks
  9.5) at 22.4px to the inch on a wide screen, 18 at 820 and under, 14.2 on a phone; W the
  cover's width at that height; T from the pages, 0.0024 inch each, plus 0.2 inch of boards on a
  hardback or 0.05 on a paperback. The cover faces you, with the binding's joint pressed in near its left edge
  and light from the upper left; the spine is the left face (the title and surname down it), the
  page block the right face and the top (fine page lines); a blurred shadow behind it on the wall
  and a soft one under it on the shelf. Each book is turned 14 degrees so the spine shows; each
  shelf has its own perspective from above.
- **Shelves**: 6 books a shelf (4 at 820 and under, 3 on a phone), spaced evenly; the plank is a
  white slab 13px thick, its top seen from above (`--shelf-*` tokens, darker in the dark theme).
- **2026-10-02, Jules's edits**: his own choice of cover for Ubik, Smarter Faster Better, How to
  Win (10th anniversary), The Joy of x, 1984 (the 1960s Penguin), Animal Farm (Signet, only
  290px wide), Meditations and Asimov, whose slot is now I, Robot (his cover; it was Bóvedas de
  acero on Goodreads). Elon Musk, The Little Prince and The Fault in Our Stars removed. Three he
  is reading added first (a red ribbon out of their tops was tried and removed, Jules did not like it): Encore un moment… (Edgar Morin,
  Folio, his image, no page count), Thinking in Systems (Meadows) and Determined (Sapolsky), the
  last two from Amazon by ISBN. Spine colours set by hand where the cover's edge misled (Folio
  white, 1984 Penguin orange, I, Robot's blue). **Spine type**: in vertical writing the inline
  axis runs down the spine, so the title and the surname are laid out along it (`flex-direction:
  row` inside `writing-mode: vertical-rl`), title from the top, surname at the foot, centred
  across; with `column` they sat side by side across the spine, which read as odd.
- **Borders**: publishers' images of white covers can carry a frame baked into the file (Skin in
  the Game had a 4px black one, which read as a black line round the book; The Joy of x and
  Thinking in Systems thinner grey ones; slivers on Homo Deus and the scanned 1984). They are
  trimmed off the saved covers; check a new cover's edges against the pixels just inside them.
- **Cache**: Vercel serves images for a week (`max-age=604800`), so a cover replaced under the
  same name stayed old in Jules's browser. Every cover link in `books.json` carries the file's
  fingerprint (`?v=` + 8 hex of its MD5), and so does every print link the database's export
  writes for the Projects page; refresh it whenever a cover changes.
- **Hover** lifts a book 8px and turns it 16 degrees more to show its spine. **A click or tap**
  takes it down: forward, cover to you, the others fade to 45%, and its title, subtitle, author,
  rating (five dots), read date and pages open under its shelf. A click elsewhere or Escape puts
  it back. The crow lands on the rule under the title.
- **Captions** (2026-10-27): each book has a one line `blurb` in `books.json`. A caption is two
  lines: title, subtitle, author and rating, then the blurb. On a computer a row's captions are
  stacked in one grid cell, absolutely placed in the 92px gap under the shelf (the 3D books leave
  about 80px clear), so the shelves keep their spacing and nothing moves: hovering (or focusing)
  a book shows its caption at 38%, taking it down at full strength (Jules: the jump from nothing
  to the full detail was too stark). A first version kept a caption's room open under every
  shelf, which spread the shelves too far apart for Jules. On a phone (820 and under, no hover)
  the caption opens under its shelf on a tap and pushes the rest down, as before.
- **Shadows and motion** (2026-10-27, Jules: the shadow on the shelf did not look natural, and
  the motion was clunky). Each book's shadow on the shelf (`.sh`, on the plank's top face, tagged
  with the book's slug) is centred on the edge where its cover meets the shelf, so half of it
  shows in front as a contact shadow; it used to sit at the book's middle depth, hidden behind
  it, so a lifted book floated over nothing. Hovered (`.lift`) it softens, spreads and slides
  forward under the book; taken down (`.gone`) it fades out. The wall shadow (`.cast`) is pushed
  back by as much as the book comes forward, so it stays on the wall, softer and fainter. The
  lift is the `translate` property and the reach forward and turn the `transform`, timed apart:
  taking a book down lifts it and then brings it forward, putting it back the reverse. The
  others fade with a paper-coloured inset shadow over each face, not `opacity`: opacity below 1
  flattens a `preserve-3d` element, so the faded books lost their perspective and jumped the
  moment the fade began. Judged on full resolution frames from headless Chrome over CDP (the
  preview pane's screenshots are too small to see shadows).
- **Rows are balanced**: as few shelves as hold the books, shared out evenly (19 books are 5, 5,
  5, 4 on a computer, never 6, 6, 6, 1), so no book stands alone on a shelf.
- Encore un moment… is read (4); Ideas and Opinions (Einstein, Modern Library 1994, Jules's cover
  image) added to the reading.


## Thoughts (thoughts.html, thoughts/<slug>.html)

Jules's essays, each published here in full and also on X and Substack (2026-10-27: the first,
"Salt Water for a Thirsty Man", on Pollex; its text and cover taken from the Substack post).
Built from Jules's references: a reader app's floating read-mode bar, an article page with a
label, big title, hairline and byline, a blog index of framed cards, and soft labelled pills.
Header, page bar, crow and footer as on the other pages; both pages' CSS is `src/thoughts.css`.

- **The list** (`/thoughts`): the Projects header ("Thoughts", the note, the rule the crow lands
  on, the intro), then one card an essay. A card is light (`--surface`) with a fine edge and a
  6px frame: the picture inset on the left with rounded outer corners, **fading into the card**
  over its last fifth on an eased curve (`figure::after`; about 100px on a computer). 58% faded
  too much of the photo and 11% read as a hard stop; Jules wanted it in between and natural.
  The words on the right: an "Essay" tag, the title in Satoshi Bold 30px (not the Caslon of the
  page title, Jules's choice), the description, "10 min read · date", and Share / X / Substack.
  The whole card is the link (the title's `::after`); the pills sit above it. Under 980px the
  picture goes on top and fades downward. After the essays, a **"Coming soon" card**: the same
  card, a blur of greys for the picture, the tag in the "Essay" spot and a blurred stand-in title
  below it, not clickable. The whole card thins away toward its foot (a mask on an eased curve, solid at the top, gone at the bottom), so it dissolves into the page; under 980px the fade starts lower, below the "Coming soon" tag.
- **The footer stays at the foot of the window** on both pages, however short the list
  (`body.foot-down`: a flex column at least the window tall, `main` taking the rest).
- **An essay** (`/thoughts/<slug>`, a file in `thoughts/` with `<base href="/">`, so its links are
  the same as the other pages'): "Thoughts / Essay", the title in Caslon Medium (56px, 38 on a
  phone), the subtitle, the rule (the crow lands on it), the byline with Share and "Read it on"
  X / Substack, the cover at the text's width (it first ran 90px wider each side, and full bleed
  on a phone; Jules wanted it within the text's edges), then the text: 640px wide, Satoshi 17.5px
  on 1.62 (17 on a phone). Citations stay links, faintly underlined; one line is set apart as a
  pull quote (`.pull`); "Pollex" keeps its orange from the Substack post. References small, with
  a hanging indent. At the end, a box with Share / X / Substack and "← All thoughts".
- **The reading bar** (`src/reader.js`): dark pills floating at the bottom (above the iPhone home
  bar, `viewport-fit=cover` and the safe area): minutes left with a thin progress line, and "Aa",
  which steps the text through 16, 17.5 and 19.5px and remembers it (`localStorage` "readSize").
  It comes in once the byline has scrolled away and goes when the end box is in view.
- **Share** (`src/share.js`, `[data-share]`, optional `data-url` and `data-title`): the system
  share sheet where there is one (iPhone, Android, Safari), else it copies the link and says
  "Link copied" for a moment. The link is the page's canonical address, so it is always www.
- **A new essay**: copy the essay's file in `thoughts/`, put its cover (2000px JPEG) in
  `public/img/thoughts/`, add a card to `thoughts.html` (newest first) and an entry to `ESSAYS`
  in `tools/build_seo.py`, then run it: the essay's head (BlogPosting, article tags, its cover as
  the share image), the list's ItemList, the sitemap and both llms files (the full text goes in
  llms-full.txt).
