UPDATE "jev_documents"
SET "data" = jsonb_set("data", '{set,questions}', (
  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN "question"->>'type' = 'noul' THEN jsonb_build_object(
        'id', "question"->'id',
        'text', "question"->'text',
        'answers', jsonb_build_array(
          jsonb_build_object('label', 'Yes', 'flag', COALESCE(jsonb_typeof("question"->'flagAt') = 'number', false)),
          jsonb_build_object('label', 'No', 'flag', false)
        )
      )
      ELSE "question" - 'type'
    END
    ORDER BY "index"
  ), '[]'::jsonb)
  FROM jsonb_array_elements("data"->'set'->'questions') WITH ORDINALITY AS "questions"("question", "index")
))
WHERE jsonb_typeof("data"->'set'->'questions') = 'array';--> statement-breakpoint
UPDATE "jev_set_versions"
SET "set" = jsonb_set("set", '{questions}', (
  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN "question"->>'type' = 'noul' THEN jsonb_build_object(
        'id', "question"->'id',
        'text', "question"->'text',
        'answers', jsonb_build_array(
          jsonb_build_object('label', 'Yes', 'flag', COALESCE(jsonb_typeof("question"->'flagAt') = 'number', false)),
          jsonb_build_object('label', 'No', 'flag', false)
        )
      )
      ELSE "question" - 'type'
    END
    ORDER BY "index"
  ), '[]'::jsonb)
  FROM jsonb_array_elements("set"->'questions') WITH ORDINALITY AS "questions"("question", "index")
))
WHERE jsonb_typeof("set"->'questions') = 'array';
