# Particle effects

Save named kinds and effects in one set. A set's own numbers are whole: times are ticks at 60 Hz, positions and sizes
millimetres, speeds mm/s, and fractions thousandths. What you say when you play or place an effect is as everywhere else:
metres, factors, and colours with `#`.

```sh
automodel effects save mist --kinds '{"puff":{"shape":"ball","colors":["AAAAAA","DDDDDD"],"life":[30,55],"radius":[25,125],"rise":600,"wind":1000,"fade":1000}}' --effects '{"steam":{"loop":60,"emit":[{"kind":"puff","every":4,"for":60,"speed":[300,600]}]}}'
automodel effects preview mist --effects steam --wind 0.5 0 0 --images frames
automodel scene arrange Yard --effects '[{"set":"mist","effect":"steam","position":[0,1,0]}]'
automodel review start --set mist --effects steam
```

`pack_show` lists the pack's sets. `effects_show` has the effects and kinds of one, and with `effect` the emitters of that effect;
its `next` goes on where a long list stops. `effects_save` replaces only the rows you name. Remove rows with
`remove: { effects: ["steam"] }`, or go back to an earlier version with `restore`. An effect that a scene uses stays in its set.

Kinds need `shape` (a lit `ball`, a tumbling `shard`, an unlit `glow`, a `streak` or a `ribbon`), 2–4 `colors` (hex without `#`, or `tint`),
`life` [min, max] and `radius` [start, end]. `grow` is linear, early or late. `vary` adjusts the radius, `fade` is the last fraction
of a life, in which it thins, `rise` accelerates up, `drag` cuts velocity each tick and `wind` adds drift. `stretch` sets a streak's length in ticks. A streak points
along its motion in the world, so sparks that inherit a fast mount's velocity all point the same way. Give them `motion: "own"` and they burst outward around it.
`becomes` names a successor. `leaves` gives a kind and `every`, the interval for new births along the way.

An effect has an `emit` list, and can have `loop` ticks and a `seed`. Each emitter needs `kind`. Set `at`, `for`, `every` and `count` for timing. Leave out `for` to burst once.
Set `offset`, `area` (half the sides of a box), `dir`, `spread` (degrees), `speed` [min, max] and `inherit` (the share of the mount's velocity). Use
`space: "local"` for a head that rides its mount, and keep a ribbon's knots in world space. Emit through the entire loop for a connected strip.

On a moving mount, births of one tick spread along the path it covered, so a fast bolt leaves a line and not a clump per tick. That needs `for` above 0. For separate puffs, such as footsteps, use bursts without `for`. A trail is as long as its life in ticks × speed / 60: 6 ticks is 6 m at 60 m/s and 62 m at 620 m/s.

Put `tint` in `colors` to choose a colour per placement, such as one for each side. It is white when nobody sets it, so check that too.

Use `effects_preview` with `mount: "moving"` for a trail or spray. For a fast mount give its `speed` in m/s instead: it flies straight, seen from beside it. `distance` is the camera's, in metres. The default suits the size, so step back to see a long trail. Check the dark and light strips and clips, `peak` counts, `coverage`, the fraction of pixels covered, and `bytes`. Try `plain` for hard edges and `skyFade` for players that cannot blend. Use `review_start` with `set` and `effects`, then `review_submit` with each effect's name as `item`, and `defects` for revise. Editing the set clears its verdicts.

In `scene_arrange`, `effects` replaces the list. Give each row a set, an effect and a `position` or `attached: { to: "<object ID>", spot: "socket_top" }`. To change one, send the others that you want to keep too: `scene_show { include: ["look"] }` has them. Removing an object also removes the effects attached to it.

## Starter set

`effects_save { set: "starter", starter: true }` copies eight effects into a set. Give it a new name to keep your own rows separate. `guide { topic: "effects", file: "examples/starter.fx.json" }` is their [table](examples/starter.fx.json).
Try energy_bolt, homing_trail and bow_spray moving, and the others still.

All of them have +Y up. The sizes are the `size` of a placement for a person, for a vehicle, and for something 100 m long. It goes up to 100 and doesn't change the timing.

| Effect         | Where its origin goes at size 1                                            | Sizes        |
| -------------- | -------------------------------------------------------------------------- | ------------ |
| `torch`        | The centre of a torch's cup, 15 cm across                                  | 1, 4, 40     |
| `fireball`     | 1 m above the ground, for a cloud of about 4 m                             | 0.4, 1.5, 20 |
| `homing_trail` | The moving tip, 21 cm across, +Z along its way                             | 0.5, 1.5, 10 |
| `energy_bolt`  | The moving head, 28 cm across, +Z along its way. `tint` is a side's colour | 0.5, 1.5, 10 |
| `hit_sparks`   | The point of contact on a target of a person's size                        | 1, 3, 30     |
| `block_dust`   | 30 cm above the base of a block of 1 m                                     | 0.5, 2.5, 30 |
| `bow_spray`    | Just ahead of the stem at the waterline of a hull 2 m wide, +Z forward     | 0.4, 1.3, 10 |
| `steam`        | The centre of a vent, 10 cm across                                         | 1, 3, 40     |

For `bow_spray`, drive the amount from the forward speed: 0 at rest, 0.5 at 4 m/s and 1 at 8 m/s or faster.

## Play a release in Godot 4

Copy the whole `effects/` folder anywhere in your project. Drag a set’s `.tscn` into your scene. Make it a child of the moving object or its socket, with +Y up and +Z forward. Trail points stay in the world. Set `fx.velocity` to the mount's velocity in world mm/s each frame: births spread along the path it gives, and a fast mount without it leaves clumps.

Toggle Playing off to stop emission and on to fire again, or call `fx.stop()` and `fx.start()`. Set Size and Amount in the Inspector or use `fx.size = 1500` for 150% size and `fx.amount = 500` for half the emission: in Godot these are thousandths. Size restarts a playing effect. Amount affects new births only.

Near the camera, particles shrink to a share of the picture's height in thousandths. Change `streak_width_limit` (25), `ribbon_width_limit` (70) and `body_width_limit` (500, for balls, glows and shards), or set 0 for no limit.
