# Form & Field — Emperor Scorpion

A real, articulated 3D reconstruction of **Pandinus imperator**, with a live object-target controller, procedural PBR materials, eight walking legs, independently actuated pincers, and a five-segment metasoma / telson.

## Live target controller

The viewer opens on the **Target** tab.

1. **Drag the amber object** in the viewport to move it across the X/Z plane. **Shift-drag** changes height. The X, Y and Z sliders give precise positioning; values are shown in nominal scene millimetres.
2. Use **Left / Front / Right** presets or place the object anywhere within reach. Presets are tool-specific: pincers grasp farther forward, while the stinger uses a closer workspace. Switching tools updates an explicit preset; it never relocates an arbitrary custom target.
3. Choose **Pincer** or **Stinger**. Pincers support **Auto / Left / Right** selection; Auto uses the nearer side. Cross-body grasps are rejected rather than posing an arm through the torso.
4. Press **Sting target / Grasp target**, or **Space** while the viewport is focused. The object is tracked during aiming, then the final drive commits. Moving it after commitment can produce a genuine miss.
5. Use **0.25× / 0.5× / 1×** to inspect the motion. Normal speed is now twice the previous tempo: stinger contact at 0.41 s, pincer contact at 0.36 s. The shortened timing is also baked into exports.

**Keyboard:** arrow keys move the focused controller across X/Z; Shift+Up/Down changes height. `T` opens Target mode. Drag empty space to orbit; right-drag to pan; scroll/pinch to zoom.

### What is actually controlled

- **Pincers:** two-bone arm IK positions a grasp frame derived from two tooth tips on the real meshed fingers. The movable dactyl closes only until that gap equals the object's diameter. The wrist and elbow are checked against conservative authoring limits; mathematically reachable but excessively folded grasps are refused. The selected claw holds, opens, then withdraws; the other claw does not perform a mirrored attack.
- **Stinger:** the metasoma aims the telson near a defined surface point. A short positioning movement is followed by a 40 ms terminal drive with telson rotation, then withdrawal along the entry axis. This replaces the earlier large, scripted sweep and high recovery loop. It is a **directed contact demonstration**, not a claim that every defensive or feeding strike follows this sequence.
- **Accuracy feedback:** contact is evaluated from the actual aculeus or tooth landmark positions, against the current object—not the old aiming point. The displayed offset is model-space positioning error, not a measurement of biological fidelity. A near miss, unreachable position, or moved target is not reported as a perfect hit.
- **Reach limits:** rigid segment lengths remain unchanged. Targets overlapping the torso or outside the solved workspace disable the attack. Feet remain planted while the body attends the target. This is kinematic posing, not full rigid-body dynamics or a general collision solver.

## Files and export

**Main model:** [`exports/emperor-scorpion-animated.glb`](exports/emperor-scorpion-animated.glb)

**Example current-target take:** [`exports/scorpion-pincer-target-take.glb`](exports/scorpion-pincer-target-take.glb)

The main download has **nine clips**:

| Clip | Length | Target / behavior |
|---|---:|---|
| `Idle` | 6.0 s | Alert posture |
| `Walk_in_place` | 1.8 s | Looping eight-legged walk |
| `Pincer_attack` | 1.05 s | Directed grasp of the front target |
| `Directed_sting` | 1.0 s | Short, object-directed stinger action |
| `Walk_root_motion` | 1.8 s | Forward translation with fixed stance contacts |
| `Pincer_left_target` | 1.05 s | Left claw / left object |
| `Pincer_right_target` | 1.05 s | Right claw / right object |
| `Sting_left_target` | 1.0 s | Stinger / left object |
| `Sting_right_target` | 1.0 s | Stinger / right object |

`Example_target_left`, `Example_target_front`, and `Example_target_right` are separate meshes. Each attack clip reveals its corresponding object; idle and walking clips hide them by scale. These objects can be removed for a clean production asset.

**Export this target take** saves the currently selected object, position, tool and claw as a single baked clip with a visible `Controller_target` mesh. This is the most direct way to reproduce a particular contact in Blender.

**Important:** the interactive controller is application/source code. A GLB contains baked transforms and target metadata, **not executable aiming logic or Blender IK constraints**. The target-take export does not pretend otherwise.

### Model / import details

