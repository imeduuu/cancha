import {lazy, useEffect} from "react";
import {useSessionDraft} from "../session-drafts";
import {DeferredPanel} from "./deferred-panel";
import type {PlanningCenterProps} from "./season-planning-center";
import {loadPlanSeason} from "../plan-season-module";
// The planning use cases load with the panel, so its synchronous review and confirmation always find them.
const Panel=lazy(()=>Promise.all([import("./season-planning-center"),loadPlanSeason()]).then(([m])=>({default:m.SeasonPlanningCenter})));
export function SeasonPlanningAccess(props:PlanningCenterProps & {contextKey?:string;openRequest?:number}){
 const [open,setOpen]=useSessionDraft(props.contextKey ?? "season-planning-open",false);
 useEffect(()=>{if(props.openRequest)setOpen(true)},[props.openRequest,setOpen]);
 return <><button type="button" className="small-action" aria-expanded={open} onClick={()=>setOpen(!open)}>Planificación de temporadas</button>{open && <DeferredPanel fallback={<p role="status">Cargando planificación…</p>}><Panel {...props}/></DeferredPanel>}</>;
}
