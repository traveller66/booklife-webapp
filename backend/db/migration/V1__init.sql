-- V1__init.sql · BookLife's first tables.
--
-- Flyway applies this file once and records its checksum. Never edit it after
-- it has run anywhere; fix forward with V2__*.sql.
--
-- Shape of every table:
--   * id is a random UUID made by Postgres, so no address on the site can be
--     guessed by counting.
--   * account_id says who owns the row. Phase 1 has one account (inserted at
--     the end of this file); sign-in later adds accounts, not columns.
--   * Links between tables carry account_id too (the composite foreign keys),
--     so a story can never point at another account's world, whatever bug
--     the code has.
--   * created_at and updated_at are kept by Postgres: a trigger stamps
--     updated_at on every change, so no code path can forget it.
--   * Every text column has a length limit and every "kind" is a checked list.

CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

-- ---------------------------------------------------------------- accounts

CREATE TABLE accounts (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT        NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER accounts_set_updated_at
  BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- worlds
-- A setting. Stands apart from stories so one world can hold a series.

CREATE TABLE worlds (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  name        TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description TEXT        NOT NULL DEFAULT '' CHECK (char_length(description) <= 20000),
  -- The laws of the place: magic, technology, physics, politics.
  rules       TEXT        NOT NULL DEFAULT '' CHECK (char_length(rules) <= 50000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id)
);

CREATE INDEX worlds_account_idx ON worlds (account_id, updated_at DESC);

CREATE TRIGGER worlds_set_updated_at
  BEFORE UPDATE ON worlds
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- stories

CREATE TABLE stories (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  world_id   UUID,
  title      TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  kind       TEXT        NOT NULL DEFAULT 'novel'
                         CHECK (kind IN ('novel', 'childrens_book', 'short_story', 'other')),
  status     TEXT        NOT NULL DEFAULT 'idea'
                         CHECK (status IN ('idea', 'drafting', 'revising', 'finished')),
  synopsis   TEXT        NOT NULL DEFAULT '' CHECK (char_length(synopsis) <= 20000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  -- The world must belong to the same account. Deleting a world leaves the
  -- story, unplaced: only world_id is cleared, never account_id.
  FOREIGN KEY (world_id, account_id) REFERENCES worlds (id, account_id) ON DELETE SET NULL (world_id)
);

CREATE INDEX stories_account_idx ON stories (account_id, updated_at DESC);
CREATE INDEX stories_world_idx   ON stories (world_id);

CREATE TRIGGER stories_set_updated_at
  BEFORE UPDATE ON stories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- art_assets
-- A picture the writer keeps: cover ideas, character portraits, picture-book
-- pages, maps. The file itself lives in storage; this row records it.

CREATE TABLE art_assets (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  story_id    UUID,
  kind        TEXT        NOT NULL CHECK (kind IN ('cover', 'character', 'page', 'map', 'other')),
  title       TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  alt_text    TEXT        NOT NULL DEFAULT '' CHECK (char_length(alt_text) <= 500),
  mime_type   TEXT        NOT NULL CHECK (mime_type ~ '^image/[a-z0-9.+-]+$'),
  byte_size   INTEGER     NOT NULL CHECK (byte_size > 0 AND byte_size <= 26214400), -- 25 MB
  width       INTEGER     CHECK (width > 0),
  height      INTEGER     CHECK (height > 0),
  -- Where the bytes are (a path or an object key). Unique: one row per file.
  storage_key TEXT        NOT NULL UNIQUE CHECK (char_length(storage_key) BETWEEN 1 AND 512),
  sha256      TEXT        NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  FOREIGN KEY (story_id, account_id) REFERENCES stories (id, account_id) ON DELETE CASCADE
);

CREATE INDEX art_assets_account_idx ON art_assets (account_id, created_at DESC);
CREATE INDEX art_assets_story_idx   ON art_assets (story_id);

CREATE TRIGGER art_assets_set_updated_at
  BEFORE UPDATE ON art_assets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- world_entries
-- Everything inside a world, told apart by kind. parent_id nests them: a city
-- inside a region inside a continent. art_asset_id links a map or a picture.

CREATE TABLE world_entries (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  world_id     UUID        NOT NULL,
  parent_id    UUID,
  kind         TEXT        NOT NULL
                           CHECK (kind IN ('location', 'landscape', 'scene', 'culture', 'religion', 'history', 'map')),
  name         TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  summary      TEXT        NOT NULL DEFAULT '' CHECK (char_length(summary) <= 2000),
  body         TEXT        NOT NULL DEFAULT '' CHECK (char_length(body) <= 100000),
  art_asset_id UUID,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  CHECK (parent_id IS DISTINCT FROM id),
  FOREIGN KEY (world_id, account_id)     REFERENCES worlds (id, account_id)        ON DELETE CASCADE,
  -- Deleting a region leaves its cities in place, at the top level; deleting
  -- a picture leaves the entry without one. Only the link column is cleared.
  FOREIGN KEY (parent_id, account_id)    REFERENCES world_entries (id, account_id) ON DELETE SET NULL (parent_id),
  FOREIGN KEY (art_asset_id, account_id) REFERENCES art_assets (id, account_id)    ON DELETE SET NULL (art_asset_id)
);

CREATE INDEX world_entries_world_idx  ON world_entries (world_id, kind, name);
CREATE INDEX world_entries_parent_idx ON world_entries (parent_id);
CREATE INDEX world_entries_art_idx    ON world_entries (art_asset_id);
CREATE INDEX world_entries_account_idx ON world_entries (account_id);

CREATE TRIGGER world_entries_set_updated_at
  BEFORE UPDATE ON world_entries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- characters

CREATE TABLE characters (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  story_id   UUID        NOT NULL,
  name       TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  role       TEXT        NOT NULL DEFAULT 'supporting'
                         CHECK (role IN ('protagonist', 'antagonist', 'supporting', 'minor')),
  traits     TEXT        NOT NULL DEFAULT '' CHECK (char_length(traits) <= 5000),
  backstory  TEXT        NOT NULL DEFAULT '' CHECK (char_length(backstory) <= 50000),
  arc        TEXT        NOT NULL DEFAULT '' CHECK (char_length(arc) <= 20000),
  notes      TEXT        NOT NULL DEFAULT '' CHECK (char_length(notes) <= 50000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, account_id),
  FOREIGN KEY (story_id, account_id) REFERENCES stories (id, account_id) ON DELETE CASCADE
);

CREATE INDEX characters_story_idx   ON characters (story_id, name);
CREATE INDEX characters_account_idx ON characters (account_id);

CREATE TRIGGER characters_set_updated_at
  BEFORE UPDATE ON characters
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- announcements
-- Notes from the site's owner to its readers. Unpublished until published_at is set.

CREATE TABLE announcements (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   UUID        NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  title        TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  body         TEXT        NOT NULL DEFAULT '' CHECK (char_length(body) <= 20000),
  published_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX announcements_published_idx ON announcements (published_at DESC) WHERE published_at IS NOT NULL;
CREATE INDEX announcements_account_idx   ON announcements (account_id);

CREATE TRIGGER announcements_set_updated_at
  BEFORE UPDATE ON announcements
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------- the local account
-- Phase 1 has one writer and no sign-in. A fixed id lets the backend find the
-- account without configuration. Sign-in later adds real accounts beside it.

INSERT INTO accounts (id, display_name)
VALUES ('00000000-0000-4000-8000-000000000001', 'Local writer');
