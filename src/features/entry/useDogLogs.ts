import { useEffect, useState } from "react";
import type { LogEntry } from "../../interface/interface";
import { supabase } from "../../lib/supabase";

export const dogLogSelection =
  "id, event_type, event_at, food_name, product_brand, product_photo_path, amount, amount_unit, accessories, stool_consistency, stool_color, symptom_severity, description, notes";

export const useDogLogs = (
  dogId: string,
  lookbackDays: number | null = 90,
) => {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let isMounted = true;

    const loadLogs = async () => {
      setIsLoading(true);
      setLoadError(null);
      const since =
        lookbackDays === null
          ? null
          : new Date(
              Date.now() - lookbackDays * 24 * 60 * 60 * 1000,
            ).toISOString();

      try {
        const pageSize = 1000;
        const loadedLogs: LogEntry[] = [];
        let offset = 0;

        while (true) {
          const query = supabase
            .from("dog_logs")
            .select(dogLogSelection)
            .eq("dog_id", dogId);
          const filteredQuery = since
            ? query.gte("event_at", since)
            : query;
          const { data, error } = await filteredQuery
            .order("event_at", { ascending: false })
            .range(offset, offset + pageSize - 1);

          if (error) {
            throw new Error(error.message);
          }

          const page = data ?? [];
          loadedLogs.push(...page);
          if (page.length < pageSize) break;
          offset += pageSize;
        }

        if (isMounted) {
          setLogs(loadedLogs);
        }
      } catch (error: unknown) {
        if (isMounted) {
          setLoadError(
            error instanceof Error ? error.message : "Kunde inte läsa loggen.",
          );
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadLogs();
    return () => {
      isMounted = false;
    };
  }, [dogId, lookbackDays, retryCount]);

  const retry = () => setRetryCount((count) => count + 1);

  return { logs, setLogs, isLoading, loadError, retry };
};
