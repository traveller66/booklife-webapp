-- V2__stories_archived_at.sql · A story can be shelved.
--
-- Archiving is separate from status: a finished story may stay on the shelf
-- or be put away, and an idea can be put away without pretending it is done.
-- NULL means the story is on the shelf; a timestamp says when it was put away,
-- so "archived last spring" can be shown and the newest archived listed first.

ALTER TABLE stories ADD COLUMN archived_at TIMESTAMPTZ;

-- The default list (what is on the shelf, newest edit first) never touches
-- archived rows, so the index covers only the rows it reads.
CREATE INDEX stories_shelf_idx ON stories (account_id, updated_at DESC) WHERE archived_at IS NULL;
