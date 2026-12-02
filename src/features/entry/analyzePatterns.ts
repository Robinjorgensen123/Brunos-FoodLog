import type { LogEntry, LogType } from "../../interface/interface";

export interface PatternRow {
  key: string;
  label: string;
  type: string;
  occurrences: number;
  followed: number;
  followedRate: number;
  comparisonOccurrences: number;
  comparisonFollowed: number;
  comparisonRate: number | null;
  difference: number | null;
  status: string;
  hasSignal: boolean;
}

interface Exposure {
  key: string;
  label: string;
  type: string;
  category: string;
  followed: boolean;
}

const patternEventTypes: LogType[] = [
  "meal",
  "treat",
  "ingestion",
  "behavior",
];
const minimumObservations = 3;
const signalDifference = 20;
const symptomWindowMs = 48 * 60 * 60 * 1000;

export const isDigestiveIssue = (log: LogEntry) =>
  log.event_type === "symptom" ||
  (log.event_type === "stool" &&
    (isFlaggedConsistency(log.stool_consistency) ||
      log.stool_color === "Röd" ||
      log.stool_color === "Svart" ||
      log.stool_color === "Annat"));

export const findPotentialPatterns = (
  logs: LogEntry[],
  digestiveIssues: LogEntry[],
): PatternRow[] => {
  const observations: Exposure[] = logs.flatMap((log) => {
    if (!patternEventTypes.includes(log.event_type)) return [];
    const eventTime = new Date(log.event_at).getTime();

    return getExposures(log).map((exposure) => {
      const key = `${exposure.category}:${normalizeLabel(exposure.label)}`;
      const followed = digestiveIssues.some((issue) => {
        const issueTime = new Date(issue.event_at).getTime();
        return issueTime >= eventTime && issueTime <= eventTime + symptomWindowMs;
      });

      return { ...exposure, key, followed };
    });
  });

  const groups = new Map<
    string,
    {
      key: string;
      label: string;
      type: string;
      category: string;
      followed: number;
      occurrences: number;
    }
  >();

  observations.forEach((observation) => {
    const previous = groups.get(observation.key);
    groups.set(observation.key, {
      ...observation,
      followed: (previous?.followed ?? 0) + Number(observation.followed),
      occurrences: (previous?.occurrences ?? 0) + 1,
    });
  });

  return Array.from(groups.values())
    .map((group) => {
      const comparison = observations.filter(
        (observation) =>
          observation.category === group.category &&
          observation.key !== group.key,
      );
      const comparisonFollowed = comparison.filter(
        (observation) => observation.followed,
      ).length;
      const followedRate = Math.round(
        (group.followed / group.occurrences) * 100,
      );
      const comparisonRate = comparison.length
        ? Math.round((comparisonFollowed / comparison.length) * 100)
        : null;
      const difference =
        comparisonRate === null ? null : followedRate - comparisonRate;
      const enoughData =
        group.occurrences >= minimumObservations &&
        comparison.length >= minimumObservations;
      const comparativeSignal =
        enoughData &&
        difference !== null &&
        difference >= signalDifference &&
        group.followed >= 2;
      const repeatedSignal =
        group.occurrences >= minimumObservations &&
        group.followed >= 2 &&
        followedRate >= 60;
      const hasSignal = enoughData ? comparativeSignal : repeatedSignal;

      return {
        key: group.key,
        label: group.label,
        type: group.type,
        occurrences: group.occurrences,
        followed: group.followed,
        followedRate,
        comparisonOccurrences: comparison.length,
        comparisonFollowed,
        comparisonRate,
        difference,
        status: hasSignal
          ? enoughData
            ? "Möjligt samband"
            : "Preliminärt samband"
          : enoughData
            ? difference !== null && difference <= -signalDifference
              ? "Mindre ofta än övriga"
              : "Liknar jämförelsen"
            : "För få loggar",
        hasSignal,
      };
    })
    .sort((first, second) => {
      if (first.hasSignal !== second.hasSignal) {
        return first.hasSignal ? -1 : 1;
      }
      return (
        (second.difference ?? -101) - (first.difference ?? -101) ||
        second.occurrences - first.occurrences
      );
    });
};

const getExposures = (log: LogEntry) => {
  if (log.event_type === "meal") {
    const food = log.food_name?.trim();
    const accessories =
      log.accessories
        ?.split(/[,;\n]+/)
        .map((item) => item.trim())
        .filter(Boolean) ?? [];

    return [
      ...(food ? [{ label: food, type: "Mat", category: "meal" }] : []),
      ...accessories.map((label) => ({
        label,
        type: "Tillbehör/medicin",
        category: "accessory",
      })),
    ];
  }

  const label = log.description?.trim();
  if (!label) return [];

  const type =
    log.event_type === "treat"
      ? "Godis/ben"
      : log.event_type === "ingestion"
        ? "Intag ute"
        : "Beteende";
  return [{ label, type, category: log.event_type }];
};

const normalizeLabel = (label: string) =>
  label.trim().replace(/\s+/g, " ").toLocaleLowerCase("sv");

export const isFlaggedConsistency = (consistency: string | null) =>
  consistency === "Lös" ||
  consistency === "Vattnig" ||
  consistency === "Hård" ||
  consistency === "Slem" ||
  consistency === "Annat";
