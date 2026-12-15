import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getReceiptFormat, maxReceiptBytes, readReceiptBody } from "./receipt-file.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-receipt-id, x-receipt-type",
  "Content-Type": "application/json",
};

const json = (body: object, status: number) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json({ error: "Método inválido." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return json({ error: "Serviço de comprovantes indisponível." }, 503);

    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
    if (!token) return json({ error: "Sessão não autenticada." }, 401);
    const admin = createClient(url, key);
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return json({ error: "Sessão não autenticada." }, 401);

    const id = request.headers.get("x-receipt-id");
    const type = request.headers.get("x-receipt-type");
    if (!id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
        || (type !== "bill" && type !== "expense") || !request.body) {
      return json({ error: "Comprovante ou lançamento inválido." }, 400);
    }
    if (Number(request.headers.get("content-length")) > maxReceiptBytes) {
      return json({ error: "O comprovante excede 5 MB." }, 413);
    }

    const table = type === "bill" ? "accounts" : "expenses";
    const { data: entry, error: entryError } = await admin.from(table)
      .select("id").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (entryError) return json({ error: "Não foi possível consultar o lançamento." }, 500);
    if (!entry) return json({ error: "Lançamento indisponível." }, 404);

    const bytes = await readReceiptBody(request.body);
    if (!bytes) return json({ error: "O comprovante excede 5 MB." }, 413);
    const format = getReceiptFormat(bytes);
    if (!format) return json({ error: "Selecione um comprovante JPG, PNG ou PDF válido." }, 415);

    const path = `receipts/${user.id}/${id}-${crypto.randomUUID()}.${format.extension}`;
    const bucket = admin.storage.from("receipts");
    const { error: uploadError } = await bucket.upload(path, bytes, {
      contentType: format.contentType,
      upsert: false,
    });
    if (uploadError) return json({ error: "Não foi possível enviar o comprovante." }, 500);

    const { data: updated, error: updateError } = await admin.from(table)
      .update({ receipt_url: path })
      .eq("id", id).eq("user_id", user.id)
      .select("id").maybeSingle();
    if (updateError || !updated) {
      const { error: cleanupError } = await bucket.remove([path]);
      if (cleanupError) console.error("[upload-receipt] Could not remove unattached receipt.");
      return json({ error: "Não foi possível vincular o comprovante." }, 500);
    }
    return json({ ok: true }, 200);
  } catch {
    console.error("[upload-receipt] Unexpected upload failure.");
    return json({ error: "Não foi possível salvar o comprovante." }, 500);
  }
});
