-- 0.83 matched every unrelated pair in the labelled set (supabase/tests/matching).
-- 0.90 keeps 24 or 25 of the 25 true matches, whichever place and date boosts apply.
insert into campus_private.settings (key, value) values ('match_threshold', '0.90')
  on conflict (key) do update set value = excluded.value;
