# Automodel • Make a model and see it

Choose a pack with automodel pack list or create one with automodel pack create Market.
Already have a GLB? Import it directly. The result includes checks and a picture.
    automodel model import Lamp.glb --pack Market
To try a built-in sample, use --sample lantern instead of Lamp.glb. Use the returned name.

For a new design, read automodel guide start and automodel guide flesh before scripting.
    automodel model plan Lamp --brief "A brass street lamp" --pack Market
    automodel model build Lamp --code @lamp.ts --pack Market

The person can point at things in the app and write to you. Do what waits, then answer.
    automodel remark list Market
    automodel remark show ID
    automodel remark answer ID "The corner is round now."

To ship a subset, copy those models into a new pack before review. Keep the source intact.
    automodel pack create Lights
    automodel pack copy Market --models Lamp --pack Lights
Use the chosen pack throughout. Here the release is for Market.
    automodel scene arrange --pack Market --add '[{"model":"Lamp"}]'
    automodel scene capture --pack Market
    automodel review start Lamp --pack Market
Inspect the images, checks and brief. Give revise with specific defects or ready only if
you would ship it. The review ID selects the pack. Replace ID and VERDICT below.
    automodel review submit ID --verdicts '[{"item":"Lamp","verdict":"VERDICT"}]'

Run automodel pack check Market. Check the scene and set the agreed licence with pack edit.
Every deliverable must be ready. Only scenery gets --role scene-support. A draft (--wip)
doesn't count as a release. Resolve each blocker, then run automodel pack release Market.

See automodel guide list for all topics, including review and releases.
Use automodel COMMAND --help for flags and examples.
