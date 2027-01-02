<p align="center"><img alt="Automodel. Make 3D models with your AI agent. Pip, a yellow toy cat, from the front and from below, where its belly lists its 16,644 triangles, 6 colours, file size, pack and license." src=".github/automodel-banner.png"></p>

<p align="center">
  <a href="https://github.com/tyrannyme/automodel/actions/workflows/ci.yml"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/ci/tyrannyme/automodel.svg?workflow=ci.yml&amp;branch=main&amp;variant=outline&amp;size=sm&amp;font=geist&amp;mode=dark"><img alt="CI status" src="https://shieldcn.dev/github/ci/tyrannyme/automodel.svg?workflow=ci.yml&amp;branch=main&amp;variant=outline&amp;size=sm&amp;font=geist&amp;mode=light"></picture></a>
  <a href="https://github.com/tyrannyme/automodel/releases"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/release/tyrannyme/automodel.svg?variant=outline&amp;size=sm&amp;font=geist&amp;mode=dark"><img alt="Latest release" src="https://shieldcn.dev/github/release/tyrannyme/automodel.svg?variant=outline&amp;size=sm&amp;font=geist&amp;mode=light"></picture></a>
  <a href="LICENSE"><picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/license-MIT.svg?variant=outline&amp;size=sm&amp;font=geist&amp;mode=dark"><img alt="MIT license" src="https://shieldcn.dev/badge/license-MIT.svg?variant=outline&amp;size=sm&amp;font=geist&amp;mode=light"></picture></a>
</p>

Automodel makes packs of 3D models for games. You say what you want, and the AI agent you already use builds it. Automodel gives you

- **a place to look** at every model and every version, and to point at what should change,
- **scenes** to put the models together, light them and take pictures,
- **a finished pack** with GLB and FBX files, previews and a license.

It's free and runs on your computer without an account or an internet connection. It has no AI of its own: you [connect your agent](#connect-your-agent).

[automodel.tyranny.me](https://automodel.tyranny.me)

![Pip, a yellow cat, in Automodel. The tail is outlined, and a note beside it says “Curl the tail a little more”.](.github/readme/review.webp)

## Install

| | Download | Needs |
|---|---|---|
| **Windows** | [Automodel-Setup.exe](https://github.com/tyrannyme/automodel/releases/latest/download/Automodel-Setup.exe), 13 MB | 64-bit Windows |
| **Linux** | [Automodel-x86_64.AppImage](https://github.com/tyrannyme/automodel/releases/latest/download/Automodel-x86_64.AppImage), 18 MB | 64-bit Intel or AMD, glibc 2.35 or newer, Vulkan or OpenGL |
| **Mac** | [Automodel-arm64.dmg](https://github.com/tyrannyme/automodel/releases/latest/download/Automodel-arm64.dmg), 22 MB | Apple silicon, macOS 15 or newer |

Nothing else has to be installed.

- **Windows** warns about an unknown publisher, because the setup isn't signed. Choose **More info**, then **Run anyway**.
- **Linux:** make the file executable and open it.
- **Mac:** drag Automodel to Applications and open it. When it says **Not Opened**, choose **Done**. Then open **System Settings → Privacy & Security** and click **Open Anyway**. You only do this once.

On Linux, `automodel` is ready once you’ve opened the app, and on Windows it’s ready in a new terminal after setup. On a Mac, [give it its short name](docs/cli.md#from-the-installed-app) first.

Automodel looks for a new version on GitHub and tells you. It downloads one only when you click.

## Connect your agent

Click **Connect an agent**, which is also under **Menu → Help**, and choose Claude Code, Codex or Cursor. Automodel copies what your agent needs and says where to paste it. Then ask:

> Make a wooden crate.

The crate appears in the window by itself. Click the part you want changed and write what's wrong. Your agent sees the spot you marked, makes a new version and answers beside your note.

Any other [MCP](https://modelcontextprotocol.io) client can run `automodel mcp`. An agent with a shell can use [the command](docs/cli.md) instead. It [comes with the app](docs/cli.md#from-the-installed-app).

Connect only agents you trust. They can change and delete packs, though a deleted pack leaves a backup in your library.

## Try it with the cats

1. [Download Stackable cats](https://automodel.tyranny.me/stackable-cats-2.zip), a pack of five models and a scene.
2. Drop the ZIP on Automodel's window.
3. Open the pack and choose **Scene**. Click a cat to move, turn or copy it.

![The five cats stacked in a scene. Skip, the blue one, is picked and has arrows to move it.](.github/readme/scene.webp)

Now give your agent something harder:

> Read the style and palette of Stackable cats, then look at Pip and Bean. Make a sixth cat. Use Pip for scale and Bean for the eyes. Give it a lilac coat and a tail that curls to the left.

> Put the new cat on Pop in Family portrait, frame all six and take a picture.

## Pick how to use it

| To | Use | Run |
|---|---|---|
| Look at models, mark changes and arrange scenes | The window | Automodel |
| Let an agent work on your packs | The MCP server | `automodel mcp` |
| Do the same from a terminal or a script | [The command](docs/cli.md) | `automodel` |

All three share one library, so you see an agent's work as it happens. It can also work while the window is closed.

Try the command in the folder where you downloaded the cats. Skip the first line if you already have them.

```sh
automodel pack restore stackable-cats-2.zip
automodel model inspect Pip --pack "Stackable cats" --view review --to pictures/
automodel scene capture "Family portrait" --pack "Stackable cats" --to pictures/
```

Your agent gets the same pictures to check its own work:

![Pip from an angle, the front, the side, the back and below, and once as small as a thumbnail.](.github/readme/five-sides.webp)

## What it does

- **Models are scripts.** Your agent writes a short TypeScript file, and [Flesh](https://github.com/tyrannyme/flesh) builds the model from it. A change is a few edited lines. What models share, such as a paw or a plank, goes in a [module](guide/flesh.md#sharing-code). A script can't reach your files or the network.
- **Every version stays.** Compare two, or go back to an older one. What you or an agent removes can be put back.
- **Faults show up early.** Automodel checks every model for flickering faces, floating parts, surfaces that are inside out and too many triangles.
- **You decide who approves.** Agents review models themselves, or wait for you. Choose it in **Settings**.
- **Bring your own models.** Import GLB, FBX and VOX files, or free models and skies from [Poly Haven](https://polyhaven.com).
- **Scenes are for pictures and for games.** Set the sun, the sky and the camera, and take a still with traced light. The scene goes into the pack as a GLB too.
- **A release is one ZIP.** It has each model as GLB and FBX, previews, the scene and the license. Nobody needs Automodel to use it.

Two things are optional. With [Godot](https://godotengine.org) 4.7 or a later 4, Automodel can check how a pack loads in a game. With [FFmpeg](https://ffmpeg.org), it can save films and pictures for a store page.

## Documentation

- [The `automodel` command](docs/cli.md)
- [The guide for agents](guide/start.md), which `automodel guide start` prints
- [Writing model scripts](guide/flesh.md)
- [What programs that call Automodel can rely on](docs/contract-2/README.md)

## Contributing and security

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup and checks. Please report suspected vulnerabilities privately through the process in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Made by [Tyranny](https://tyranny.me).
