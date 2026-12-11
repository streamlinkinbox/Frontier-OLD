# Reference record — Emperor scorpion

Model: *Pandinus imperator* (emperor scorpion). Reference review: 2026-09-28.

**Current revision:** see “Body realism and faster action revision” and “Live object controller” below. Earlier descriptions of a fixed strike path and large recovery arc are retained as implementation history; they are no longer the active attack behavior.

## Accuracy and provenance

This is an **original procedural 3D reconstruction**, with actual closed-volume mesh parts, physically based materials, and an articulated transform-node rig. It is not a flat image, an AI-generated photograph, a photogrammetric scan, or a downloaded third-party scorpion asset.

**It is not an exact or expert-validated biological replica.** Photographic proportions were visually estimated. The geometry, textures, rig, joint limits, gait phases, and attack trajectories are authored. Detailed taxonomic features (especially setal/trichobothrial placement, pectinal tooth counts, and joint-surface morphology) remain unvalidated. There is no specimen measurement, CT scan, motion capture, force simulation, or measured scale calibration behind this asset. It should not be described as “no approximations,” a film-production sculpt, or a scientifically certified model.

Photographs were visually inspected. Video reference pages were accessible, but the actual videos could not be downloaded or inspected frame-by-frame in this build environment. **The clips are not retargeted, digitized, or frame-matched to those recordings.** Links are provided for further validation, not as a claim that the motion reproduces them exactly.

## Photographic references inspected

