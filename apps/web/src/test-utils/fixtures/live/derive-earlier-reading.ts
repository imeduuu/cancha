/**
 * Derives an earlier reading of an ESPN sample: the real capture is the later version.
 * Matches after the cutoff lose their score and become scheduled, the promotion phases
 * have not been published yet, and the listed matches had a different kick-off (which the
 * later capture therefore shows as rescheduled). Derived, not captured: see README.md.
 */
type EspnSampleEvent = {
  id: string;
  date: string;
  competitions: {
    leg?: unknown;
    status: { type: { name: string; state: string; completed: boolean } };
    competitors: { score?: string }[];
  }[];
};

export interface EarlierReadingOptions {
  /** ISO instant: matches from here on were not played yet. */
  readonly cutoff: string;
  /** Event id → earlier kick-off (ISO, as ESPN publishes it). */
  readonly earlierKickoffs?: Readonly<Record<string, string>>;
}

export function deriveEarlierEspnReading<T extends { events: unknown[] }>(sample: T, options: EarlierReadingOptions): T {
  const copy = JSON.parse(JSON.stringify(sample)) as T;
  const cutoff = Date.parse(options.cutoff);
  copy.events = (copy.events as EspnSampleEvent[])
    .filter(event => event.competitions[0]?.leg === undefined)
    .map(event => {
      const earlier = options.earlierKickoffs?.[event.id];
      const played = Date.parse(event.date) < cutoff;
      return {
        ...event,
        ...(earlier ? { date: earlier } : {}),
        competitions: event.competitions.map(competition => played ? competition : {
          ...competition,
          status: { type: { name: "STATUS_SCHEDULED", state: "pre", completed: false } },
          competitors: competition.competitors.map(competitor => {
            const withoutScore = { ...competitor };
            delete withoutScore.score;
            return withoutScore;
          }),
        }),
      };
    });
  return copy;
}
