import { explicitGoalForPlan } from "./goalLinks.js";
import { hrefOf } from "./routes.js";
import "./goal-progress.css";

export default function GoalLinkMarker({plan,state}){
  const goal=explicitGoalForPlan(plan,state?.investments?.goals);
  if(!goal)return null;
  return <a className="s-link s-goal-link-marker" href={`${hrefOf("/metas/resumen")}#goal-summary-${goal.id}`}>Meta: {goal.name||"Meta sin nombre"} →</a>;
}
