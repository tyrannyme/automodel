# The website

`site/` is [automodel.tyranny.me](https://automodel.tyranny.me): static files in `site/public/`, served
by a Cloudflare Worker. There is nothing to build.

The page is a room drawn with WebGL 2. Pip stands in it, and you can pick the cat up. Without a graphics card, `steps.js`
shows pictures of the same room instead, and the page reads the same without any script.

| File                    | What it is                                                             |
| ----------------------- | ---------------------------------------------------------------------- |
| `thing.js`, `label.js`  | Pip: how the cat stands, and the facts pressed into its belly          |
| `room.js`, `stage.js`   | the room and its light                                                 |
| `hold.js`               | picking up, turning and throwing                                       |
| `art/v1/`, `art/v2/`    | the models, their soft shadows, and the pictures                       |
| `site/crown.ts`         | the script that gave Pip the crown, with the command shown on the page |

`art/` and `fonts/` are cached for a year: changed files go in a new folder, `art/v3/`. `stackable-cats.zip` is the first
version of the cats' pack. Older pages and programs link it, so it stays. After a change to the room, the cat
or its pose, [`site/stills.cjs`](../site/stills.cjs) draws the pictures again.

Look at it with any static server, or with `wrangler dev` from `site/`, which also applies
`_headers` and the 404 page.

`.github/workflows/site.yml` deploys it when `site/` changes on `main`. That needs the
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets; without them, as in a fork, the
workflow does nothing. To deploy by hand, from a machine where
[Wrangler](https://developers.cloudflare.com/workers/wrangler/) is signed in:

```sh
cd site && wrangler deploy
```
