# What Automodel connects to

You can make, check and export packs offline, without an account or a key. The window, the command and
the engine talk to each other on your computer only, over 127.0.0.1.

- **Updates.** The app looks at GitHub Releases when it starts and every hour. It downloads a new version
  when you click, never before.
- **Poly Haven.** Searching for its models, textures and skies, and importing them, uses its servers. Nothing is
  sent there until you or your agent asks for it.
- **Links** open in your browser when you follow them.
- **Your agents** are programs of your own: what they read from a pack goes wherever they send it. A
  model's script [can't reach the network or your files](contract-2/scripts.md#what-isnt-there).

Automodel has no language model and holds no keys. An agent works with it through
[the command](cli.md) or over MCP.
