-- V4__manuscript.sql · The book itself: chapters, and the scenes inside them.
--
-- A story's prose lives in scenes; chapters group them. The rules live here,
-- not in code:
--   * A scene belongs to a chapter of the same story and the same account
--     (chapter_id is referenced together with story_id and account_id), and
--     its point-of-view character, when it has one, is in that story too.
--   * position orders chapters within a story and scenes within a chapter.
--     It is unique per parent, DEFERRABLE so that one UPDATE can renumber
--     the whole list; it need not be contiguous (a deleted chapter leaves a
--     gap, which is harmless: readers order by position, then id).
--   * word_count is kept by Postgres from the body, so no code path can let
--     it drift. The expression counts runs of non-whitespace.
--   * Deleting a chapter removes its scenes; deleting a story removes both;
--     deleting a character only clears the scenes that were told from their
--     point of view.
--
-- stories gains target_words, the length the writer is aiming for, which the
-- beat sheet (V5) measures positions against while the draft is short.

ALTER TABLE stories
  ADD COLUMN target_words INTEGER CHECK (target_words > 0 AND target_words <= 10000000);

-- ---------------------------------------------------------------- chapters

CREATE TABLE chapters (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  story_id   UUID        NOT NULL,
  position   INTEGER     NOT NULL CHECK (position >= 1),
  -- Empty is allowed: an untitled chapter is shown by its number.
  title      TEXT        NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  summary    TEXT        NOT NULL DEFAULT '' CHECK (char_length(summary) <= 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  -- What a scene's chapter key points at, so a scene can never sit in a
  -- chapter of another story.
  UNIQUE (id, story_id, account_id),
  CONSTRAINT chapters_story_position_key UNIQUE (story_id, position) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT chapters_story_fkey FOREIGN KEY (story_id, account_id) REFERENCES stories (id, account_id) ON DELETE CASCADE
);

CREATE INDEX chapters_story_idx   ON chapters (story_id, position);
CREATE INDEX chapters_account_idx ON chapters (account_id);

CREATE TRIGGER chapters_set_updated_at
  BEFORE UPDATE ON chapters
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- scenes

CREATE TABLE scenes (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  story_id         UUID        NOT NULL,
  chapter_id       UUID        NOT NULL,
  position         INTEGER     NOT NULL CHECK (position >= 1),
  title            TEXT        NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  -- The outline card: what happens, what the scene is for, where it is.
  summary          TEXT        NOT NULL DEFAULT '' CHECK (char_length(summary) <= 5000),
  goal             TEXT        NOT NULL DEFAULT '' CHECK (char_length(goal) <= 2000),
  location         TEXT        NOT NULL DEFAULT '' CHECK (char_length(location) <= 200),
  pov_character_id UUID,
  -- How tense the scene is, 1 (calm) to 5 (crisis); NULL until the writer says.
  tension          SMALLINT    CHECK (tension BETWEEN 1 AND 5),
  -- The prose. Plain text; paragraphs are blank lines.
  body             TEXT        NOT NULL DEFAULT '' CHECK (char_length(body) <= 200000),
  word_count       INTEGER     NOT NULL GENERATED ALWAYS AS (
                                 CASE WHEN body ~ '\S'
                                      THEN cardinality(regexp_split_to_array(regexp_replace(body, '^\s+|\s+$', '', 'g'), '\s+'))
                                      ELSE 0
                                 END
                               ) STORED,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  -- What a beat's scene key (V5) points at.
  UNIQUE (id, story_id, account_id),
  CONSTRAINT scenes_chapter_position_key UNIQUE (chapter_id, position) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT scenes_story_fkey     FOREIGN KEY (story_id, account_id)                   REFERENCES stories    (id, account_id)           ON DELETE CASCADE,
  CONSTRAINT scenes_chapter_fkey   FOREIGN KEY (chapter_id, story_id, account_id)       REFERENCES chapters   (id, story_id, account_id) ON DELETE CASCADE,
  CONSTRAINT scenes_pov_fkey       FOREIGN KEY (pov_character_id, story_id, account_id) REFERENCES characters (id, story_id, account_id) ON DELETE SET NULL (pov_character_id)
);

CREATE INDEX scenes_chapter_idx ON scenes (chapter_id, position);
CREATE INDEX scenes_story_idx   ON scenes (story_id);
CREATE INDEX scenes_pov_idx     ON scenes (pov_character_id);
CREATE INDEX scenes_account_idx ON scenes (account_id);

CREATE TRIGGER scenes_set_updated_at
  BEFORE UPDATE ON scenes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
