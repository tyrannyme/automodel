import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
  answerRemark,
  markRead,
  packRemarks,
  readRemark,
  remarkPicture,
} from "../../main/remarks.ts";
import { getPack, listPacks } from "../../main/store.ts";
import type { Remark } from "../../shared/remarks.ts";
import { operation } from "../operation.ts";
import { tellStudio } from "../renderer.ts";

const packId = z.string().uuid();
const remarkId = z.string().min(4).describe("Its ID, or the start of it.");
const perPage = 20;
const pollMs = 400;

/** A remark in a list: enough to choose by. read_remark has the rest. */
const brief = (
  pack: string,
  { id, state, createdAt, text, view, marks, picks, answers }: Remark,
) => ({
  remarkId: id,
  pack,
  state,
  at: createdAt,
  text: text.length > 300 ? `${text.slice(0, 299)}…` : text,
  ...(view && { about: view.kind === "scene" ? view.scene : view.model }),
  ...(marks.length && { marks: marks.length }),
  ...(picks.length && { picked: picks.length }),
  ...(answers.length && { answers: answers.length }),
});

function waiting(only: string | undefined, states: readonly string[]) {
  const packs = only ? [getPack(only)] : listPacks();
  return packs
    .flatMap(({ id, name }) =>
      packRemarks(id)
        .filter(({ state }) => states.includes(state))
        .map((remark) => brief(name, remark)),
    )
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** What any call on a pack says while the person waits for an answer there. */
export function remarksWaiting(id: string): string | undefined {
  const count = packRemarks(id).filter(({ state }) => state === "waiting").length;
  return count
    ? `The person left ${count === 1 ? "a remark" : `${count} remarks`} on this pack: list_remarks { packId: "${id}" }.`
    : undefined;
}

export const remarkOperations = [
  operation({
    name: "list_remarks",
    summary: "List what the person said about a pack in the app",
    description: "What the person said in the app and waits for you. read_remark shows one whole.",
    kind: "read",
    listed: true,
    cli: { path: "remark list", positional: ["packId"] },
    input: z.object({
      packId: packId.optional(),
      state: z.enum(["waiting", "answered", "done", "all"]).default("waiting"),
      page: z.number().int().min(1).default(1),
    }),
    run({ packId, state, page }) {
      const found = waiting(packId, state === "all" ? ["waiting", "answered", "done"] : [state]);
      return {
        data: {
          total: found.length,
          remarks: found.slice((page - 1) * perPage, page * perPage),
          ...(found.length > page * perPage && { nextPage: page + 1 }),
        },
      };
    },
  }),
  operation({
    name: "wait_for_remark",
    summary: "Wait until the person says something in the app",
    description:
      "Wait up to 45 seconds for a remark that nobody read yet, and list it. Comes back empty when none came: call it again to go on waiting.",
    kind: "read",
    cli: { path: "remark wait", positional: ["packId"] },
    input: z.object({
      packId: packId.optional(),
      waitSeconds: z.number().int().min(0).max(45).default(45),
    }),
    async run({ packId, waitSeconds }, { signal }) {
      const end = Date.now() + waitSeconds * 1000;
      const unread = () => {
        const packs = packId ? [getPack(packId)] : listPacks();
        return packs.flatMap(({ id, name }) =>
          packRemarks(id)
            .filter(({ state, readBy }) => state === "waiting" && !readBy)
            .map((remark) => brief(name, remark)),
        );
      };
      let remarks = unread();
      while (!remarks.length && Date.now() < end) {
        await delay(Math.min(pollMs, Math.max(end - Date.now(), 0)), undefined, { signal });
        remarks = unread();
      }
      return { data: { remarks: remarks.slice(0, perPage) } };
    },
  }),
  operation({
    name: "read_remark",
    summary: "Read one of the person's remarks, with the view they drew on",
    description:
      "Read a remark whole: its words, the marked picture, the model parts or scene copies under each mark, what was picked, and the answers so far. A scene view's camera brings the same view back with set_playground_camera.",
    kind: "read",
    cli: { path: "remark show", positional: ["remarkId"] },
    input: z.object({ packId, remarkId }),
    run({ packId, remarkId }, { owner, services }) {
      const {
        id,
        picture: _picture,
        readBy: _readBy,
        ...remark
      } = markRead(packId, readRemark(packId, remarkId).id, owner);
      void tellStudio(services.userData, packId, "read_remark").catch(() => undefined);
      const file = remarkPicture(packId, readRemark(packId, id));
      return {
        data: {
          remarkId: id,
          ...remark,
          ...(remark.marks.length && {
            positions: "percent of the picture's width and height, from its top left",
          }),
          next: `When it is dealt with, say what you did: answer_remark { packId: "${packId}", remarkId: "${id}" }.`,
        },
        ...(file && { images: [{ path: file }] }),
      };
    },
  }),
  operation({
    name: "answer_remark",
    summary: "Answer a remark of the person's in the app",
    description:
      "Answer a remark: what you changed, or what you need to know. The person sees it beside the remark. done settles it, for what needs no look from them.",
    kind: "write",
    annotations: { destructiveHint: false },
    cli: { path: "remark answer", positional: ["remarkId", "text"] },
    targets: () => [],
    input: z.object({
      packId,
      remarkId,
      text: z.string().trim().min(1).max(4000).describe("Short, in plain words."),
      done: z.boolean().default(false),
    }),
    run({ packId, remarkId, text, done }, { owner }) {
      const { id, state } = answerRemark(packId, remarkId, owner, text, done ? "done" : "answered");
      return { data: { remarkId: id, state } };
    },
  }),
];
