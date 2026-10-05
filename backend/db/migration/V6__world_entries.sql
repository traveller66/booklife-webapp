-- V6__world_entries.sql · Worldbuilding: the rules for what sits inside a world.
--
-- V1 made worlds and world_entries; nothing wrote to either before step 15,
-- so the entries table is reshaped here while it is empty everywhere. If a
-- database ever held an entry of the kind 'scene', this migration fails on
-- the new kind check instead of silently changing it. The rules live here,
-- not in code:
--   * An entry's parent is in the same world and the same account: parent_id
--     is referenced together with world_id and account_id. V1 only held the
--     account, so a parent could sit in another of the writer's worlds.
--     Deleting a parent still clears only parent_id: what was inside it moves
--     up to the top of the world.
--   * No loops: an entry can never end up inside itself, however far down.
--     A trigger walks up from the new parent before a move is written, with
--     the world's row locked so that two moves at once cannot cross.
--   * The kinds: 'scene' leaves (the manuscript has had scenes since V4, and
--     two meanings would confuse); faction, creature, object and language
--     join. 'location' is shown as "Place" on the site.
--   * The constraints the code translates get names that say what they hold.

ALTER TABLE world_entries RENAME CONSTRAINT world_entries_world_id_account_id_fkey TO world_entries_world_fkey;
ALTER TABLE world_entries RENAME CONSTRAINT world_entries_check TO world_entries_not_own_parent;

-- What the parent key points at.
ALTER TABLE world_entries ADD CONSTRAINT world_entries_id_world_account_key UNIQUE (id, world_id, account_id);

ALTER TABLE world_entries DROP CONSTRAINT world_entries_parent_id_account_id_fkey;
ALTER TABLE world_entries
  ADD CONSTRAINT world_entries_parent_fkey FOREIGN KEY (parent_id, world_id, account_id)
    REFERENCES world_entries (id, world_id, account_id) ON DELETE SET NULL (parent_id);

ALTER TABLE world_entries DROP CONSTRAINT world_entries_kind_check;
ALTER TABLE world_entries
  ADD CONSTRAINT world_entries_kind_check
    CHECK (kind IN ('location', 'landscape', 'culture', 'religion', 'history',
                    'faction', 'creature', 'object', 'language', 'map'));

-- ---------------------------------------------------------------- no loops
-- Only a move can make a loop: a new entry has nothing inside it yet, and an
-- entry inside itself directly is world_entries_not_own_parent's job.

CREATE FUNCTION world_entries_refuse_loops() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parent_id IS NULL OR NEW.parent_id = NEW.id OR NEW.parent_id IS NOT DISTINCT FROM OLD.parent_id THEN
    RETURN NEW;
  END IF;
  -- Moves inside one world wait for each other here, so each one walks a
  -- tree the other has finished changing.
  PERFORM 1 FROM worlds WHERE id = NEW.world_id FOR NO KEY UPDATE;
  IF EXISTS (
    WITH RECURSIVE above (id, parent_id) AS (
      SELECT e.id, e.parent_id FROM world_entries e WHERE e.id = NEW.parent_id
      UNION
      SELECT e.id, e.parent_id FROM world_entries e JOIN above a ON e.id = a.parent_id
    )
    SELECT 1 FROM above WHERE id = NEW.id
  ) THEN
    RAISE EXCEPTION 'An entry cannot sit inside itself.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'world_entries_no_loops';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER world_entries_no_loops
  BEFORE UPDATE OF parent_id ON world_entries
  FOR EACH ROW EXECUTE FUNCTION world_entries_refuse_loops();
