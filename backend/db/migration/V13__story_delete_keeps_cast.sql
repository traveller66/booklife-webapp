-- V13__story_delete_keeps_cast.sql · Deleting a story keeps its characters, as sketches.
--
-- Since V12 a character may live outside any story (a sketch). V1's story
-- key on characters still said ON DELETE CASCADE, so deleting a story took
-- its cast with it. Rick's rule (2026-10-18): the writer is asked what
-- should happen to the cast, and keeping them is the safe default. So the
-- database's own default becomes "keep": deleting a story clears
-- story_id on its characters, who become sketches; the API deletes them
-- first, in the same statement, only when the writer chose that.
--   * Only the key's delete action changes: the link is still
--     (story_id, account_id) → stories (id, account_id), still named
--     characters_story_fkey (V12), and a placed character is still held
--     to a story of the same account.
--   * Everything else that belongs to a story still goes with it (chapters,
--     scenes, beats, pictures; V1, V4, V5). A kept character's ties and
--     point-of-view scenes were part of that story and go too; the
--     character, with their profile and sketch, stays.
--   * No row changes when this runs. Reversible: the same two statements
--     with ON DELETE CASCADE put V1's behaviour back.

ALTER TABLE characters DROP CONSTRAINT characters_story_fkey;
ALTER TABLE characters
  ADD CONSTRAINT characters_story_fkey FOREIGN KEY (story_id, account_id)
    REFERENCES stories (id, account_id) ON DELETE SET NULL (story_id);
