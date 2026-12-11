# Golden eagle — reference record

Model: adult *Aquila chrysaetos*, female scale. Built 2026-09-28 in `eagle/` as a separate app from the scorpion studio.

## What was actually consulted

- **Cornell Lab, All About Birds — Golden Eagle ID.** Measurements (length 70–84 cm, wingspan 185–220 cm), proportions (small head, long tail, broad plank-like wings), slight dihedral when soaring, golden nape, feathered legs. https://www.allaboutbirds.org/guide/Golden_Eagle/id
- **PNAS 118 (2021), "Turbulence explains the accelerations of an eagle in natural flight."** GPS+accelerometer golden eagles: flapping identified as a regular oscillation at **~2.8 Hz** (2.2–2.8 Hz across birds), flap-gliding ~9% of flight time. The app's flap cycle uses 2.6 Hz. https://doi.org/10.1073/pnas.2102588118
- **Birds of the World — Golden Eagle behavior.** Walking: "great strides … rolling motion of the body and a shuffling of the wings to maintain balance", head a bit down; flapping = deep beats in series with glides; parachuting/landing with wings and tail spread, legs dangling. https://birdsoftheworld.org/bow/species/goleag/cur/behavior
- **USFWS Feather Atlas + Trail 2014/2017 (USFWS forensics).** Flight-feather topology: **10 primaries, ~14 secondaries, 12 rectrices**; primaries pointed and asymmetric with emarginated outer vanes ("fingers"); adult golden remiges chocolate-brown with pale **marbling**, outer 3–5 primaries plain dark; beak/talon identification characters. https://www.fws.gov/lab/featheratlas/id-position.html
- **Cornell Bird Academy video page (text description).** Takeoff: spread wings, leap, several beats, legs tucked after the first beats; flap-flap-glide. Frame-by-frame tracking was not possible — the sequence timing is authored. https://academy.allaboutbirds.org/golden-eagle-lifting-off-and-flying-through-the-snow/
- **IELC golden eagle fact sheet / Britannica.** Feathered tarsi to the toes, yellow cere/feet, dark horn beak, golden lanceolate nape hackles.

Reference photographs were inspected for silhouette and plumage layout; none are embedded in the app or export.

## Implemented vs. inferred

| Feature | Implemented | Limitation |
|---|---|---|
| Feather set | 10 primaries, 14 secondaries, tertials, alula, covert rows, 12 rectrices, body contour, golden hackles, booted tarsi | Feather counts per covert row are visual, not exact tract maps |
| Feather geometry | Curved vane surface, rachis ridge, asymmetric vanes, emargination, camber, twist | Single surface per feather; no individual barbs/barbules |
| Plumage color | Vertex-painted gradients: marbled inner remiges, plain dark outer primaries, faint tail bands, golden nape | Authored interpretation of described patterns, not per-specimen colorimetry |
| Beak | Hooked upper mandible with overhang, articulated lower mandible, cere, nostrils | Surface detail is moderate; no keratin sheen variation |
| Feet | 4 toes with 2–3 phalanges, curved talons, scute rings, feathered tarsi | Talon wear/grip poses beyond curl are not modeled |
| Flap | 2.6 Hz, deep strokes, flexed feathered upstroke, body/counter-motion, head stabilization (<12% of wing excursion) | Rate follows published range; curve shapes are authored |
| Glide | Dihedral, slotted primaries, slow sway | Steady-state only; no aeroelastic feather flutter |
| Walk | Rolling gait, planted stance foot (ground-follow constraint), counter-balancing tail, stabilized head | FK legs, not exact foot IK; root-motion stride matched approximately |
| Takeoff/Landing | Crouch-leap-beats with trailing→tucked legs; flare-fan-reach-absorb-fold; ends cut exactly onto Flap/Idle | Timing authored from described sequences |
| Screech / head turn | Two gapes with head-up posture; ~150° neck scan across 6 joints | No sound; neck simplified from 14 cervical vertebrae to 6 joints |

## Verification performed

- 13 renderer-independent tests: anatomy counts, hooked beak, booted legs, wingspan bounds, folded-wing extents, flap depth/head stability, glide dihedral/slotting, walk planting, takeoff↔flap and landing↔idle frame continuity, loop closure, determinism, finite geometry, baked clip bindings.
- Browser run: all 8 clips pose and render; screenshots of head/beak, feet/talons, folded plumage, flap, glide, landing flare, takeoff leap, screech gape; UI GLB export; Khronos glTF validator **0 errors / 0 warnings / 0 info**; independent GLTFLoader + AnimationMixer replay of all nine clips matches the live rig to ≤0.09 mm; mobile layout; zero page errors.

## Not claimed

- No photogrammetry, CT, or scan data.
- No motion capture or frame-matched retargeting from reference video.
- No ornithologist or external AAA art review.
- "No approximations" cannot be honestly certified; see README.
