-- V9__art.sql · Art Grab: the writer's pictures, kept whole in Postgres.
--
-- V1's art_assets records a picture. Nothing has written to it anywhere yet,
-- so its rules can still be settled before the first row:
--   * The bytes live in art_files, one row per picture: the picture as kept
--     and its thumbnail. They sit apart from art_assets so that a list of
--     pictures never reads a megabyte it does not show. Deleting the picture
--     deletes its file (art_files_asset_fkey, CASCADE), and so does deleting
--     the story it belongs to (V1's cascade from stories).
--   * The picture is a PNG, JPEG, WebP or GIF; never SVG, which can carry a
--     script. The API re-encodes every upload, but the database refuses the
--     rest whatever the code does. Its size is known: width and height are
--     required now.
--   * A picture can show one of the story's characters (character_id). The
--     character is held to the picture's story and account by a composite
--     key, so a picture of a character always has a story; deleting the
--     character only clears the link.
--   * A picture-book page is a picture of kind 'page' in a story. Its place
--     in the book is page_position, set by the database: a new page goes at
--     the end, a picture that stops being a page loses its place, and two
--     pages added at once both get one (the trigger locks the story's row
--     first, as V6 does for a world). One statement renumbers the pages, as
--     with chapters; a deleted page leaves a gap, which is harmless.
--   * world_entries.art_asset_id (V1) is how a map or any entry shows a
--     picture. Its key gets a name the code can translate.

ALTER TABLE art_assets DROP CONSTRAINT art_assets_mime_type_check;
ALTER TABLE art_assets
  ADD CONSTRAINT art_assets_mime_type_check
  CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif'));

ALTER TABLE art_assets ALTER COLUMN width SET NOT NULL;
ALTER TABLE art_assets ALTER COLUMN height SET NOT NULL;
ALTER TABLE art_assets ADD CONSTRAINT art_assets_size_check CHECK (width <= 20000 AND height <= 20000);

ALTER TABLE art_assets RENAME CONSTRAINT art_assets_story_id_account_id_fkey TO art_assets_story_fkey;

ALTER TABLE art_assets
  ADD COLUMN character_id  UUID,
  ADD COLUMN page_position INTEGER CHECK (page_position >= 1),
  ADD CONSTRAINT art_assets_character_needs_story CHECK (character_id IS NULL OR story_id IS NOT NULL),
  ADD CONSTRAINT art_assets_character_fkey FOREIGN KEY (character_id, story_id, account_id)
    REFERENCES characters (id, story_id, account_id) ON DELETE SET NULL (character_id),
  ADD CONSTRAINT art_assets_page_check
    CHECK ((page_position IS NOT NULL) = (kind = 'page' AND story_id IS NOT NULL)),
  ADD CONSTRAINT art_assets_story_page_key UNIQUE (story_id, page_position) DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX art_assets_character_idx ON art_assets (character_id);

-- Gives a new page the next place in its story's book, and takes the place
-- away from a picture that is no longer a page of a story. Runs only when
-- the kind or the story is written, so renumbering the pages passes by.
CREATE FUNCTION art_assets_place_page() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind <> 'page' OR NEW.story_id IS NULL THEN
    NEW.page_position := NULL;
  ELSIF TG_OP = 'INSERT' OR OLD.kind <> 'page' OR OLD.story_id IS DISTINCT FROM NEW.story_id
        OR NEW.page_position IS NULL THEN
    -- Two pages added to one book at once: the second waits here, then sees
    -- the first (each statement in a function reads afresh).
    PERFORM 1 FROM stories WHERE id = NEW.story_id AND account_id = NEW.account_id FOR UPDATE;
    SELECT COALESCE(max(page_position), 0) + 1 INTO NEW.page_position
      FROM art_assets
     WHERE story_id = NEW.story_id AND kind = 'page';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER art_assets_place_page
  BEFORE INSERT OR UPDATE OF kind, story_id ON art_assets
  FOR EACH ROW EXECUTE FUNCTION art_assets_place_page();

-- ---------------------------------------------------------------- art_files

CREATE TABLE art_files (
  art_asset_id UUID  PRIMARY KEY,
  account_id   UUID  NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  image        BYTEA NOT NULL CHECK (octet_length(image) BETWEEN 1 AND 26214400), -- 25 MB, as V1
  thumbnail    BYTEA NOT NULL CHECK (octet_length(thumbnail) BETWEEN 1 AND 1048576), -- 1 MB
  CONSTRAINT art_files_asset_fkey FOREIGN KEY (art_asset_id, account_id)
    REFERENCES art_assets (id, account_id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------- world_entries

ALTER TABLE world_entries RENAME CONSTRAINT world_entries_art_asset_id_account_id_fkey TO world_entries_art_fkey;
