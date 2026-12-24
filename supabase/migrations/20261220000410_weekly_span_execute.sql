-- Step 10 follow-up: stored business-hours generation runs as the writing user.
-- The immutable, table-free weekly_span function needs EXECUTE for permitted
-- authenticated shopkeeper/admin writes; no anonymous access is added.
begin;

grant execute on function campus_private.weekly_span(
  smallint, boolean, time without time zone, time without time zone, boolean
) to authenticated;

commit;