1. **Life on White — Emperor scorpion gallery.** Adult side view and telson macro: the side-on body plan, separate metasomal segments, reddish venom vesicle, and dark curved aculeus. The gallery also returned juvenile images; these were not used as adult proportion standards. [1](https://www.lifeonwhite.com/-/galleries/invertebrates/arachnids/scorpions/emperor-scorpion)
2. **The Animal Facts — Emperor scorpion.** Front and dorsal-oblique macro photographs: wide granular chelae, exoskeletal texture, overlapping tergites, slender walking legs, and tactile hairs. [2](https://www.theanimalfacts.com/insects-spiders/emperor-scorpion/)

Reference images remain the property of their respective photographers. No third-party photograph is embedded in the viewer, textures, or GLB. Local research thumbnails are excluded from Git and from the deliverable.

## Video references identified (not frame-tracked)

- **FadedStings, “Scorpion Walking Video,” 2012.** The uploader identifies the animal as an emperor scorpion; the video page describes walking in an enclosure. Identification and the uploader's size estimate were not independently verified. [1](https://www.youtube.com/watch?v=9w4yA1zEvrk)
- **“Getting Stung by a Scorpion. In Slow Motion!,” 2013.** Published footage described as an emperor-scorpion sting, linked for comparison with the authored defensive clip. [4](https://www.youtube.com/watch?v=7C22Fshhe-Q)

Do not deliberately provoke or handle live scorpions to reproduce these references.

## Published morphology and biomechanics

- **Coelho, P., Kaliontzopoulou, A., Rasko, M. & van der Meijden, A. (2017).** “A ‘striking’ relationship: scorpion defensive behaviour and its relation to morphology and performance.” *Functional Ecology* 31, 1390–1404. DOI: `10.1111/1365-2435.12855`. The paper includes *P. imperator*, examines defensive strike trajectories with high-speed video, and distinguishes rapid defensive extension from slower prey-capture probing. The forward extension and authored delivery interval in this asset are informed by that description, **not fitted to its specimen trajectories**. The linked supplementary demonstration is *Leiurus quinquestriatus*, not an emperor scorpion. [2](https://besjournals.onlinelibrary.wiley.com/doi/pdfdirect/10.1111/1365-2435.12855)
- **Telheiro, A., Coelho, P. & van der Meijden, A. (2021).** “The effect of change in mass distribution due to defensive posture on gait in fat-tailed scorpions.” *Journal of Comparative Physiology A* 207, 117–125. DOI: `10.1007/s00359-021-01467-5`. The abstract reports posture-dependent duty-factor and phase changes. **The studied species is *Androctonus australis*, not *P. imperator*.** It is contextual evidence, not the source of species-specific gait data for this reconstruction. [4](https://link.springer.com/article/10.1007/s00359-021-01467-5)
- **London Zoo — Emperor scorpion.** Species context, large claws, dark exoskeleton, tactile hairs, and a greater reliance on pincers than on stinging. [9](https://www.londonzoo.org/whats-here/animals/emperor-scorpion)
- **Scorpion anatomy overview.** Cross-check for eight walking legs, grasping chelae, metasoma and telson terminology. Some general pet-care pages incorrectly say “four legs”; the model uses **four pairs**. [9](https://en.wikipedia.org/wiki/Scorpion)

## What is implemented versus what is inferred

| Feature | Implementation | Limitation |
|---|---|---|
| Walking legs | Eight legs, seven articulated podomeres per leg, paired terminal claws | Segment proportions are estimated, not specimen measurements |
| Pedipalps | Two arms; manus/fixed finger and one hinged movable finger per chela | Joint ranges and grasp timing are artist-authored |
| Mesosoma | Seven discrete overlapping tergites, lateral membrane, ventral sternites | Fine surface morphology and soft-tissue mechanics are simplified |
| Metasoma | Five linked rigid segments with modeled carinae | Joint limits are not experimentally measured |
| Telson | Separate venom vesicle plus curved dark aculeus | No venom-fluid or puncture simulation |
| Sensory features | Ocelli, chelicerae, pectines, tapered setae | Exact setal maps and pectinal counts not validated |
| Surface | Mesh granules plus original procedural normal/roughness textures | Not photographic texture scans |
| Walk | Two-bone IK; 1.8 s cycle; 68% stance duty; overlapping leg contacts | Duty, offsets, stride and lift are authored parameters, not measured *P. imperator* data |
| Root motion | Stance contact points remain fixed while the root advances | Uniform flat ground; no collisions or terrain adaptation |
| Defensive sting | Load, forward overhead delivery, slower recovery | Not frame-matched to recorded footage; no external target interaction |
| UV mode | Illustrative blue-green emissive cuticle | Not a spectral, wavelength-dependent fluorescence simulation; not exported |

## Suggested next validation steps

1. Obtain calibrated dorsal, lateral, ventral, and macro photographs of the **same identified adult specimen**, with reproduction rights.
2. Measure appendage lengths, tergite outlines, chelal dentition, pectinal tooth counts and telson proportions.
3. Obtain multi-view footage of normal walking and defensive responses recorded without harmful handling; record frame rate, scale, and specimen identification.
4. Track foot contacts and joint landmarks and replace authored motion curves with measured trajectories.
5. Have a scorpion taxonomist or comparative biomechanist review the resulting anatomy and motion before making an accuracy claim.

## Abdomen and attack revision

The later body revision also inspected an adult side photograph from the emperor-scorpion stock gallery and a dorsal photograph titled “Emperor Scorpion (*Pandinus imperator*), view from above.” The latter helped distinguish a continuous dorsal envelope with thin plate seams from the earlier exaggerated rounded segments. These photographs are visual references, not calibrated specimen measurements. The stock identification is not independently verified. [1](https://www.gettyimages.fr/photos/pandinus-imperator) [3](https://www.mediastorehouse.com/uig/animals/black/emperor-scorpion-pandinus-imperator-view-9485357.html)

VAPAGuide's morphology description and dorsal/ventral diagrams were used to cross-check the seven tergites, five metasomal segments, separate telson and ventral organization. [4](https://www.vapaguide.info/page/24)

### Revised implementation

- The mesosoma consists of seven **thin U-shaped dorsal shells**, not seven complete rounded tubes. Their collective outline comes from one continuous, flattened abdominal envelope. Each shell has a modeled inner face and thickness, a narrow overlap lip, curved transverse seams, and marginal cuticle detail. Separate pleura and sternites form the lower volume.
- Dedicated isotropic cuticle normal and roughness maps avoid stretching a single texture along the short plate segments. The carapace/head geometry and its original material are unchanged.
- Pincer animation is a target-driven grasp: a support stance, anticipation, forward/inward reach, slightly staggered closures, a held lift/retraction, release, and stance reset. The fixed finger stays part of the manus. The seven-podomere legs compensate for the **full** body transform rather than only its translation.
- The stinger trajectory is authored in space. A bounded rigid-link solve places the aculeus at that target, orients the needle down/forward, and adds dorsal-clearance constraints. Delivery, withdrawal and the higher recovery path are separate phases. Segment lengths do not scale.
- The simulated defensive delivery runs roughly from 0.76 to 1.075 seconds of a 3.0-second clip. This is an authoring decision informed by the existing strike literature, **not a fitted measurement of a real individual's strike**. The 3.2-second pincer clip and 65 ms left/right offset are also authored values.
- Automated tests check geometry, full-cycle stance contacts, rigid segment lengths, target contact, needle direction, shaft clearance by raycasting the actual torso meshes, loop closure, and deterministic scrubbing. They do not certify species-specific biological accuracy, all possible mesh-to-mesh collisions, or taxonomic sensory-organ placement.

The original limitations about uncalibrated proportions, inaccessible frame-by-frame reference footage, and lack of expert validation remain in force.

## Live object controller — current revision

The prior, broad prescribed stinger sweep is replaced by a **directed contact demonstration**. A visible inert object defines the intended contact, and the actor follows it within an explicit reachable workspace. This does not imply that a wild scorpion continuously follows a digital control point or that the implementation reproduces all defensive and feeding behavior.

### Additional biomechanical source

**Van der Meijden, A. & Kleinteich, T. (2017).** “A biomechanical view on stinger diversity in scorpions.” *Journal of Anatomy* 230, 497–509. DOI `10.1111/joa.12582` (first published 28 December 2016). The introduction describes the separately actuated telson joint and its proximal musculature, and distinguishes slow, controlled prey stinging after chelal capture from rapid defensive projection. It also notes that in an observed defensive event the vesicle may contact first before aculeus engagement; that observation is **not** a claim that all species or all strikes use a bulb-first contact. [2](https://onlinelibrary.wiley.com/doi/full/10.1111/joa.12582)

The current model uses that distinction to avoid presenting an exaggerated looping sweep as the universal action of a scorpion. The new target mode demonstrates placement, a short shaft advance coupled with telson rotation, and aculeus withdrawal. It does **not** reproduce the paper's experimental loading data, an individual's observed trajectory, venom delivery, tissue penetration mechanics, or a complete capture-and-feeding sequence.

### Implemented contact mechanics

- **Two pincer contact points** are shared with the actual meshed fixed and movable denticles. Arm IK places their mid-frame around the object, and the dactyl angle is solved from the target diameter. It holds, releases, and only then withdraws. It does not close through an object or pull against a fixed controller while pretending to carry prey.
- A visual review found that positional accuracy alone could permit an overly folded wrist for a very close target. The revised solver chooses an elbow plane with conservative wrist, elbow and shoulder checks; infeasible poses are rejected. These are authoring constraints, **not experimentally measured joint ranges for this species**.
- **Tool-specific presets** reflect different usable workspaces: pincer objects sit farther forward than the stinger objects. Switching tools can update a known preset, but an arbitrary custom target is never moved to manufacture a hit.
- **The aculeus contact point and its local tip tangent** are used to orient and measure the sting. The terminal drive originally occupied 0.74–0.82 s of the authored 2.0 s take; the current faster revision halves those times, following a controlled placement phase. These times are artist-authored, not fitted to reference footage.
- A target is followed during aiming, then the closing/drive phase commits. Contact is measured against the **current object**, so moving it after commitment can produce a miss. A small movement can still result in a physical contact, with a nonzero entry-point offset; the interface does not conceal that error.
- The default software tolerance is 0.012 authoring units (0.24 mm at the nominal export scale). That is a numerical scene-contact tolerance, **not biological accuracy or calibrated specimen precision**.
- Reach checks reject torso-overlapping targets, excessive wrist folds, unsafe cross-body grasps, and unsolved positions. They do not constitute a full contact-force, venom, soft-tissue, terrain or general mesh-collision simulation.

### Export scope

The application contains the live target solver and pointer/keyboard controller. glTF exports contain **baked transforms**, not the solver or Blender IK constraints. The main GLB includes front/left/right example targets with clip-controlled visibility and position. “Export this target take” includes the chosen object and a single reproducible attack. This distinction is exposed in both the interface and export metadata.

Photographic proportions, fine sensory placement and species-specific actuation remain subject to the limitations stated at the beginning of this record. No new reference-video frame tracking or expert biological validation is claimed.

## Body realism and faster action revision — current surface / timing

The controller and its accepted target-contact paths are retained. The present body revision refines the head and abdomen, and shortens both target-action timelines by a factor of two.

### Visual references and surface choices

An additional product photograph labelled *Pandinus imperator* was inspected for the low shield profile, ocular region, plate margins and contrast between polished dark cuticle and granular borders. Its species identification and specimen condition were not independently verified. Pale exposed membranes in such imagery were **not** treated as a calibrated adult coloration standard. [2](https://aoreefing.com/products/emperor-scorpion-pandinus-imperator)

The Life on White macro gallery was also revisited for the distinction between granular cuticle, polished fields, joint tissue and sparse sensory hairs. Returned unrelated dragonfly and lesser-brown-scorpion results were excluded. [3](https://www.lifeonwhite.com/-/galleries/invertebrates/arachnids/scorpions/emperor-scorpion)

The implementation has a low, thickness-bearing prosomal shield with a separate matte arthrodial core, a shaped anterior notch, integrated ocular relief and branching sulci. The median and lateral lenses are attached to the actual sculpted surface. The abdominal plates use the established articulated hierarchy with restrained surface irregularity, finer marginal granules, darker overlap lips and irregular pleural folds. These are authored morphological cues—not measured diagnostic characters or an expert-approved taxonomic sculpt.

The two new 1024-square regional texture sets contain **original procedural albedo, normal and roughness data**. They are mapped in anatomical coordinates, rather than repeating a stretched texture across each small plate. No reference photograph is embedded or presented as a scan. Body cuticle metalness is zero; lighting-dependent reflections are still a render, not a photographic or spectral validation.

### Faster timing without changing the contact solution

- Pincer take: **1.05 s**, with the scored grasp at **0.36 s**.
- Stinger take: **1.0 s**, with the scored contact at **0.41 s** and terminal drive from **0.37 to 0.41 s**.
- These values are exactly half the previous timing, requested for a snappier controller. They are not new biological measurements.
- Exported takes carry the shorter durations; this is not merely a viewer speed multiplier. Slow-motion controls remain available, and the walking cycle is unchanged.
- Contact-event evaluation still samples the actual needle/tooth positions even when a rendering frame skips across impact. The existing reach, joint-limit, commitment and moved-target/miss behavior remains active.

The broader limitations in this record still apply: no frame-tracked reference video, scan, force simulation or expert certification is claimed.
