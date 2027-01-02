# Working together: claims, conflicts and jobs

Everyone on one library shares one engine: agents over MCP, agents in shells and the app. Jobs
take fair turns between them, and two jobs never write one model at the same time.

- `pack_status` shows what runs, who claimed what, open reviews and models whose module changed
  since they were built. Look before you pick work in a pack others use.
- Claim the models, scenes or modules you will work on for a while with `claim_take`, and a note. A claim lasts
  30 minutes and starts again each time you write to them. Let go with `claim_release` when you're
  done. A `claimed` error names the holder: pick other work, or ask the user.
- A `conflict` error means it changed since you read it. Read it again, and redo your change on the
  new version rather than forcing yours.
- A job goes on whether or not anyone waits. `job_wait` waits for it and returns what the call would
  have; `job_show` says at once how far it is, such as "2 of 7: Daymark"; `job_cancel` stops it and
  `job_list` finds one whose ID you lost. Results last a day.
- `interrupted` means Automodel stopped in the middle of a job: `saved` in it names what was kept, so
  check that before you run it again.
- If a call breaks off and you can't tell whether it went through, look in `job_list` before you
  repeat it. An MCP client can also add a `requestId` of its own, such as a random ID, to a call's
  input. Sent again within a day with the same ID and input, also after a reconnect, the call isn't
  done twice: it gets the first answer, or the job that still runs, marked `repeat: true`. A call
  that failed and saved nothing runs again.

## Many packs

A person's packs stand in projects, the same ones in all their Auto tools.

- A new pack goes into the project of the folder you work in. If the person says where it belongs, give `project` to `pack_create`.
- If the person says which project your folder belongs to, `project_set { name: "Harbour" }` keeps that for every pack
  made there later, in all their Auto tools.
- A project that is no longer wanted here is taken apart with `pack_sort` and `project: null`. `project_remove` deletes the
  name for all their Auto tools, so only do that when they ask for it.
- "These are all for Harbour" is one call, however many there are:
  `pack_sort { packs: ["Crates", "Barrels"], project: "Harbour" }`. Find them with `pack_list` first. A project that
  isn't there yet is made only with `newProject: true`, so look at the names in the error before you add it.
- Old copies of a pack belong behind it: `pack_sort { packs: ["Crates v1.0"], olderOf: "Crates" }`. `pack_list` shows
  the living one alone then, and work goes there. `older: true` lists the copies.
- Sort only what the person asked for or what you made. `pack_unsort` takes the last call back whole.

## The person in the app

The person sees the pack in the app while you work, and can leave a remark there: words, marks drawn on
the view, and the models they picked.

- `remark_show` shows one whole: the marked picture, what each mark points at down to the part of the
  model, and the camera they looked through. Look at the picture before you act on it.
- A mark's `box`, `from`, `to` and `at` are percentages of that picture, from its top left. `place` is the point in
  metres; in a scene, the one in `pointsAt` is in the model's own space, as its script has it.
- In `pointsAt`, the model they most likely mean is first, and so is the part in its `parts`. `piece` says which
  loose piece of that part it is, by the number that `pieces()` gives it in a script.
- `changed` says what is different now from what they saw. `remark_view` draws any version from exactly where
  they stood, also in the moment of an animation they stopped at, and with `close: true` only the marked
  part. Look before your change and after it: the two pictures can be laid side by side.
- Do what it asks, then `remark_answer` in a sentence or two: what you changed, or what you need to know.
  The person sees your answer beside their marks, and can reply. Then the remark waits for you again, with
  their words last in `answers`. `done: true` settles what needs no look from them.
- When you have shown something and wait for their opinion, call `remark_wait` instead of ending
  your turn. It comes back within 45 seconds: call it again while it is empty and you still want to wait.
  In a shell, `automodel remark wait` waits until there is one.
