# AI index sync (implemented against the deployed AI service)

AI endpoints used (all with `X-API-Key`, backend only):
- `PUT /index/{document_type}/{document_id}`  body `{ "text": str, "metadata": {..} }`
- `DELETE /index/{document_type}/{document_id}`
- `POST /index/rebuild` body `{ "documents": [{ "document_type", "document_id", "text", "metadata" }] }` (upsert only)

`document_id` is always the real Mongo `_id` string. Code: `src/common/service/ai-sync.service.ts`.

## What is indexed
- apartment: only `status = active`. metadata: `document_type, document_id, status:"active", price, gender_policy, university?, city?`
- bed: only `available` beds of an active property. metadata adds `property_id`, `status:"available"`.
- faq: only `isActive`. metadata: `document_type, document_id, language`.
- The address, phone and coordinates are never sent.

## When it syncs (fire and forget, a failure is only logged)
property update / room / bed changes (active properties only), admin approve, property delete/archive,
booking approve / cancel (bed held or released), move-out, FAQ create / update / delete.

## First load
`POST /assistant/sync` (admin). It upserts all active data and returns counts. It reports the AI error (e.g. 422 detail in the server log).

## To confirm with the AI developer
1. Metadata value types: we send numbers (`price`) as numbers. If `/index` returns 422, the log shows which field.
2. For beds, `available_only` must match our `status:"available"` metadata (check `app/retrieval.py`).
3. The old sample ids (P001..., B..., FAQ ids) must be deleted from the index by the AI side; rebuild never deletes.
