# Source-grounded topic analysis

Milestone 3C adds explicit analysis to **Subjects → Materials**. Users pick ready sources from the current subject and review model suggestions before anything changes on their map. The saved draft can be reopened without another request. Demo Materials includes a separate browser-local water-cycle exercise using authored data.

## Inputs and validation

The server verifies the session, active subject and ready documents using the ordinary user's Supabase client. It loads the stored chunks for the entire selection. It sends one bounded JSON envelope with source IDs and text plus a limited snapshot of existing topic names and relationships. The system message instructs the model to treat document text and existing names as untrusted source data. The request offers no tools or external actions. The student sees a notice before sending selected excerpts to the external AI service.

The OpenAI-compatible SDK uses the existing Fireworks configuration and Cloud proxy launcher. Zod checks the output shape, bounds and types. Each suggestion includes a run-local key, title, summary, learning objectives, key concepts, optional relative difficulty, one to four source chunk UUIDs and an optional existing topic. Relationships include from/to keys, kind and an explanation. The server rejects the entire draft for unknown citations, unknown endpoints, duplicate keys, duplicate normalised titles, duplicate edges or malformed output. A valid source ID is provenance for review. It does not independently prove a generated claim.

| Limit | Value |
| --- | --- |
| Selected documents | 1–3 |
| Source input | 18 chunks and 14,000 source characters |
| Serialized input | 24,000 UTF-8 bytes, before the fixed instructions and response schema |
| Existing graph context | Up to 40 topic names and 40 edges |
| Generated output | Up to 8 suggestions, 12 relationships and 2,800 completion tokens |
| Requests | One inference request per analysis, zero automatic retries |
| Persistent request budget | 3 reservations per account (up to 10 for an account granted an allowance) and 20 project-wide per rolling 24 hours, with a 60-second account cooldown; `not_sent` reservations do not count |
| Persistent concurrency | One active reservation per account and two project-wide |
| Timing | 30-second provider timeout, 3-minute reservation expiry |

Oversized selections are rejected in full before spending credits. Select fewer documents or upload shorter excerpts. Multi-pass consolidation is deferred. Failed or interrupted reservations count against the budget because provider usage may be ambiguous. Equivalent selected chunks reuse the latest run unless the user explicitly requests a new analysis. The application limits count requests, including failed ones. Set provider-side billing limits and alerts before enabling access broadly.

## Review and persistence

Normalised titles and model-proposed matches flag potential duplicates. Users can attach sources to a saved topic or merge into an earlier selected suggestion. Attaching leaves existing titles, summaries, objectives, relationships, IDs and node positions intact. To refine an existing topic's wording, use its regular edit controls. Suggested parent relationships can set a parent only for a newly confirmed child. The server confirms selected topics and relationships in one transaction. Existing composite foreign keys, uniqueness constraints and graph triggers reject invalid endpoints, duplicates, self-links and cycles. New topics stay unassessed. The interactive map refreshes without replacing its viewport and the inspector links to original material previews.

`topic_analysis_runs` stores owner-scoped status, the bounded draft, selected source IDs, usage counts and provenance. `topic_material_sources` connects confirmed topics to source chunks and runs with composite ownership constraints. Deleting a source document removes its live citations. Confirmed topics remain. Later resource generation should retrieve current topic citations for the selected owned topic instead of re-analysing whole documents. Saved authored topic text and analysis drafts can retain excerpts after source deletion. Interrupted processing has no background queue or automatic retry.

## Apply the migration after approval

1. In the same Supabase development project, confirm the existing Materials migration is already applied.
2. Open **SQL Editor → New query**. Paste the complete [3C migration](../supabase/migrations/20261211000200_topic_analysis.sql) and run it once with no selected text. It adds analysis runs, topic-source links, composite restrictions, RLS and the reservation/confirmation functions.
3. Run the read-only query below. Both rows should report `rls_enabled = true`. Policies should grant authenticated owners read access. The app uses the user-scoped client for mutations through the guarded functions.

   ```sql
   select relname, relrowsecurity as rls_enabled
   from pg_class
   where oid in (to_regclass('public.topic_analysis_runs'),
                 to_regclass('public.topic_material_sources'));
   ```

4. Before a live trial, use two dedicated accounts to verify that one account cannot see the other's Materials or existing review. Check that a signed-out session cannot reach analysis. If no hosted draft exists yet, perform draft isolation after the approved test. Keep the separate Milestone 3B hosted Storage checks on their existing checklist.

## One controlled live test after separate credit approval

Use the existing Fireworks configuration. Set `STUDYSPACE_TOPIC_ANALYSIS_ENABLED=1` in the server's private runtime settings or ignored `.env.local`, and restart the Cloud app with `npm start` so the existing proxy launcher is used. Leave the switch unset until approved.

1. Sign in as a dedicated development account and create an isolated subject called **3C topic trial**. In Materials, paste the following under the title **Water cycle example**.

   > Water evaporates from the surface of a liquid. When moist air cools, water vapour condenses into droplets. Droplets in clouds can combine and fall as precipitation.

2. Open **Analyse materials**, select only that document and click **Analyse selected materials** once. If it fails or times out, stop and check the history. Do not select **Request a new analysis** during this trial.
3. Open its saved review and check that every source shows **Water cycle example · Section 1**. Confirm selected topics and any supported relationships. Open the map and verify the new unassessed topics and source links. Reload and verify the run still shows **Confirmed**.
4. In SQL Editor, query the trial project's latest run metadata using a read-only query. Record usage without including the draft or source text. Then turn off the enable switch and restart if further live analyses are outside the approval.

   ```sql
   select r.status, r.document_count, r.usage, r.created_at
   from public.topic_analysis_runs r
   join public.subjects s on s.id = r.subject_id and s.owner_id = r.owner_id
   where s.name = '3C topic trial'
   order by r.created_at desc limit 1;
   ```

