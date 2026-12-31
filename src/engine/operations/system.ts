import { z } from "zod";
import { operation } from "../operation.ts";
import { changeSetting } from "../settings.ts";
import { shortJob } from "./packs.ts";

const perPage = 30;

export const systemOperations = [
  operation({
    name: "get_job",
    summary: "Wait for a job, and get what its call would have returned",
    description:
      "Get the result of a call that came back as a running job, waiting up to 45 seconds for it. waitSeconds: 0 says at once how far it is. Results are kept for a day.",
    kind: "read",
    listed: true,
    cli: { path: "job wait", positional: ["jobId"] },
    input: z.object({
      jobId: z.string(),
      waitSeconds: z.number().int().min(0).max(45).default(45),
    }),
    run: async ({ jobId, waitSeconds }, { services }) => ({
      data: undefined,
      job: await services.jobs.wait(jobId, waitSeconds * 1000),
    }),
  }),
  operation({
    name: "job_state",
    summary: "See at once how far a job is, or its result if it has ended",
    description:
      "See how a job stands, without waiting: how far it is while it runs, or the result its call would have returned. get_job waits for it to end.",
    kind: "read",
    cli: { path: "job show", positional: ["jobId"] },
    input: z.object({ jobId: z.string() }),
    run: async ({ jobId }, { services }) => ({
      data: undefined,
      job: await services.jobs.wait(jobId, 0),
    }),
  }),
  operation({
    name: "list_jobs",
    summary: "List the last day's jobs, newest first",
    description: "List jobs of the last day, newest first, with their state and what they saved.",
    kind: "read",
    cli: { path: "job list", positional: ["packId"] },
    input: z.object({
      packId: z.string().uuid().optional(),
      state: z.enum(["queued", "running", "done", "failed", "cancelled", "interrupted"]).optional(),
      owner: z.string().optional(),
      page: z.number().int().min(1).default(1),
    }),
    run({ packId, state, owner, page }, { services }) {
      const jobs = services.jobs
        .list()
        .filter(
          (job) =>
            (!packId || job.packId === packId) &&
            (!state || job.state === state) &&
            (!owner || job.owner === owner),
        );
      return {
        data: {
          total: jobs.length,
          jobs: jobs.slice((page - 1) * perPage, page * perPage).map(shortJob),
          ...(jobs.length > page * perPage && { nextPage: page + 1 }),
        },
      };
    },
  }),
  operation({
    name: "cancel_job",
    summary: "Stop a job",
    description: "Stop a queued or running job. What it saved before stays.",
    kind: "write",
    cli: { path: "job cancel", positional: ["jobId"] },
    input: z.object({ jobId: z.string() }),
    targets: () => [],
    run: async ({ jobId }, { services }) => ({
      data: shortJob(await services.jobs.cancel(jobId)),
    }),
  }),
  operation({
    name: "settings",
    summary: "Read the person's settings: reviews, Blender workers, Flesh",
    description: "Read the person's settings. Only they change them, with `catkit settings set`.",
    kind: "read",
    cli: { path: "settings" },
    input: z.object({}),
    run: (_input, { services }) => ({ data: services.settings() }),
  }),
  operation({
    name: "change_setting",
    summary: "Change a setting, such as review.by or blender.workers",
    description: "Change one of the person's settings.",
    kind: "write",
    person: true,
    cli: { path: "settings set", positional: ["name", "value"] },
    input: z.object({
      name: z.string().describe("Such as review.by."),
      value: z.union([z.number(), z.string(), z.null()]).describe("The new value; null for none."),
    }),
    run: ({ name, value }, { services }) => ({
      data: changeSetting(services.userData, name, value),
    }),
  }),
];
