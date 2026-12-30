UPDATE "videos"
SET "brief" = jsonb_set("brief", '{audience}', '"customers"')
WHERE "brief"->>'audience' = 'merchants';
