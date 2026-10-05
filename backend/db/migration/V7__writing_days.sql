-- V7__writing_days.sql · Goals: how many words the writer adds each day.
--
-- The writer's day is counted where the words are kept: Postgres already
-- counts a scene's words itself (V4's generated word_count), so a trigger
-- on scenes adds each save's gain to that day's row, and no code path that
-- writes a scene can forget to. The rules live here, not in code:
--   * Only words added count. A save that adds words adds the difference to
--     the day; a save that removes words, a deleted scene or a moved one
--     changes nothing. A new scene with words in it counts them all.
--   * The day is the writer's own: midnight to midnight in accounts.time_zone,
--     a name Postgres knows ('Europe/London', 'America/New_York'). The
--     website sends the browser's zone; until it has, the day is UTC's.
--   * One row per account and day (writing_days_account_day_key), so a save
--     is an upsert and two saves at once both count.
--   * The targets belong to the writer, not to a story: a daily and a weekly
--     number of words, each NULL until the writer sets it.
--   * History starts the day this runs: nothing is backfilled from the words
--     already in scenes, which were written on days nobody recorded.

ALTER TABLE accounts
  ADD COLUMN time_zone TEXT NOT NULL DEFAULT 'UTC'
    CONSTRAINT accounts_time_zone_check CHECK (char_length(time_zone) BETWEEN 1 AND 64),
  ADD COLUMN daily_word_target INTEGER
    CONSTRAINT accounts_daily_word_target_check CHECK (daily_word_target BETWEEN 1 AND 100000),
  ADD COLUMN weekly_word_target INTEGER
    CONSTRAINT accounts_weekly_word_target_check CHECK (weekly_word_target BETWEEN 1 AND 700000);

-- A CHECK cannot ask which zones exist, so a trigger does. AT TIME ZONE would
-- also take abbreviations and POSIX strings ('EST', 'UTC+5'); only a name
-- from the zone list gets in, so every day is computed the same way.
CREATE FUNCTION accounts_refuse_unknown_time_zones() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.time_zone) THEN
    RAISE EXCEPTION 'That is not the name of a time zone.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'accounts_time_zone_known';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER accounts_time_zone_known
  BEFORE INSERT OR UPDATE OF time_zone ON accounts
  FOR EACH ROW EXECUTE FUNCTION accounts_refuse_unknown_time_zones();

-- ------------------------------------------------------------ writing days

CREATE TABLE writing_days (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  -- The writer's local date, in the zone the account had when the words came.
  day         DATE        NOT NULL,
  words_added INTEGER     NOT NULL DEFAULT 0 CHECK (words_added >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT writing_days_account_day_key UNIQUE (account_id, day)
);

CREATE TRIGGER writing_days_set_updated_at
  BEFORE UPDATE ON writing_days
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- AFTER, so word_count is the one Postgres generated from the new body.
-- UPDATE OF body fires whenever a statement sets the body, changed or not;
-- an unchanged body adds nothing.
CREATE FUNCTION scenes_count_words_added() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  added INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    added := NEW.word_count;
  ELSE
    added := NEW.word_count - OLD.word_count;
  END IF;
  IF added > 0 THEN
    INSERT INTO writing_days (account_id, day, words_added)
    SELECT a.id, (now() AT TIME ZONE a.time_zone)::date, added
      FROM accounts a
     WHERE a.id = NEW.account_id
    ON CONFLICT ON CONSTRAINT writing_days_account_day_key
      DO UPDATE SET words_added = writing_days.words_added + EXCLUDED.words_added;
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER scenes_count_words
  AFTER INSERT OR UPDATE OF body ON scenes
  FOR EACH ROW EXECUTE FUNCTION scenes_count_words_added();
