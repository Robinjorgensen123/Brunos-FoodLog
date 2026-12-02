alter table public.dog_logs
  add column if not exists product_brand text,
  add column if not exists product_photo_path text;
