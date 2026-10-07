-- Step 29a: a scene's status, stamped on its card on the corkboard as Scrivener
-- does: where the scene has got to. No status yet is NULL. The words are the
-- database's, so nothing else can ever be stored, whatever the API is sent.
ALTER TABLE scenes
  ADD COLUMN status TEXT
    CHECK (status IN ('to_do', 'in_progress', 'first_draft', 'revised', 'done'));
