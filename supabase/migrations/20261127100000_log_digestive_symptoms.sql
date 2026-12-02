alter table public.dog_logs
  add column if not exists symptom_severity smallint
    check (symptom_severity is null or symptom_severity between 1 and 5);

alter table public.dog_logs
  drop constraint if exists dog_logs_event_type_check;

alter table public.dog_logs
  add constraint dog_logs_event_type_check
  check (
    event_type in (
      'meal',
      'treat',
      'stool',
      'ingestion',
      'behavior',
      'symptom'
    )
  );

alter table public.dog_logs
  drop constraint if exists dog_logs_check;

alter table public.dog_logs
  add constraint dog_logs_event_details_check
  check (
    (event_type = 'meal' and food_name is not null and amount is not null)
    or (event_type = 'treat' and description is not null and amount is not null)
    or (
      event_type = 'stool'
      and stool_consistency is not null
      and stool_color is not null
    )
    or (
      event_type in ('ingestion', 'behavior', 'symptom')
      and description is not null
    )
  );
