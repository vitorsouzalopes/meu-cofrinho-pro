begin;

update storage.buckets
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf']
where id = 'receipts';

-- Only the authenticated Edge Function writes receipts using its server client.
-- Existing signed reads and deletes remain governed by the ownership policies.
create policy "Receipts require server upload" on storage.objects
as restrictive for insert to anon, authenticated
with check (bucket_id <> 'receipts');

create policy "Receipts require server replacement" on storage.objects
as restrictive for update to anon, authenticated
using (bucket_id <> 'receipts') with check (bucket_id <> 'receipts');

commit;
