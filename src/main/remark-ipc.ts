import { app, ipcMain } from "electron";
import { connectEngine, engineByCommand } from "../engine/client.ts";
import { createReviews } from "../engine/reviews.ts";
import type { PersonReview } from "../shared/person-reviews.ts";
import { thePerson, type NewRemark, type RemarkState } from "../shared/remarks.ts";
import { addRemark, answerRemark, deleteRemark, packRemarks } from "./remarks.ts";

/** What the person says about a pack, and the reviews that wait for their yes or no. */
export function registerRemarkIpc(library: string) {
  ipcMain.handle("catkit:remarks", (_event, packId: string) => packRemarks(packId));
  ipcMain.handle(
    "catkit:add-remark",
    (_event, packId: string, remark: NewRemark, picture?: Uint8Array) =>
      addRemark(packId, remark, picture),
  );
  ipcMain.handle(
    "catkit:answer-remark",
    (_event, packId: string, id: string, text: string | undefined, state?: RemarkState) =>
      answerRemark(packId, id, thePerson, text, state),
  );
  ipcMain.handle("catkit:delete-remark", (_event, packId: string, id: string) =>
    deleteRemark(packId, id),
  );

  const reviews = createReviews(library);
  ipcMain.handle("catkit:person-reviews", (_event, packId: string): PersonReview[] =>
    reviews
      .list(packId)
      .filter(({ by }) => by === "person")
      .map(({ id, createdAt, owner, scope, mode, candidates, briefs, images }) => ({
        id,
        createdAt,
        owner,
        scope: scope ?? "",
        mode,
        models: candidates.map(({ modelId, measured }) => ({
          modelId,
          name: briefs.find((item) => item.id === modelId)?.name ?? "Model",
          sheet: images.find(
            (image) => image.modelId === modelId && image.path.endsWith("-review.png"),
          )?.path,
          measured,
        })),
      })),
  );
  ipcMain.handle(
    "catkit:decide-review",
    async (
      event,
      packId: string,
      reviewId: string,
      models: string[],
      defects: string[],
    ): Promise<void> => {
      const client = connectEngine(
        engineByCommand(
          { library, userData: app.getPath("userData") },
          process.env.CATKIT_APP_ROOT,
        ),
      );
      const reply = await client.call(
        { name: "approve_review", kind: "write" },
        {
          owner: "The person",
          cwd: process.cwd(),
          input: { reviewId, models, ...(defects.length && { defects }) },
        },
      );
      // The engine leaves telling the window to whoever asked. A refusal can change what waits too.
      event.sender.send("catkit:pack-changed", packId, "approve_review");
      if (!reply.ok)
        throw new Error([reply.error.message, reply.error.next].filter(Boolean).join(" "));
      if (!("result" in reply)) return;
      const { reviews: settled } = reply.result.data as {
        reviews: { superseded?: true; next?: string }[];
      };
      const refused = settled.find(({ superseded }) => superseded);
      if (refused || !settled.length)
        throw new Error(
          refused?.next ?? "This review was settled already, or its model has changed since.",
        );
    },
  );
}
