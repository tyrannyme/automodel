import { z } from "zod";

export const maxPackNotes = 24;

export const packNoteInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(1200),
});

export type PackNote = z.infer<typeof packNoteInputSchema> & { id: string; updatedAt: string };
