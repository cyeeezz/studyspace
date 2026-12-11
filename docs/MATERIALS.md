# Private learning materials

Milestone 3B accepts digital-text PDFs, UTF-8 TXT and pasted text for an authenticated user's active subject. Originals are kept in the private `study-materials` bucket. The demo stores only simulated selection metadata locally and previews authored sample text.

| Limit | Value |
| --- | --- |
| File | 3 MiB (3,145,728 bytes) |
| Batch | Five sequential requests, one per file |
| Subject | 30 registered documents |
| Pasted text | 120,000 UTF-16 code units and 480,000 request bytes |
| PDF | 40 pages, with a 15-second isolated extraction deadline |
| Any extracted text | 120,000 UTF-16 code units |

The file limit is below the Vercel Functions 4.5 MB request cap and Supabase's recommended 6 MB threshold for standard uploads. Request bodies are counted while streaming and only then assembled. PDF uploads require a PDF header and appropriate declared media type. TXT must decode as UTF-8 and exclude binary control characters. The server generates object keys from the owner and document UUIDs. It validates the original size and SHA-256 digest before processing or downloading it. [Vercel limits](https://vercel.com/docs/functions/limitations) · [Supabase standard uploads](https://supabase.com/docs/guides/storage/uploads/standard-uploads)

## Pipeline and source references

1. The server verifies the user, active subject and same-origin mutations. It registers the document, reusing a row for the same subject and SHA-256 digest.
2. Files upload to `owner-uuid/document-uuid/original` without upsert. Pasted text is stored on the owned document row. The original filename is display metadata.
3. An extraction request claims a two-minute lease. PDF.js reads text items by page in a worker thread with a bounded JavaScript heap and a 15-second deadline. The worker never renders pages or runs document scripts. TXT and paste preserve paragraphs and typography where UTF-8 permits. No extraction path calls inference.
4. Text is chunked deterministically at paragraphs, line breaks or word breaks where practical. Chunks are up to 1,600 UTF-16 code units with about 100–160 units of overlap. PDF chunks stay within one page. Offsets are relative to the normalised page or text source. IDs and ordinals persist with the records. The chunk size is a conservative source citation unit, independent of the model's much larger context limit.
5. A PostgreSQL transaction publishes the ordered chunks and the ready state together. The server-only `readReadyMaterialChunks` function verifies active subject ownership and retrieves up to five explicitly selected ready documents with stable chunk IDs. Future analysis can pass those chunks to the existing server inference client as untrusted source text and validate every proposed citation against the exact selected IDs before review. [PDF.js API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html)

Status progression is **Upload pending → Extracting text → Ready for analysis**, with failure and unsupported states for recoverable or invalid documents. Processing is synchronous. If a tab closes or the runtime is interrupted, return to Materials, wait for the lease to expire if needed, and select **Retry extraction**. If the original never reached Storage, selecting the same file resumes its registered slot. A stale worker cannot publish after a new worker claims the lease. Deletion marks the record for removal, removes the original, then deletes metadata and cascades chunks. **Finish removal** retries a partial deletion. There is no separate background queue or automatic sweep of abandoned uploads.

PDF.js extracts text order and line breaks as far as the source encoding permits. Unusual fonts and layouts, formulas, tables and diagrams may lose fidelity. Scanned and image-only PDFs need a digital source or pasted text. Locked PDFs need an unlocked copy. OCR and other office document formats are outside this milestone.

## Hosted status and migration setup

