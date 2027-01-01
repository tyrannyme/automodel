# Agent guidance

Automodel is a desktop app where a person and their own agents make packs of 3D models. It has no AI of its own: agents
work through the command and MCP, and the window is where a person looks, arranges, marks and releases.

- `automodel/` is the program, in Blood: the command and the engine, and the window in `automodel/window`.
- `guide/` is what agents read, with their skills.
- `docs/contract-2/` and `docs/format-2/` say what callers can rely on and how packs are saved. `tests/contract-2/` holds
  the program to them.
- `site/` is the website.

Read `README.md` first, then only the page in `docs/` for what you are changing.

## Tooling

- [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the build and the checks. Run only the checks that your change can break.
- Run `pnpm install` if `node_modules` is missing. Use the installed tools and the `package.json` scripts; don't use `npx`,
  `pnpm dlx` or other commands that download and run packages.
- `pnpm check` looks at versions, formatting, lint and types. Format only the files you touched.
- Dependency versions are exact.
- `docs/contract-2/operations.json` is written by `pnpm contract-2` from `scripts/contract-2/`. Don't edit it.
- Text in the window, the guide and the docs is for any user: "you" or "the user", "they".
- Comments explain what the code can't say by itself, as it is now, not its history.

## Principles

- Nothing needs an account, key, login or paid provider. Making packs, importing models, arranging scenes, drawing and
  exporting all work offline.
- Don't add a gate, confirmation or limit that guards nothing.
- Nothing an agent does is irreversible: every change saves a version or can be undone.

## NEVER work around the kit

**Never edit, patch, override, rewrite or rebuild any part of Auto Blood or Autobody inside an app. Not in the code, not in the build script, not in a test, not "just for now". There are no small exceptions.**

Something is missing, wrong, awkward or slow? **Stop. Ask for it.** Say what the person wants to do, what's missing, and the smallest example. Work on something else until it arrives.

- **A workaround is a bug, even when it works.** It breaks with the next kit, it hides the fault from everyone who could fix it, and three other apps hit the same wall.
- **"It was only one line" is not a reason.** One line is the easiest thing to ask for.
- **Asking is not a delay or a failure. Hiding a workaround is.** Found one, yours or anyone's? Report it and take it out.
- **Only the app's own work belongs to the app:** what no other tool could ever want.

`tools/whole` checks this. A copy that fails it isn't handed to anyone.

## Design for big packs

Packs reach hundreds of models, dozens of modules and notes, scenes of 500 objects or more and a dozen agents at once. What
works on the sample pack can fail there:

- A tool that takes one model per call means hundreds of calls to sort or plan a pack.
- Every object of a large scene read whole is about 70K tokens, and an index resent with every read of one item fills the
  context before any work begins. Fixing one tool's output doesn't fix another that returns the same data; check them all.
- A job that carries every module of a pack, or a review that gets every reference, grows until it hits a limit.

So for any operation, window state or job you add or change:

- Ask what it grows with: models, versions, modules, scenes, objects, references, notes, captures, agents.
- Keep what goes into the agent's context bounded. Summarise past a size and let the agent filter or page for detail; never
  return a whole pack or scene.
- Give work the agent does across many items a bulk form, and keep its results short.
- Send a job or a review only what it needs, not everything that might help.
- Measure: run it on a pack with hundreds of items and look at the real output size and time.
- The engine refuses an answer over 100,000 characters, so a missed case costs one call instead of a flooded context.
- An MCP client's agent carries the description and schema of every listed operation in every request. List one only when
  most work needs it; agents find the others with `find_tools`, by their descriptions. Keep the schemas of the listed ones short.
- Change text that agents read (the guide, tool descriptions, skills) for a mistake you saw an agent make, and check with an
  agent that it no longer makes it.

## Running Automodel

- Give a build that you try a library of its own: `AUTOMODEL_USER_DATA=$PWD/.automodel-data`. Never point it at the installed
  app's data, which holds the person's real packs, unless they ask.
- `out/automodel-window --script FILE` plays a script without opening a window. [Building](automodel/build.md#the-window) has its words.
- Use a real graphics card for drawing, captures and any timing of them. Software renderers are far too slow, and their
  numbers mean nothing.
- Stop only the processes you started, by their number. Don't kill Automodel by name.

## Flesh

- [Flesh](https://github.com/tyrannyme/flesh) builds, checks, draws and converts models. Its guide and examples come from the dependency
  in `package.json`, at an exact version, and the helper that runs scripts [is built from it](automodel/vendor/SOURCE.md).
- Never edit `node_modules/flesh`: a fix goes to Flesh.
- When a script must do something Flesh can't, say what is missing. Don't work around it here.
