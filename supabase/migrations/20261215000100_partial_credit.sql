-- Milestone 5A: deterministic partial credit for multiple-select questions that carry the partial-v1 marking policy.
-- Replaces only studyspace_private.mark_part (same signature, so its permissions are kept). Questions generated before
-- this migration have no policy in their key and keep all-or-nothing marking; saved marks are never recalculated.
-- Topic mastery needs no new tables: it is computed server-side from the marked answers already stored.
begin;

create or replace function studyspace_private.mark_part(k jsonb, r jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  t text := k->>'type'; m numeric := (k->>'marks')::numeric; ok boolean := false;
  sel text[]; cor text[]; blank jsonb; i integer := 0; v text; num numeric; fac numeric; opts text[]; c_total integer; w_total integer; hits integer; misses integer; share numeric;
begin
  if r is null or not (
    (jsonb_typeof(r) = 'string' and btrim(r #>> '{}') <> '')
    or (jsonb_typeof(r) = 'array' and exists (select from jsonb_array_elements_text(r) x where btrim(x) <> ''))
  ) then return jsonb_build_object('status','unanswered','marks',null); end if;
  if t in ('short','long') then return jsonb_build_object('status','pending','marks',null); end if;
  if t in ('multiple-choice','multiple-select','boolean') then
    sel := case when jsonb_typeof(r) = 'array' then array(select distinct x from jsonb_array_elements_text(r) x) else array[r #>> '{}'] end;
    cor := array(select jsonb_array_elements_text(k->'correct'));
    -- Policy partial-v1 (multiple select generated from Milestone 5A): marks × max(0, hits / correct options −
    -- wrong picks / incorrect options), rounded to 2 decimal places and capped at the question's marks. Keys without
    -- the policy keep all-or-nothing marking, so earlier questions and saved marks are unchanged.
    if t = 'multiple-select' and k->>'policy' = 'partial-v1' then
      opts := array(select jsonb_array_elements_text(k->'options'));
      c_total := (select count(*) from unnest(cor) x where x = any(opts));
      w_total := cardinality(opts) - c_total;
      if c_total = 0 or m is null or m <= 0 then return jsonb_build_object('status','marked','marks',0); end if;
      hits := (select count(*) from unnest(sel) x where x = any(cor) and x = any(opts));
      misses := (select count(*) from unnest(sel) x where x = any(opts) and not (x = any(cor)));
      share := greatest(0, hits::numeric / c_total - case when w_total > 0 then misses::numeric / w_total else 0 end);
      return jsonb_build_object('status','marked','marks', least(m, round(m * share, 2)));
    end if;
    ok := cardinality(sel) = cardinality(cor) and sel <@ cor and cor <@ sel;
  elsif t = 'blank' and jsonb_typeof(r) = 'array' then
    ok := true;
    for blank in select value from jsonb_array_elements(k->'blanks') loop
      v := btrim(coalesce(r->>i, ''));
      if v = '' or not exists (select from jsonb_array_elements_text(blank->'accepted') a
        where case when coalesce((blank->>'ignoreCase')::boolean, false) then lower(a) = lower(v) else a = v end) then ok := false; end if;
      i := i + 1;
    end loop;
  elsif t = 'numeric' and jsonb_typeof(r) = 'array' then
    v := replace(btrim(coalesce(r->>0, '')), '−', '-');
    if char_length(v) <= 40 and v ~* '^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)(e[+-]?[0-9]{1,2})?$' then
      num := v::numeric;
      if jsonb_array_length(coalesce(k->'units', '[]'::jsonb)) > 0 then
        select (u->>'factor')::numeric into fac from jsonb_array_elements(k->'units') u where u->>'label' = r->>1;
      else fac := 1; end if;
      ok := fac is not null and abs(num * fac - (k->>'value')::numeric) <= (k->>'tolerance')::numeric + 0.000000001 * abs((k->>'value')::numeric);
    end if;
  end if;
  return jsonb_build_object('status','marked','marks', case when ok then m else 0 end);
end $$;

commit;
