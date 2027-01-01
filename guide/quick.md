# Automodel • Make a model and see it

Choose a pack with pack_list {} or create one with pack_create { name: "Market" }.
Already have a GLB? Import it directly. The result includes checks and a picture.
    model_import { pack: "Market", files: ["Lamp.glb"] }
To try a built-in sample, use samples: ["lantern"] instead of files. Use the returned name.

For a new design, read guide { topic: "start" } and guide { topic: "flesh" } before scripting.
    model_plan { pack: "Market", models: [{ name: "Lamp", brief: "A brass street lamp" }] }
    model_build { pack: "Market", models: [{ model: "Lamp", code: "@lamp.ts" }] }

The person can point at things in the app and write to you. Do what waits, then answer.
    remark_list { pack: "Market" }
    call_tool { name: "remark_show", input: { remark: "ID" } }

To ship a subset, copy those models into a new pack before review. Keep the source intact.
    pack_create { name: "Lights" }
    call_tool { name: "pack_copy", input: { from: "Market", models: ["Lamp"], pack: "Lights" } }
Use the chosen pack throughout. Here the release is for Market.
    scene_arrange { pack: "Market", add: [{ model: "Lamp" }] }
    scene_capture { pack: "Market" }
    review_start { pack: "Market", models: ["Lamp"] }
Inspect the images, checks and brief. Give revise with specific defects or ready only if
you would ship it. The review ID selects the pack. Replace ID and VERDICT below.
    review_submit { review: "ID", verdicts: [{ item: "Lamp", verdict: "VERDICT" }] }

Run pack_check { pack: "Market" }. Check the scene and use pack_edit to set the agreed licence.
Every deliverable must be ready. Only scenery gets role "scene-support". A draft (wip: true)
doesn't count as a release. Resolve each blocker, then pack_release { pack: "Market" }.

See guide { topic: "list" } for all topics, including review and releases.
Use find_tools { query: "pack_copy" } for inputs and call_tool for unlisted tools.
