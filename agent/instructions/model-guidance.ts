import { defineDynamic, defineInstructions } from "eve/instructions";
import { chatEngine, guidanceForFlesh } from "../../src/engine/lib/flesh-chat.ts";
import { guidanceForModel } from "../../src/engine/lib/instruction-guidance.ts";
import { selectedConductorModel } from "../../src/engine/lib/model-selection.ts";
import { selectedSkipReview } from "../../src/engine/lib/agent-roles.ts";

const skipReview = `The user skipped the independent reviewer in the agent setup to move fast. Don't request blockout reviews. Setting ready runs only CatKit's automatic checks, so check each returned preview against the brief yourself before setting it.`;

// Eve evaluates this before every model call and adds the text again only when it changes.
export default defineDynamic(() => {
  const guidance = guidanceForModel(selectedConductorModel());
  return defineInstructions({
    content: [
      chatEngine().engine === "flesh" ? guidanceForFlesh(guidance) : guidance,
      selectedSkipReview() && skipReview,
    ]
      .filter(Boolean)
      .join("\n\n"),
  });
});
