export type LogType =
  | "meal"
  | "treat"
  | "stool"
  | "ingestion"
  | "behavior"
  | "symptom";

export interface LogEntry {
  id: string;
  event_type: LogType;
  event_at: string;
  food_name: string | null;
  product_brand: string | null;
  product_photo_path: string | null;
  amount: number | null;
  amount_unit: string | null;
  accessories: string | null;
  stool_consistency: string | null;
  stool_color: string | null;
  symptom_severity: number | null;
  description: string | null;
  notes: string | null;
}