- Animal geometry: **624,734 triangles**, 308 mesh parts, 82 animated rig nodes. Exported target objects are additional geometry.
- Eight embedded PBR textures: the main appendage maps plus separate 1024² head and abdominal albedo, normal and roughness/metalness atlases.
- Rigid-part transform-node hierarchy, **not a weighted deforming-skin armature**.
- Eight seven-podomere walking legs, two chelae, seven dorsal tergites, five metasomal segments, a distinct telson/aculeus, chelicerae, eyes, ventral pectines, carinae, and tactile setae.
- The head now has a thickness-bearing shield over a separate arthrodial core, an emarginate front edge, integrated ocular relief, branching grooves, surface-mounted eyes and sparse marginal setae. The abdomen retains seven articulated shells but now has finer cuticle relief, varied plate surfaces, darker overlap edges and irregular pleural folds.
- Attacks are sampled at **120 Hz**; idle and walking at 60 Hz. Constant armed-pose channels are included so imported takes do not inherit an incorrect idle bind pose.
- Export units are **metres**, Y-up; +Z is anterior. One authoring unit is 20 mm. This is a nominal scene scale, not a calibrated specimen measurement.

In Blender: **File → Import → glTF 2.0**. Use Material Preview or studio lights/HDRI for the dark cuticle. Animation is on transform objects; inspect the imported actions/NLA tracks. Root-motion playback must accumulate displacement between loops rather than snapping the root back.

## Body realism / faster-action revision

- Rebuilt the head as a low, sculpted carapace rather than a rounded capped body. The front rim, eye region, sulci and underlying mouthpart area are actual geometry.
- Added regional cuticle microgranules and pores, varied pigmentation and roughness, and anatomically mapped head/abdomen textures. The cuticle is treated as a dielectric material, not metal; the maps are original procedural paint, not scans.
- Thin abdominal plates now have subtle surface irregularity, margin-focused granulation and less uniform highlights along the seams.
- Both target actions are **2× faster** at the same playback setting. Pose paths, target placement, jaw sizing, joint limits, commitment and contact scoring remain intact. Walking speed is unchanged.

## Accuracy and references

This remains an **original reference-informed procedural reconstruction**, not a scan, motion capture, expert-validated replica, or certified film-production sculpt. Proportions and joint bounds are authored. Identified video pages were not frame-tracked in this environment. Positioning a digital tool accurately against a digital object does **not** certify species-specific behavior or anatomy.

The revised stinger mechanism is informed by published telson biomechanics and the distinction between controlled prey stinging and rapid defensive strikes. No single action is presented as a universal scorpion strike. Detailed provenance and remaining limitations are in [`REFERENCES.md`](REFERENCES.md) and the viewer's Reference library. Third-party photographs/videos are linked, not redistributed.

## Run

Requires Node.js 22+.

```bash
npm ci
npm run dev -- --port 5173
npm run build
npm run preview
```

Vite binds `0.0.0.0` and supports the hosted preview. Geometry, maps and fonts are local; no backend or external asset CDN is required.

The **Animate** tab retains the clip library, loop/speed controls and timeline scrubbing. **Inspect** provides anatomical labels, natural/clay/wireframe modes, studio/natural/illustrative-UV lighting, camera presets, PNG capture and fullscreen.

## Verification

```bash
npm test                 # Anatomy, rigid geometry, IK, contact grids, planted feet,
                         # shaft clearance, reach rejection, commitment/misses, clip bindings
npm run test:browser     # Main GLB export/re-import, all nine clips, viewer controls
npm run test:targets     # Real dragging, side/tool selection, hits/misses, target-take
                         # export/re-import and mobile layout
npm run validate:glb     # Khronos validation of the main nine-clip asset
```

Browser tests require the dev server on port 5173. `BASE_URL` overrides that address; `CHROMIUM_EXECUTABLE_PATH` overrides the bundled Linux browser. Scratch reports/screenshots go under ignored `research/`.

## Source

- `src/model/scorpion.ts` — anatomical mesh and rigid hierarchy
- `src/model/prosoma.ts` — sculpted cephalothoracic shield, surface-mounted eyes and cuticle detail
- `src/model/skin-atlas.ts` — original regional albedo, pore/normal and roughness atlases
- `src/model/mesosoma.ts` — dorsal shells, pleura, sternites and posterior socket
- `src/model/materials.ts`, `geometry.ts` — original PBR maps and geometry primitives
- `src/model/contact-landmarks.ts` — actual tooth / aculeus contact definitions
- `src/model/kinematics.ts`, `tail-ik.ts` — fixed-length limb and stinger solvers
- `src/model/targeting.ts` — contact planning, directed actuation, reach and contact measurement
- `src/model/TargetController.ts` — live follow, commitment and hit/miss state machine
- `src/model/motion.ts` — gait, clip library and portable baking
- `src/viewer/TargetHandle.ts` — 3D pointer/keyboard controller
- `src/viewer/SpecimenViewer.ts`, `src/controls/TargetPanel.tsx` — studio and controller UI

The repository's pre-existing unrelated patch file remains preserved and unapplied.
