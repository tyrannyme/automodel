/** What older packs keep about the Tripo tasks that made some of their versions. */

/** Names CatKit shows for Tripo's task types. */
const tripoTaskLabels: Record<string, string> = {
  text_to_model: "Text to 3D",
  image_to_model: "Image to 3D",
  multiview_to_model: "Multiview to 3D",
  texture_model: "Texture",
  convert_model: "Convert",
  highpoly_to_lowpoly: "Retopology",
  animate_rig: "Rig",
  animate_retarget: "Animation",
};

const formatCredits = (credits: number) =>
  `${Number.isInteger(credits) ? credits : credits.toFixed(2)} ${credits === 1 ? "credit" : "credits"}`;

/** What a revision remembers about the Tripo task that made it. */
export interface TripoProvenance {
  taskId: string;
  /** Tripo's task type, such as image_to_model or texture_model. */
  type: string;
  /** The generation or processing model version the task ran. */
  modelVersion?: string;
  /** What went in: prompt, the pack references and views, or the revision processed. */
  inputs: {
    prompt?: string;
    negativePrompt?: string;
    referenceIds?: string[];
    /** Which reference filled which view of a multiview task. */
    views?: Record<string, string>;
    /** The revision a post-processing task ran on, and the Tripo task it reused. */
    sourceRevisionId?: string;
    sourceTaskId?: string;
  };
  /** The task's options that differ from Tripo's defaults, for rerunning it. */
  options?: Record<string, string | number | boolean>;
  /** Credits Tripo reported charging; absent when it did not report them. */
  credits?: number;
  usd?: number;
  createdAt: string;
}

/** One line for the model's version panel: who made it, how and for what. */
export function tripoProvenanceSummary(tripo: TripoProvenance): string {
  return [
    "Tripo",
    tripoTaskLabels[tripo.type] ?? tripo.type,
    tripo.modelVersion,
    tripo.credits === undefined
      ? undefined
      : `${formatCredits(tripo.credits)} ($${(tripo.usd ?? tripo.credits * 0.01).toFixed(2)})`,
    `task ${tripo.taskId.slice(0, 8)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