The trial is capped at **one request** and **2,800 completion tokens**. The small passage, instructions and structured response schema are expected to use under roughly 1,500 input tokens. This is an estimate because provider-added input tokens are measured only on response. Save actual token usage and any failure in the verification report. The test uses only synthetic material.

## Reference and verification

The implementation was informed by Rebound's original `app.py` at `c41881a`, including document segmentation and topic normalisation, relationship construction, knowledge-map serialization and the deterministic diagnostic candidate bank. Studyspace uses its own persisted subject-scoped data, source links and review flow. It carries forward no diagnostic generator from that reference.

## Cloud prerequisite diagnosis

A read-only anonymous probe of the configured hosted PostgREST endpoint found the Materials documents table (access denied as expected) and returned HTTP 404 `PGRST205` for both 3C analysis tables. The named tables are missing from the served schema cache. Use the read-only inventory to distinguish an unapplied migration from a stale cache. If both tables and the functions already exist in SQL Editor, ask Supabase to reload the PostgREST schema with `notify pgrst, 'reload schema';` and retry history. Apply the 3C migration only if those objects are absent. Existing 3B documents do not need to be uploaded again.

The Cloud preview is intentionally started with `STUDYSPACE_TOPIC_ANALYSIS_ENABLED=0`. Existing inference credentials and model configuration validated without an inference request. The rate and concurrency limits live in the 3C migration. They need no separate environment settings. After the migration, history should load even while generation is paused, with an empty state for a subject without any runs. Only enable the generation flag for the separately approved live test.

### Verify tables, RLS and functions together

Run this read-only statement in the same hosted project's SQL Editor. All five checks should be `true`.

```sql
select
  coalesce((select relrowsecurity from pg_class
    where oid = to_regclass('public.topic_analysis_runs')), false) as runs_rls,
  coalesce((select relrowsecurity from pg_class
    where oid = to_regclass('public.topic_material_sources')), false) as sources_rls,
  to_regprocedure('public.reserve_topic_analysis(uuid,text,uuid[],boolean)') is not null as reserve_exists,
  to_regprocedure('public.finish_topic_analysis(uuid,uuid,jsonb,jsonb,text)') is not null as finish_exists,
  to_regprocedure('public.confirm_topic_analysis(uuid,uuid,jsonb,jsonb)') is not null as confirm_exists;
```

If a check fails, inspect the missing object in Table Editor or SQL Editor. Keep the generation flag disabled until the schema is verified and the live trial is approved. The app never requires the private model key in the browser.

### Cloud desktop access

For this development workspace, the server can be started with `STUDYSPACE_TOPIC_ANALYSIS_ENABLED=1` and `STUDYSPACE_ALLOW_CLOUD_LOOPBACK=1` to use **http://127.0.0.1:3000** in Cloud Chrome. The second flag allows only that exact same-origin address for Materials and Analysis POST requests. The external preview auth origin and Supabase redirects use the existing configuration. The flag does not grant a session or bypass ownership and usage checks. Leave it unset on public deployments.

### Hosted controlled verification result

On 11 December 2026 the approved live application trial used only the guide's synthetic passage, saved as **Water cycle example** in the separate **3C Water Cycle Trial** subject. The document reached Ready for analysis. One explicit application submission, with retries disabled and a 2,800-token completion cap, resulted in one saved review. Structured JSON, Zod validation and the server's source membership checks passed. All three topics cited Section 1 of the synthetic document. The review contained Evaporation, Condensation and Precipitation and two suggested prerequisite edges in water-cycle order. These make sense as a simplified sequence, though the passage does not establish universal conceptual prerequisites.

The review was reopened from history without generating again. Evaporation was renamed to **Evaporation at a liquid surface** and its summary edited. Evaporation and Condensation were confirmed with their one selected relationship. Precipitation was excluded. The map displayed the confirmed topics and relationship, the edited summary, a source link and Not assessed. The confirmed history and topics persisted after refresh. The test subject started empty, so existing-topic position preservation was not part of this live test. Earlier disposable browser coverage checks that behaviour. The Biology PDF was never selected for analysis in the trial.

Actual token usage is not shown by the authenticated review screen. If needed, retrieve counts in the hosted SQL Editor with the following read-only query. Cost requires those counts, and no amount was inferred from the completion cap.

```sql
select r.usage
from public.topic_analysis_runs r
join public.subjects s on s.id = r.subject_id and s.owner_id = r.owner_id
where s.name = '3C Water Cycle Trial'
order by r.created_at desc limit 1;
```

## Structure-aware analysis

`src/lib/analysis/outline.ts` derives each document's section headings and page spans from its stored chunks, without a model. It ignores structural labels such as "Key points", page numbers and repeated headers or footers. Long PDFs are offered as page ranges made of whole sections; a page shared by two sections appears in both parts. Each request sends the outline with a status per section (`included`, `partial`, `later` for a section left to the next part, or `continues` for the tail of a section analysed earlier), labels every passage with its sections, and gives existing topics short labels with their parent and a brief summary. The instructions ask for one topic per genuine learning unit, author-stated objectives, concepts kept inside topics, and prerequisites only where the material states them. The selection hash uses `topics-v2`, so earlier results are kept and a new run produces a separate draft for review. See [analysis evaluation](ANALYSIS_EVALUATION.md).
