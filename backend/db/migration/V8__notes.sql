-- V8__notes.sql · The Notebook: ideas, snippets and research, searchable.
--
-- A note belongs to the writer. It can be tied to one of the writer's
-- stories, and keeps living if that story is deleted. The rules live here,
-- not in code:
--   * A note has something in it: a title or a body with more than spaces.
--   * Tags are free words, as the writer types them but lowercased, trimmed
--     and with single spaces, 1 to 40 characters, no commas (the site
--     separates tags with them), no repeats, at most 20 on a note.
--   * The story, when there is one, is the same account's (story_id is
--     referenced together with account_id). Deleting the story only clears
--     the link (notes_story_fkey, SET NULL).
--   * Search is Postgres's own full-text search in English: a generated
--     tsvector over the title (weighted highest), the body and the source,
--     with a GIN index, so "dragons" finds "dragon" and no code can forget
--     to keep the index in step with the text. Tags are filtered on their
--     own, with their own GIN index.

-- What makes a tag list clean. IMMUTABLE so a CHECK can use it.
CREATE FUNCTION notes_tags_are_clean(tags TEXT[]) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT cardinality(tags) <= 20
     AND array_position(tags, NULL) IS NULL
     AND NOT EXISTS (
           SELECT 1 FROM unnest(tags) AS t
            WHERE char_length(t) NOT BETWEEN 1 AND 40
               OR t <> btrim(regexp_replace(lower(t), '\s+', ' ', 'g'))
               OR position(',' IN t) > 0
         )
     AND cardinality(tags) = (SELECT count(DISTINCT t) FROM unnest(tags) AS t)
$$;

CREATE TABLE notes (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  story_id   UUID,
  title      TEXT        NOT NULL DEFAULT '' CHECK (char_length(title) <= 200),
  body       TEXT        NOT NULL DEFAULT '' CHECK (char_length(body) <= 50000),
  -- Where a clipping came from: a link, a book and page, a conversation.
  source     TEXT        NOT NULL DEFAULT '' CHECK (char_length(source) <= 2000),
  tags       TEXT[]      NOT NULL DEFAULT '{}',
  search     TSVECTOR    NOT NULL GENERATED ALWAYS AS (
               setweight(to_tsvector('english', title), 'A') ||
               setweight(to_tsvector('english', body), 'B') ||
               setweight(to_tsvector('english', source), 'C')
             ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  CONSTRAINT notes_not_empty  CHECK (title ~ '\S' OR body ~ '\S'),
  CONSTRAINT notes_tags_check CHECK (notes_tags_are_clean(tags)),
  CONSTRAINT notes_story_fkey FOREIGN KEY (story_id, account_id)
    REFERENCES stories (id, account_id) ON DELETE SET NULL (story_id)
);

CREATE INDEX notes_account_idx ON notes (account_id, updated_at DESC);
CREATE INDEX notes_story_idx   ON notes (story_id);
CREATE INDEX notes_search_idx  ON notes USING GIN (search);
CREATE INDEX notes_tags_idx    ON notes USING GIN (tags);

CREATE TRIGGER notes_set_updated_at
  BEFORE UPDATE ON notes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
