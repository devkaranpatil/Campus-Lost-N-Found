-- The three campus migrations were applied to the hosted project before their
-- revoke lines were added, and a migration is never re-run once applied. This
-- repeats those revokes so every database ends up the same. Running a revoke
-- twice is harmless, so a fresh local reset (which already applied them) is fine.
--
-- Postgres grants EXECUTE to PUBLIC on every new function, and a schema's
-- default privileges cannot remove that. Trigger functions still fire without
-- it: a trigger does not need the caller to hold EXECUTE.

revoke execute on function campus_private.areas_before_write() from public, anon, authenticated;
revoke execute on function campus_private.floor_label(int) from public, anon, authenticated;
revoke execute on function campus_private.place_label(text, int, uuid) from public, anon, authenticated;
revoke execute on function campus_private.items_before_write() from public, anon, authenticated;
revoke execute on function campus_private.areas_after_rename() from public, anon, authenticated;
revoke execute on function campus_private.place_legacy_items() from public, anon, authenticated;
