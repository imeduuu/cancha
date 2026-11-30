import {createContext,useContext} from "react";
import type {Tournament} from "@cancha/core/domain/entities/tournament";
import { toolNames } from "../copy";
export const ClubAssociationsNavigation=createContext<{universeId:string|null;open:(t?:Tournament,teamId?:string)=>void}|null>(null);
export function ClubAssociationsAccess({tournament,teamId}:{tournament?:Tournament;teamId?:string}){
  const navigation=useContext(ClubAssociationsNavigation);
  return navigation?<button type="button" className="small-action" onClick={()=>navigation.open(tournament,teamId)}>{toolNames.associations}</button>:null;
}
