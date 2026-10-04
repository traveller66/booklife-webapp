-- V3__character_relationships.sql · Who matters to whom.
--
-- A relationship is ONE row per pair of characters, read from both sides,
-- with a kind from a fixed list and a free-text note about the pair. The
-- rules live here, not in code:
--   * character_a < character_b: one canonical row per pair, and a character
--     can never be related to itself (equality fails the check).
--   * UNIQUE (character_a, character_b): one relationship per pair.
--   * Both characters belong to the same story and the same account, because
--     each one is referenced together with story_id and account_id. For that,
--     characters gains a unique key over (id, story_id, account_id).
--   * Deleting a character, its story or the account removes the row.

ALTER TABLE characters ADD CONSTRAINT characters_id_story_account_key UNIQUE (id, story_id, account_id);

CREATE TABLE character_relationships (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  story_id    UUID        NOT NULL,
  character_a UUID        NOT NULL,
  character_b UUID        NOT NULL,
  kind        TEXT        NOT NULL DEFAULT 'other'
                          CHECK (kind IN ('family', 'friend', 'ally', 'rival', 'enemy', 'lover', 'mentor', 'colleague', 'other')),
  note        TEXT        NOT NULL DEFAULT '' CHECK (char_length(note) <= 5000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  UNIQUE (character_a, character_b),
  CHECK (character_a < character_b),
  FOREIGN KEY (story_id, account_id) REFERENCES stories (id, account_id) ON DELETE CASCADE,
  FOREIGN KEY (character_a, story_id, account_id) REFERENCES characters (id, story_id, account_id) ON DELETE CASCADE,
  FOREIGN KEY (character_b, story_id, account_id) REFERENCES characters (id, story_id, account_id) ON DELETE CASCADE
);

-- The map reads a story's rows; a profile reads the rows that name one character.
CREATE INDEX character_relationships_story_idx   ON character_relationships (story_id);
CREATE INDEX character_relationships_a_idx       ON character_relationships (character_a);
CREATE INDEX character_relationships_b_idx       ON character_relationships (character_b);
CREATE INDEX character_relationships_account_idx ON character_relationships (account_id);

CREATE TRIGGER character_relationships_set_updated_at
  BEFORE UPDATE ON character_relationships
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
