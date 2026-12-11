\set ON_ERROR_STOP on
-- Disposable database only. Apply after 20261215000100_partial_credit.sql. Read-only checks of the marking function.
do $$
declare k jsonb := '{"type":"multiple-select","marks":2,"correct":["a","b"],"policy":"partial-v1","options":["a","b","c","d"]}';
  legacy jsonb := '{"type":"multiple-select","marks":2,"correct":["a","b"]}';
  m numeric;
begin
  -- marks × max(0, hits / 2 correct − misses / 2 incorrect), rounded to 2 decimal places.
  if (studyspace_private.mark_part(k, '["a","b"]')->>'marks')::numeric <> 2 then raise exception 'All correct'; end if;
  if (studyspace_private.mark_part(k, '["a"]')->>'marks')::numeric <> 1 then raise exception 'Half correct'; end if;
  if (studyspace_private.mark_part(k, '["a","c"]')->>'marks')::numeric <> 0 then raise exception 'One right one wrong'; end if;
  if (studyspace_private.mark_part(k, '["a","b","c"]')->>'marks')::numeric <> 1 then raise exception 'Extra wrong pick'; end if;
  if (studyspace_private.mark_part(k, '["a","b","c","d"]')->>'marks')::numeric <> 0 then raise exception 'Selecting everything gained marks'; end if;
  if (studyspace_private.mark_part(k, '["c","d"]')->>'marks')::numeric <> 0 then raise exception 'Negative not clamped'; end if;
  if (studyspace_private.mark_part(k, '["a","z"]')->>'marks')::numeric <> 1 then raise exception 'Unknown option counted'; end if;
  if studyspace_private.mark_part(k, '[]')->>'status' <> 'unanswered' then raise exception 'Blank not unanswered'; end if;
  m := (studyspace_private.mark_part('{"type":"multiple-select","marks":2,"correct":["a","b","c"],"policy":"partial-v1","options":["a","b","c","d","e"]}', '["a"]')->>'marks')::numeric;
  if m <> 0.67 then raise exception 'Rounding to 2 decimals: %', m; end if;
  if (studyspace_private.mark_part('{"type":"multiple-select","marks":2,"correct":[],"policy":"partial-v1","options":["a","b"]}', '["a"]')->>'marks')::numeric <> 0 then raise exception 'Invalid key not safe'; end if;
  if (studyspace_private.mark_part('{"type":"multiple-select","marks":2,"correct":["a","b"],"policy":"partial-v1","options":["a","b"]}', '["a"]')->>'marks')::numeric <> 1 then raise exception 'No incorrect options'; end if;
  -- Keys without the policy (all questions generated before 5A) keep all-or-nothing marking.
  if (studyspace_private.mark_part(legacy, '["a"]')->>'marks')::numeric <> 0 then raise exception 'Legacy key changed policy'; end if;
  if (studyspace_private.mark_part(legacy, '["b","a"]')->>'marks')::numeric <> 2 then raise exception 'Legacy full marks'; end if;
  -- Other formats are unchanged.
  if (studyspace_private.mark_part('{"type":"multiple-choice","marks":1,"correct":["b"]}', '"b"')->>'marks')::numeric <> 1 then raise exception 'Multiple choice'; end if;
end $$;
\echo partial credit checks passed
