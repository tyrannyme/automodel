import { defineDynamic, defineSkill } from "eve/skills";
import { fleshSkills } from "../../src/engine/lib/flesh-chat.ts";
import inspect from "../../src/engine/tools/blender_inspect_model.ts";
import query from "../../src/engine/tools/blender_query_model.ts";
import refine from "../../src/engine/tools/blender_refine_model.ts";
import packModule from "../../src/engine/tools/pack_module.ts";

const tools = {
  blender_refine_model: refine,
  blender_query_model: query,
  blender_inspect_model: inspect,
  pack_module: packModule,
};

/** The chat's skills when new models are made with Flesh; none with Blender, whose skills are the folders here. */
export default defineDynamic(() => {
  const skills = fleshSkills(tools as never);
  return (
    skills &&
    Object.fromEntries(Object.entries(skills).map(([name, skill]) => [name, defineSkill(skill)]))
  );
});