The owner reported successfully applying the migration and manually verifying an authenticated document upload and text extraction on the hosted project. The policy screenshot shows all seven expected named document and Storage policies. See the [remaining hosted checks](#remaining-hosted-security-checks) before signing off the backup.

### Applying to another development project

The existing personal workspace migration must already be applied. Use the intended Supabase **development** project.

1. Open the complete [private materials migration](../supabase/migrations/20261211000100_private_materials.sql). Copy the entire file, including `begin` and `commit`.
2. In Supabase, open **SQL Editor → New query**, paste the file and run it once with no selection. The script creates only the materials tables, related functions and policies, and the private bucket. If the dashboard reports an error, save the error text with personal identifiers removed before retrying.
3. In **Storage**, verify **study-materials** is listed as private. The migration sets a 3 MiB object limit and allows `application/pdf` and `text/plain`. Do not make the bucket public or add a broad catch-all policy.
4. Open a new SQL Editor query and run the following read-only inventory. Both tables should show row security enabled. The bucket should show `public = false`, and the named Storage policies should cover INSERT, SELECT and DELETE. Review any other general policies on `storage.objects` for unintended access.

   ```sql
   select relname, relrowsecurity
   from pg_class
   where oid in ('public.documents'::regclass, 'public.document_chunks'::regclass);

   select id, public, file_size_limit, allowed_mime_types
   from storage.buckets where id = 'study-materials';

   select policyname, cmd, roles
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects';
   ```

5. Verify the deployed project using the ordinary-account checks below. The SQL Editor uses elevated privileges for the inventory.

RLS covers document metadata and chunks. Composite foreign keys bind owners, subjects and documents. Storage allows only an authenticated user's registered path, with no update policy and deletion restricted to paths marked for removal. Downloads are authorised on the server and returned as private attachments. Hosted cross-account and anonymous denial, deletion and Storage cleanup passed on 11 December 2026.


## Remaining hosted security checks

All of these checks passed on 11 December 2026. Results are recorded in [security verification](SECURITY_VERIFICATION.md#hosted-checks-on-11-december-2026). Keep this procedure for any new hosted project.

Use two dedicated test accounts, A and B, in separate browser profiles. Use only freshly created test subjects and files. Keep credentials, identifiers and file contents out of shared results.

1. Run the schema inventory queries above individually. Confirm both document tables report RLS enabled, the bucket reports `public = false` and the size and MIME settings match. Inspect the policy results for any broad Storage policy that could also grant access to the bucket.
2. As A, create a test subject and upload a small digital PDF named `3B isolation sample A.pdf` with synthetic text. As B, use a different test subject and file. Confirm each account can open its own file, and each account's Materials list excludes the other test file. On A's test document, open its actions, right-click **Download original**, and choose **Copy link address**.
3. Paste A's copied link into B's signed-in browser. Expect a denial (normally HTTP 404) and no download. Repeat in reverse with B's link on A. Try A's link in a fresh signed-out browser and expect a denial (normally HTTP 401). To check the bare Storage endpoint, use the Supabase project URL and the test object's path shown in **Storage → study-materials**, and open `PROJECT_URL/storage/v1/object/public/study-materials/OBJECT_PATH` while signed out. Expect a denial and no file bytes. Do not create a signed URL to run this check.
4. In B's browser, open the Studyspace preview itself and open its developer console. With A's **synthetic test document** URL copied, run the snippet below. The browser supplies only B's current session. Expect HTTP 404. Afterwards, confirm A can still preview and download the test document. Never use a personal document URL in this check.

   ```js
   (async () => {
     const input = prompt('Paste the Download original link for Account A’s synthetic test file');
     if (!input) return;
     const url = new URL(input, location.origin);
     if (url.origin !== location.origin ||
         url.pathname !== '/account/materials/api' ||
         url.searchParams.get('action') !== 'download' ||
         !url.searchParams.get('subject') || !url.searchParams.get('id')) {
       throw new Error('Expected a Studyspace download link from this preview.');
     }
     url.searchParams.set('action', 'delete');
     const response = await fetch(url, { method: 'POST' });
     console.log('Cross-account deletion HTTP status:', response.status);
   })();
   ```

5. From A's own browser, delete only A's test file using the app's confirmation dialog. Confirm it disappears after refresh, and the old download link fails. In Supabase **Storage → study-materials**, refresh and confirm only that test object's path disappeared. In **Table Editor**, filter `documents.id` and `document_chunks.document_id` by the test document ID from the download URL. Both filters should return zero rows. Remove B's synthetic file the same way when the checks are complete.

Report pass or fail for each check and HTTP status where available. Testing a foreign deletion through the app checks the hosted application boundary. Direct ordinary-role Storage write denial is covered separately by the disposable SQL policy rehearsal.
