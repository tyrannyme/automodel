/** A model a person was asked to judge, as the window shows it. */
export interface ReviewedModel {
  modelId: string;
  name: string;
  /** Pack-relative path of its review sheet: the model from every side. */
  sheet?: string | undefined;
  /** What the automatic checks measured. */
  measured: string[];
}

/** A review that waits for a person's yes or no. */
export interface PersonReview {
  id: string;
  createdAt: string;
  /** The agent that asked. */
  owner: string;
  /** What it says changed, and where to look. */
  scope: string;
  mode: "ready" | "blockout";
  models: ReviewedModel[];
}
