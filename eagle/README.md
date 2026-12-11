# Golden Eagle — Flight Lab

A separate web app (sibling of the scorpion studio in this repository) holding a fully feathered, articulated 3D **golden eagle (*Aquila chrysaetos*)** — no skeleton, no 2D, no sprite cards.

- **~925 individually placed procedural feathers**: 10 primaries per wing with emarginated "finger" tips, ~14 secondaries, tertials, alula, greater/median/lesser/marginal covert rows, 12 tail rectrices, and full body-contour plumage including the golden crown/nape hackles and the feathered ("booted") tarsi.
- Each feather is a real curved 3D vane surface: raised rachis, asymmetric vanes, camber, sweep, twist, and per-vertex adult plumage coloration (marbled inner remiges, plain dark outer primaries, faint tail bands).
- **Beak**: hooked upper mandible with overhanging tomial tip, moving lower mandible, yellow cere, nostrils. **Feet**: scutellated yellow tarsi and toes, four toes per foot with curved black talons (hallux opposing).
- 85k triangles, 148 merged draw parts, 167 animated rig nodes.

## Animations (all 3D, all loop-clean)

| Clip | Length | Notes |
|---|---:|---|
| `Idle` | 8 s | Weight shifts, head scans, one feather ruffle |
| `Walk_in_place` / `Walk_root_motion` | 1.05 s | Rolling alternate gait; stance foot planted (cheap ground constraint), swing foot clears, tail counterbalances, head stabilized |
| `Flap` | 0.769 s | Two beats at **2.6 Hz** — inside the 2.2–2.8 Hz measured from wild golden eagles (PNAS 2021). Deep strokes, flexed/feathered upstroke |
| `Glide` | 6 s | Slight dihedral, splayed slotted primaries, turbulence sway, tucked legs |
| `Take_off` | 2.8 s | Crouch → leap → first deep beats, legs trailing then tucking. **Ends exactly on the Flap clip's first frame** |
| `Landing` | 3.2 s | Cupped approach, fanned tail, alula deployed, feet reaching forward of the hips, absorb, wings fold overhead. **Ends exactly on the Idle clip's first frame** |
| `Screech` | 3.5 s | Two gapes, head thrown up, chest lift, tail dip |
| `Head_turn` | 4 s | ~150° scan travelling down the six neck joints, then a short glance |

Secondary motion throughout: body bob/pitch/roll counterphases, head stabilization (head varies < 12% of wing excursion during flapping), tail pitch/fan/swing, primary feathering and fan changes between strokes.

## Run

```bash
cd eagle
npm ci
npm run dev        # http://localhost:5174 (0.0.0.0, strict port)
npm test           # 13 model/motion tests
npm run verify     # Browser: all clips, screenshots, UI export, Khronos validation, independent GLB replay
npm run validate   # glTF validation of exports/golden-eagle-animated.glb
npm run build
```

The viewer offers eight clip buttons (keys 1–8), speed 0.1–1.5×, loop, scrub, natural/clay/wireframe, five camera presets, PNG capture, fullscreen, and **Download GLB** (nine clips, Blender-ready via File → Import → glTF 2.0; units are metres).

## Honesty — read before production use

This is a **reference-informed procedural reconstruction**, not a scan, not motion capture, and not a certified AAA asset:

- Proportions and plumage patterns follow cited field references (Cornell, USFWS Feather Atlas, Trail 2014); they are not calibrated specimen measurements.
- The 2.6 Hz flap rate and flap/glide/walk behavior sequences follow published studies and video descriptions; **frame-by-frame video tracking was not possible in this environment**, so the motion curves are authored, not retargeted.
- Feathers are single-surface vanes (no individual barb geometry), the walk is FK with a ground-follow constraint rather than exact foot IK, and the model has not been reviewed by an ornithologist or an external art director.
- For a real AAA pipeline, treat this as a strong prototype: expect to re-topologize, sculpt displacement, groom card/geometry feathers at higher density, and have animation reviewed against slow-motion reference.

Detailed source list and limitations: [`REFERENCES.md`](REFERENCES.md).
