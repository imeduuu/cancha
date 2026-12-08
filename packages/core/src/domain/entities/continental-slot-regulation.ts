import type { ContinentalCup } from "./continental-plan";

/**
 * Evidence for a slot rule. `verified`: read in an official document (`reference` names the articles).
 * `provisional`: only a press or secondary source states it. A rule without evidence is «Por definir».
 */
export interface SlotEvidence {
  readonly status: "verified" | "provisional";
  readonly reference: string;
  readonly url: string;
}

/** Entry phase as the regulation names it; `preliminary` = «Fase Preliminar» without saying 1, 2 or 3. */
export type ContinentalEntryPhase = "groups" | "phase-3" | "phase-2" | "phase-1" | "preliminary";

export type SlotCountry =
  | "argentina" | "bolivia" | "brasil" | "chile" | "colombia"
  | "ecuador" | "paraguay" | "peru" | "uruguay" | "venezuela" | "conmebol";

export interface ContinentalSlot {
  readonly id: string;
  /** «Chile 1», «Argentina 3», «Campeón de la Libertadores 2026»… */
  readonly label: string;
  /** Short form for placeholder team names (40 characters at most), when the label is too long. */
  readonly shortLabel?: string;
  readonly cup: ContinentalCup;
  readonly country: SlotCountry;
  /** Plain-language route, e.g. «1.º de la tabla de la Liga de Primera 2026». */
  readonly route: string;
  readonly routeEvidence?: SlotEvidence;
  readonly phase?: ContinentalEntryPhase;
  readonly phaseEvidence?: SlotEvidence;
}

/** Allocation algorithms registered in core; one per national regulation actually read. */
export type CountryAllocationRule = "chile-anfp-2026" | "argentina-lpf-2026" | "brasil-cbf-2026";

export interface CountrySlotRegulation {
  readonly country: Exclude<SlotCountry, "conmebol">;
  readonly name: string;
  readonly slots: readonly ContinentalSlot[];
  /** Evidence for the number of Libertadores slots. */
  readonly libertadoresCountEvidence?: SlotEvidence;
  /** Undefined when the number of Sudamericana slots is not registered («Por definir»). */
  readonly sudamericanaCountEvidence?: SlotEvidence;
  readonly allocation?: CountryAllocationRule;
  /** Rules the country's regulation leaves open; shown as «Por definir». */
  readonly openQuestions?: readonly string[];
}

/** A club appearance in a source tournament (where a slot holder came from). */
export interface ContinentalSlotOrigin {
  readonly tournamentId: string;
  readonly teamId: string;
}

/**
 * Slot held by a participant of a continental edition (optional JSON v7 extension of `Team`).
 * `pending` marks a «Por definir» placeholder: it has no origin and no club yet.
 */
export interface TeamContinentalSlot {
  readonly slotId: string;
  readonly label: string;
  readonly country: SlotCountry;
  readonly phase?: ContinentalEntryPhase;
  readonly status: "verified" | "provisional" | "pending";
  readonly origin?: ContinentalSlotOrigin;
  /** Assigned by hand: the user's note and an optional HTTPS reference. */
  readonly manual?: { readonly note: string; readonly sourceUrl?: string; readonly at: string };
  /** Chile 4: single match recorded by hand (winner to the Libertadores, loser to the Sudamericana). */
  readonly match?: { readonly winner: ContinentalSlotOrigin; readonly loser: ContinentalSlotOrigin };
}

export interface ContinentalSlotRegulation {
  readonly edition: number;
  readonly qualifyingSeason: number;
  readonly countries: readonly CountrySlotRegulation[];
  /** Slots of the defending Libertadores and Sudamericana champions. */
  readonly defendingChampionSlots: readonly ContinentalSlot[];
  readonly distributionEvidence?: SlotEvidence;
  readonly openQuestions: readonly string[];
}
