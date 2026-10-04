-- V5__story_beats.sql · The beat sheet: where the turns of the story fall.
--
-- A story's structure is a fixed list of fifteen beats in three acts (the
-- names and their place in the book live in the website's content; this
-- table only knows the keys). A row is the writer's own note for one beat,
-- and, when they have decided, the scene where it happens. The rules live
-- here, not in code:
--   * beat is one of the fifteen keys; UNIQUE (story_id, beat) makes one
--     row per beat per story, so a save is an upsert.
--   * The scene, when there is one, is in the same story and the same
--     account (scene_id is referenced together with story_id and
--     account_id). Deleting the scene only clears the link; the note stays.
--   * Deleting the story removes its beats.

CREATE TABLE story_beats (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  story_id   UUID        NOT NULL,
  beat       TEXT        NOT NULL
                         CHECK (beat IN ('opening_image', 'theme_stated', 'setup', 'catalyst', 'debate',
                                         'break_into_two', 'b_story', 'fun_and_games', 'midpoint',
                                         'bad_guys_close_in', 'all_is_lost', 'dark_night_of_the_soul',
                                         'break_into_three', 'finale', 'final_image')),
  -- What happens at this beat in this story, in the writer's words.
  note       TEXT        NOT NULL DEFAULT '' CHECK (char_length(note) <= 5000),
  scene_id   UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  CONSTRAINT story_beats_story_beat_key UNIQUE (story_id, beat),
  CONSTRAINT story_beats_story_fkey FOREIGN KEY (story_id, account_id)           REFERENCES stories (id, account_id)          ON DELETE CASCADE,
  CONSTRAINT story_beats_scene_fkey FOREIGN KEY (scene_id, story_id, account_id) REFERENCES scenes  (id, story_id, account_id) ON DELETE SET NULL (scene_id)
);

CREATE INDEX story_beats_story_idx   ON story_beats (story_id);
CREATE INDEX story_beats_scene_idx   ON story_beats (scene_id);
CREATE INDEX story_beats_account_idx ON story_beats (account_id);

CREATE TRIGGER story_beats_set_updated_at
  BEFORE UPDATE ON story_beats
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
