import type { LogEntry, LogType } from "../../interface/interface";

interface MealSample {
  day: number;
  food: string;
}

const mealSamples: MealSample[] = [
  { day: 25, food: "Kyckling" },
  { day: 23, food: "Torrfoder" },
  { day: 20, food: "Kyckling" },
  { day: 18, food: "Torrfoder" },
  { day: 15, food: "Kyckling" },
  { day: 13, food: "Torrfoder" },
  { day: 10, food: "Kyckling" },
  { day: 8, food: "Torrfoder" },
];

export const createMockDogLogs = (now: Date): LogEntry[] => {
  const meals = mealSamples.map((sample, index) =>
    createLog(`demo-meal-${index}`, "meal", sample.day, 8, {
      food_name: sample.food,
      amount: 120,
      amount_unit: "g",
      accessories: index % 2 === 0 ? "Probiotika" : null,
    }),
  );

  const symptomDays = [
    { day: 24, description: "Diarré", severity: 3 },
    { day: 22, description: "Kräkning", severity: 2 },
    { day: 19, description: "Nedsatt aptit", severity: 2 },
    { day: 14, description: "Diarré", severity: 4 },
  ];
  const symptoms = symptomDays.map((sample, index) =>
    createLog(`demo-symptom-${index}`, "symptom", sample.day, 13, {
      description: sample.description,
      symptom_severity: sample.severity,
    }),
  );

  const stools = [
    ...symptomDays.map((sample, index) =>
      createLog(`demo-loose-stool-${index}`, "stool", sample.day, 14, {
        stool_consistency: "Lös",
        stool_color: index === 3 ? "Gul" : "Brun",
      }),
    ),
    ...[27, 17, 11, 4].map((day, index) =>
      createLog(`demo-normal-stool-${index}`, "stool", day, 9, {
        stool_consistency: "Normal",
        stool_color: "Brun",
      }),
    ),
  ];

  return [...meals, ...symptoms, ...stools].sort(
    (first, second) =>
      new Date(second.event_at).getTime() -
      new Date(first.event_at).getTime(),
  );

  function createLog(
    id: string,
    eventType: LogType,
    daysAgo: number,
    hour: number,
    details: Partial<Omit<LogEntry, "id" | "event_type" | "event_at">>,
  ): LogEntry {
    const date = new Date(now);
    date.setDate(date.getDate() - daysAgo);
    date.setHours(hour, 0, 0, 0);

    return {
      id,
      event_type: eventType,
      event_at: date.toISOString(),
      food_name: null,
      product_brand: null,
      product_photo_path: null,
      amount: null,
      amount_unit: null,
      accessories: null,
      stool_consistency: null,
      stool_color: null,
      symptom_severity: null,
      description: null,
      notes: null,
      ...details,
    };
  }
};
