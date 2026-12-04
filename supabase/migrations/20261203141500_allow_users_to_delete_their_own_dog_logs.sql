grant delete on table public.dog_logs to authenticated;

drop policy if exists "Users can delete their own dog logs" on public.dog_logs;
create policy "Users can delete their own dog logs"
  on public.dog_logs for delete
  to authenticated
  using (
    exists (
      select 1
      from public.dogs
      where dogs.id = dog_logs.dog_id
        and dogs.user_id = (select auth.uid())
    )
  );
