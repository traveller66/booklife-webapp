-- V12__characters_outside_stories.sql · Characters as a thing of their own, and the sketch.
--
-- Until now a character belonged to exactly one story (V1: story_id NOT NULL),
-- so a character idea had nowhere to live until a story existed, and the
-- writer's characters could only be met story by story. From here a character
-- belongs to the writer and may be in a story: a character with no story is a
-- sketch, an idea kept until it finds its book. The rules live here, not in
-- code:
--   * story_id may be NULL. Nothing else about the column changes: when it is
--     set, the story is still the same account's (V1's composite key), and
--     deleting the story still deletes its cast (V1's cascade).
--   * Everything that ties a character to a story keeps working unchanged. A
--     scene's point of view (V4), a relationship (V3) and a picture (V9) each
--     reference (id, story_id, account_id); a character with no story matches
--     none of them (NULL equals nothing), so a sketch can be none of those
--     things, and a character who is one cannot be moved out of their story,
--     or into another, until untied: Postgres refuses the update.
--   * The sketch: seven short prompts a writer answers to see a character
--     whole, each empty until written. A one-line summary (tagline) and six
--     longer ones, with limits like the profile's traits.
--   * Nothing here touches a row that exists: every new column has a default,
--     and the only change to story_id is that it may now be empty.
--
-- Reversible: drop the seven columns, and SET NOT NULL on story_id once no
-- row has it empty.

ALTER TABLE characters ALTER COLUMN story_id DROP NOT NULL;

ALTER TABLE characters
  ADD COLUMN tagline    TEXT NOT NULL DEFAULT '' CONSTRAINT characters_tagline_check    CHECK (char_length(tagline) <= 200),
  ADD COLUMN appearance TEXT NOT NULL DEFAULT '' CONSTRAINT characters_appearance_check CHECK (char_length(appearance) <= 5000),
  ADD COLUMN voice      TEXT NOT NULL DEFAULT '' CONSTRAINT characters_voice_check      CHECK (char_length(voice) <= 5000),
  ADD COLUMN wants      TEXT NOT NULL DEFAULT '' CONSTRAINT characters_wants_check      CHECK (char_length(wants) <= 5000),
  ADD COLUMN fears      TEXT NOT NULL DEFAULT '' CONSTRAINT characters_fears_check      CHECK (char_length(fears) <= 5000),
  ADD COLUMN wound      TEXT NOT NULL DEFAULT '' CONSTRAINT characters_wound_check      CHECK (char_length(wound) <= 5000),
  ADD COLUMN secret     TEXT NOT NULL DEFAULT '' CONSTRAINT characters_secret_check     CHECK (char_length(secret) <= 5000);

-- The story link's key gets a name the code can translate (V1 let Postgres
-- name it), as V6 and V9 did for world_entries and art_assets.
ALTER TABLE characters RENAME CONSTRAINT characters_story_id_account_id_fkey TO characters_story_fkey;

-- The Characters page reads everyone the writer has, by name; the sketches
-- are the rows with no story.
CREATE INDEX characters_account_name_idx ON characters (account_id, name);
CREATE INDEX characters_sketches_idx     ON characters (account_id, updated_at DESC) WHERE story_id IS NULL;
