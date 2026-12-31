# What CatKit connects to

You can make, check and export packs offline, without an account or a key. The app, engine, Blender
and drawing page talk to each other on your computer, through local files, pipes and loopback
connections.

- **Updates.** The installed Windows app and a writable AppImage check GitHub Releases at
  startup and hourly. Choosing **Update** downloads the update from GitHub. ZIP installs,
  development builds and the standalone command skip these checks.
- **Assets.** Poly Haven searches, previews and imports use its API and file servers when
  requested. The optional reference library installer downloads from `catkit-library.tyranny.me`.
  The optional Blender generator installer downloads from `extensions.blender.org`.
- **External links** open in your browser when you follow them.
- **Your agents** are programs of your own: what they read from a pack goes wherever they send it.
  Blender scripts and other programs you run can make their own connections too.

CatKit has no language model and holds no keys. An agent works with it through
[the command](cli.md) or [MCP](mcp.md).
