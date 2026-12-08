import type { TeamContinentalSlot } from "./continental-slot-regulation";

export interface Team {
  readonly id: string;
  readonly name: string;
  readonly afaAffiliation?: "direct" | "indirect";
  readonly affiliationSourceUrl?: string;
  readonly groupName?: string;
  readonly averageIdentity?: string;
  /** Official competition numbering, when defined for this tournament edition. */
  readonly competitionNumber?: number;
  /** Slot held in a continental edition prepared from the slot sheet; `pending` = «Por definir». */
  readonly continentalSlot?: TeamContinentalSlot;
}
