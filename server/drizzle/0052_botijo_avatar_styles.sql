UPDATE "bots"
SET "avatar_style" = jsonb_strip_nulls(jsonb_build_object(
  'shape', CASE "avatar_style"->>'shape'
    WHEN 'round' THEN 'circle'
    WHEN 'organic' THEN 'pebble'
    WHEN 'boxy' THEN 'squircle'
    WHEN 'capsule' THEN 'pill'
    WHEN 'nub' THEN 'clover'
    WHEN 'cloud' THEN 'cloud'
    WHEN 'droplet' THEN 'drop'
    WHEN 'hexagon' THEN 'hexagon'
    WHEN 'sun' THEN 'flower'
    WHEN 'triangle' THEN 'triangle'
  END,
  'color', CASE
    WHEN "avatar_style"->>'tone' = 'ink' THEN 'ink'
    WHEN "avatar_style"->>'tone' = 'pastel' AND "avatar_style"->>'hue' = '55' THEN 'peach'
    WHEN "avatar_style"->>'tone' = 'pastel' AND "avatar_style"->>'hue' IN ('160', '195') THEN 'mint'
    WHEN "avatar_style"->>'tone' = 'pastel' AND "avatar_style"->>'hue' = '305' THEN 'lilac'
    WHEN "avatar_style"->>'hue' = '25' THEN 'cherry'
    WHEN "avatar_style"->>'hue' = '55' THEN 'tangerine'
    WHEN "avatar_style"->>'hue' = '90' THEN 'honey'
    WHEN "avatar_style"->>'hue' = '135' THEN 'lime'
    WHEN "avatar_style"->>'hue' = '160' THEN 'leaf'
    WHEN "avatar_style"->>'hue' = '195' THEN 'teal'
    WHEN "avatar_style"->>'hue' = '235' THEN 'sky'
    WHEN "avatar_style"->>'hue' = '270' THEN 'cobalt'
    WHEN "avatar_style"->>'hue' = '305' THEN 'grape'
    WHEN "avatar_style"->>'hue' = '345' THEN 'bubblegum'
  END,
  'mood', CASE "avatar_style"->>'mood'
    WHEN 'neutral' THEN 'idle'
    WHEN 'happy' THEN 'happy'
    WHEN 'wink' THEN 'happy'
    WHEN 'smug' THEN 'confused'
    WHEN 'sleepy' THEN 'sleeping'
    WHEN 'surprised' THEN 'surprised'
  END
))
WHERE "avatar_style" IS NOT NULL;
