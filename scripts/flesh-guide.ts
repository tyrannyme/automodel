// Writes the end of guide/flesh.md: Flesh's own guide, from the version in package.json. With --check it only
// compares. The program prints that page as it is, so the page on GitHub and the one in the app are the same.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const PAGE = "guide/flesh.md";
const FLESH = "node_modules/flesh";

const { version } = JSON.parse(readFileSync(`${FLESH}/package.json`, "utf8")) as {
  version: string;
};
const examples = readdirSync(`${FLESH}/examples`).flatMap((name) =>
  name.endsWith(".ts") ? [name.slice(0, -3)] : [],
);
let guide = readFileSync(`${FLESH}/docs/guide.md`, "utf8");
const title = guide.slice(0, guide.indexOf("\n") + 1);
for (const name of examples) {
  guide = guide.replaceAll(`flesh guide ${name}`, `guide { topic: "${name}" }`);
}
// Its links go to pages beside it, which are in Flesh's repository.
guide = guide.replace(
  /\]\(([\w-]+\.md)/g,
  `](https://github.com/tyrannyme/flesh/blob/v${version}/docs/$1`,
);

const page = readFileSync(PAGE, "utf8");
const at = page.indexOf(`\n${title}`);
const whole = `${at < 0 ? page : page.slice(0, at)}\n${guide}`;

if (!process.argv.includes("--check")) writeFileSync(PAGE, whole);
else if (page !== whole) {
  console.error(`${PAGE}: its end isn't Flesh ${version}'s guide. Run pnpm guide.`);
  process.exit(1);
}
