-- Add groom_image_url and bride_image_url columns to events table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name = 'events'
    AND column_name = 'groom_image_url'
  ) THEN
    ALTER TABLE events
    ADD COLUMN groom_image_url text;
    
    COMMENT ON COLUMN events.groom_image_url IS 'URL to the groom profile image displayed in the title section.';
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name = 'events'
    AND column_name = 'bride_image_url'
  ) THEN
    ALTER TABLE events
    ADD COLUMN bride_image_url text;
    
    COMMENT ON COLUMN events.bride_image_url IS 'URL to the bride profile image displayed in the title section.';
  END IF;
END $$;

