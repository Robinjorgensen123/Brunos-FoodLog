import { useMemo, useState } from "react";
import type { LogEntry } from "../../interface/interface";
import {
  findPotentialPatterns,
  isFlaggedConsistency,
  isDigestiveIssue,
} from "./analyzePatterns";
import { createMockDogLogs } from "./mockDogLogs";
import { useDogLogs } from "./useDogLogs";
import "./statistics.css";

interface StatisticsProps {
  dogId: string;
}

interface CountRow {
  label: string;
  count: number;
  percentage: number;
}

interface SeasonSummaryRow {
  key: SeasonKey;
  label: string;
  years: number[];
  stoolCount: number;
  abnormalStoolCount: number;
  abnormalStoolPercentage: number | null;
  symptomCount: number;
}

const seasons = [
  { key: "winter", label: "Vinter" },
  { key: "spring", label: "Vår" },
  { key: "summer", label: "Sommar" },
  { key: "autumn", label: "Höst" },
] as const;

type SeasonKey = (typeof seasons)[number]["key"];

const pageStartedAt = new Date();

export const Statistics = ({ dogId }: StatisticsProps) => {
  const { logs, isLoading, loadError, retry } = useDogLogs(dogId, null);
  const [periodDays, setPeriodDays] = useState<30 | 90 | 365 | "all">(30);
  const [showExampleLogs, setShowExampleLogs] = useState(false);
  const visibleLogs = useMemo(
    () => (showExampleLogs ? createMockDogLogs(pageStartedAt) : logs),
    [logs, showExampleLogs],
  );
  const periodLogs = useMemo(() => {
    if (periodDays === "all") return visibleLogs;

    const threshold = pageStartedAt.getTime() - periodDays * 24 * 60 * 60 * 1000;
    return visibleLogs.filter(
      (log) => new Date(log.event_at).getTime() >= threshold,
    );
  }, [visibleLogs, periodDays]);
  const seasonSummary = useMemo(
    () => makeSeasonSummary(visibleLogs),
    [visibleLogs],
  );

  const stools = periodLogs.filter((log) => log.event_type === "stool");
  const looseStools = stools.filter((log) => isLooseStool(log.stool_consistency));
  const symptoms = periodLogs.filter((log) => log.event_type === "symptom");
  const digestiveIssues = periodLogs.filter(isDigestiveIssue);
  const consistencyRows = makeDistribution(
    stools.map((log) => log.stool_consistency),
    stools.length,
  );
  const colorRows = makeDistribution(
    stools.map((log) => log.stool_color),
    stools.length,
  );
  const patternRows = findPotentialPatterns(periodLogs, digestiveIssues)
    .filter((row) => row.occurrences >= 2)
    .slice(0, 5);
  const flaggedPatterns = patternRows.filter((row) => row.hasSignal);
  const maxConsistencyCount = Math.max(
    ...consistencyRows.map((row) => row.count),
    1,
  );

  return (
    <main className="statistics-page">
      <header className="statistics-heading">
        <div>
          <p className="entry-eyebrow">Överblick</p>
          <h1>Statistik</h1>
        </div>
        <div className="statistics-controls">
          <button
            type="button"
            className="statistics-example-toggle"
            aria-pressed={showExampleLogs}
            onClick={() => setShowExampleLogs((showing) => !showing)}
          >
            {showExampleLogs ? "Dölj exempeldata" : "Visa exempeldata"}
          </button>
          <label>
            Period
            <select
              value={periodDays}
              onChange={(event) => {
                const value = event.target.value;
                setPeriodDays(
                  value === "all"
                    ? "all"
                    : value === "365"
                      ? 365
                      : value === "90"
                        ? 90
                        : 30,
                );
              }}
            >
              <option value={30}>Senaste 30 dagarna</option>
              <option value={90}>Senaste 90 dagarna</option>
              <option value={365}>Senaste året</option>
              <option value="all">Alla loggar</option>
            </select>
          </label>
        </div>
      </header>

      {showExampleLogs && (
        <p className="statistics-preview" role="status">
          Exempeldata visas endast som förhandsvisning och sparas inte.
        </p>
      )}

      {!showExampleLogs && isLoading ? (
        <section className="statistics-panel">
          <p>Hämtar statistik...</p>
        </section>
      ) : !showExampleLogs && loadError ? (
        <section className="statistics-panel" role="alert">
          <p>Kunde inte hämta loggarna: {loadError}</p>
          <button type="button" onClick={retry}>
            Försök igen
          </button>
        </section>
      ) : periodLogs.length === 0 ? (
        <section className="statistics-panel">
          <h2>Inga loggar i perioden</h2>
          <p>
            Registrera bajs eller magbesvär i dagboken så börjar analysen byggas
            upp.
          </p>
        </section>
      ) : (
        <>
          <section className="statistics-summary" aria-label="Snabböversikt">
            <p>
              <strong>{stools.length}</strong> bajsloggar
            </p>
            <p>
              <strong>{looseStools.length}</strong> lösa eller vattniga
            </p>
            <p>
              <strong>{symptoms.length}</strong> loggade magbesvär
            </p>
          </section>

          {periodDays === "all" && (
            <section className="statistics-panel">
              <h2>Årstidsöversikt</h2>
              <p className="statistics-note">
                Datum från alla loggar grupperas efter svenska meteorologiska
                årstider: vinter (december–februari), vår (mars–maj), sommar
                (juni–augusti) och höst (september–november). December räknas
                till vintern som slutar året efter.
              </p>
              <div className="statistics-table-wrap">
                <table className="statistics-table">
                  <thead>
                    <tr>
                      <th scope="col">Årstid</th>
                      <th scope="col">År med data</th>
                      <th scope="col">Avvikande bajs</th>
                      <th scope="col">Magbesvär loggade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {seasonSummary.map((season) => (
                      <tr key={season.key}>
                        <th scope="row">{season.label}</th>
                        <td>{season.years.length ? season.years.join(", ") : "–"}</td>
                        <td>
                          {season.abnormalStoolPercentage === null
                            ? "Inga bajsloggar"
                            : `${season.abnormalStoolCount}/${season.stoolCount} (${season.abnormalStoolPercentage}%)`}
                        </td>
                        <td>{season.symptomCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="statistics-note">
                Andelen avvikande bajs räknas av alla bajsloggar för årstiden.
                För att se om ett mönster återkommer behövs loggar från samma
                årstid under flera år. Detta visar mönster, inte orsak.
              </p>
            </section>
          )}

          {flaggedPatterns.length > 0 && (
            <section className="statistics-auto-flag" role="status">
              <h2>Automatiskt flaggat möjligt samband</h2>
              <ul>
                {flaggedPatterns.map((row) => (
                  <li key={row.key}>
                    <strong>{row.label}</strong> ({row.type}): {row.followed}/
                    {row.occurrences} loggar följdes av magbesvär.{" "}
                    {row.comparisonOccurrences >= 3
                      ? `Jämförelsen är ${row.comparisonFollowed}/${row.comparisonOccurrences} efter andra loggar av samma typ.`
                      : "Preliminär signal – jämförelsegruppen är ännu liten."}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="statistics-panel">
            <h2>Avföring</h2>
            {stools.length ? (
              <>
                <div className="statistics-consistency-list">
                  {consistencyRows.map((row) => {
                    const flagged = isFlaggedConsistency(row.label);
                    return (
                      <div
                        className="statistics-consistency-row"
                        key={row.label}
                      >
                        <span className={flagged ? "is-flagged" : ""}>
                          {row.label}
                        </span>
                        <div className="statistics-bar">
                          <span
                            className={flagged ? "is-flagged" : ""}
                            style={{
                              width: `${(row.count / maxConsistencyCount) * 100}%`,
                            }}
                          />
                        </div>
                        <strong>
                          {row.count} <small>({row.percentage}%)</small>
                        </strong>
                      </div>
                    );
                  })}
                </div>
                <p className="statistics-colors">
                  <strong>Färg:</strong>{" "}
                  {colorRows.length
                    ? colorRows
                          .map(
                            (row) =>
                              `${row.label} ${row.count}${row.label === "Röd" || row.label === "Svart" || row.label === "Annat" ? " (!)" : ""}`,
                          )
                        .join(" · ")
                    : "Ingen färg registrerad"}
                </p>
              </>
            ) : (
              <p>Inga bajsloggar i perioden.</p>
            )}
            <p className="statistics-note">
              Lös, vattnig, hård, slemmig eller annan avvikande konsistens samt
              röd, svart eller annan avvikande färg räknas som avvikande. Det
              är inte en medicinsk bedömning.
            </p>
          </section>

          <section className="statistics-panel">
            <h2>Möjliga samband</h2>
            <p className="statistics-note">
              Händelser jämförs automatiskt mot magbesvär och lös/vattnig
              avföring som loggats inom 48 timmar.
            </p>
            {patternRows.length ? (
              <div className="statistics-table-wrap">
                <table className="statistics-table">
                  <thead>
                    <tr>
                      <th scope="col">Händelse</th>
                      <th scope="col">Följdes av magbesvär</th>
                      <th scope="col">Jämförelse</th>
                      <th scope="col">Tolkning</th>
                    </tr>
                  </thead>
                  <tbody>
                    {patternRows.map((row) => (
                      <tr
                        key={row.key}
                        className={row.hasSignal ? "has-signal" : ""}
                      >
                        <th scope="row">
                          <span>{row.label}</span>
                          <small>{row.type}</small>
                        </th>
                        <td>
                          {row.followed}/{row.occurrences} ({row.followedRate}%)
                        </td>
                        <td>
                          {row.comparisonRate === null
                            ? "Saknar jämförelse"
                            : `${row.comparisonFollowed}/${row.comparisonOccurrences} (${row.comparisonRate}%)${row.comparisonOccurrences < 3 ? " – litet underlag" : ""}`}
                        </td>
                        <td>{row.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>
                Inga återkommande händelser att jämföra ännu. Samma händelse
                behöver ha loggats minst två gånger.
              </p>
            )}
            <p className="statistics-note">
              Med minst 3 loggar i båda grupperna flaggas en jämförelse som
              skiljer minst 20 procentenheter. Utan tillräcklig jämförelse
              visas en preliminär signal när minst 2 av 3 upprepade loggar
              följs av magbesvär. Resultatet är en ledtråd, inte ett bevis på
              orsak.
            </p>
          </section>
        </>
      )}
    </main>
  );
};

const makeDistribution = (
  values: (string | null)[],
  total: number,
): CountRow[] => {
  const counts = new Map<string, number>();
  values.forEach((value) => {
    if (value) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  });

  return Array.from(counts.entries())
    .sort((first, second) => second[1] - first[1])
    .map(([label, count]) => ({
      label,
      count,
      percentage: total ? Math.round((count / total) * 100) : 0,
    }));
};

const makeSeasonSummary = (logs: LogEntry[]): SeasonSummaryRow[] =>
  seasons.map((season) => {
    const seasonLogs = logs.filter(
      (log) => getSeason(new Date(log.event_at)).key === season.key,
    );
    const stools = seasonLogs.filter((log) => log.event_type === "stool");
    const abnormalStools = stools.filter(isDigestiveIssue);
    const years = Array.from(
      new Set(seasonLogs.map((log) => getSeason(new Date(log.event_at)).year)),
    ).sort((first, second) => first - second);

    return {
      ...season,
      years,
      stoolCount: stools.length,
      abnormalStoolCount: abnormalStools.length,
      abnormalStoolPercentage: stools.length
        ? Math.round((abnormalStools.length / stools.length) * 100)
        : null,
      symptomCount: seasonLogs.filter((log) => log.event_type === "symptom")
        .length,
    };
  });

const getSeason = (date: Date): { key: SeasonKey; year: number } => {
  const month = date.getMonth();
  const key: SeasonKey =
    month === 11 || month <= 1
      ? "winter"
      : month <= 4
        ? "spring"
        : month <= 7
          ? "summer"
          : "autumn";

  return {
    key,
    year: month === 11 ? date.getFullYear() + 1 : date.getFullYear(),
  };
};

const isLooseStool = (consistency: string | null) =>
  consistency === "Lös" || consistency === "Vattnig";
