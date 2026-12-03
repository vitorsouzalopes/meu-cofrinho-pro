import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function getBrasiliaDate(): { todayStr: string; todayDay: number; currentMonthYear: string; nextMonthYear: string; daysInCurrentMonth: number } {
  const now = new Date();
  // Adjust to Brasilia time (UTC-3)
  const brDate = new Date(now.getTime() - 3 * 3600 * 1000);
  const year = brDate.getUTCFullYear();
  const month = brDate.getUTCMonth() + 1;
  const day = brDate.getUTCDate();

  const monthStr = String(month).padStart(2, "0");
  const todayStr = `${year}-${monthStr}-${String(day).padStart(2, "0")}`;
  const currentMonthYear = `${year}-${monthStr}`;
  const daysInCurrentMonth = new Date(year, month, 0).getDate();

  let nextYear = year;
  let nextMonth = month + 1;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear++;
  }
  const nextMonthYear = `${nextYear}-${String(nextMonth).padStart(2, "0")}`;

  return { todayStr, todayDay: day, currentMonthYear, nextMonthYear, daysInCurrentMonth };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Security check: Verify Authorization header (must be Service Role or valid anon/bearer)
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized: Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (!SERVICE_KEY || req.headers.get("Authorization") !== `Bearer ${SERVICE_KEY}`) {
      return new Response("Unauthorized", { status: 401 });
    }
    const supabase = createClient(SUPA_URL, SERVICE_KEY);

    let target_user_id: string | null = null;
    try {
      const body = await req.json();
      target_user_id = body?.user_id ?? null;
    } catch { /* ignore */ }

    const { todayDay, currentMonthYear, nextMonthYear, daysInCurrentMonth } = getBrasiliaDate();

    // Query distinct user_ids with FCM tokens registered
    let tokensQuery = supabase.from("fcm_tokens").select("user_id");
    if (target_user_id) {
      tokensQuery = tokensQuery.eq("user_id", target_user_id);
    }

    const { data: tokens, error: tokenErr } = await tokensQuery;
    if (tokenErr) throw tokenErr;

    const userIds = Array.from(new Set((tokens ?? []).map((t: any) => t.user_id)));
    if (userIds.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0, message: "No registered FCM users" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let sentCount = 0;
    const results: any[] = [];

    for (const uid of userIds) {
      const columns = "id,parent_id,paid,amount,due_day,month_year,billing_type";
      const [instances, templates] = await Promise.all([
        supabase.from("accounts").select(columns).eq("user_id", uid)
          .eq("is_template", false).in("month_year", [currentMonthYear, nextMonthYear]),
        supabase.from("accounts").select(columns).eq("user_id", uid)
          .eq("is_template", true).eq("billing_type", "monthly"),
      ]);
      if (instances.error) throw instances.error;
      if (templates.error) throw templates.error;
      const overdueAccs = [];
      const dueTodayAccs = [];
      const dueSoonAccs = [];
      for (const month of [currentMonthYear, nextMonthYear]) {
        const rows = instances.data.filter(row => row.month_year === month);
        const represented = new Set(rows.map(row => row.parent_id));
        const pending = [...rows, ...templates.data.filter(row => !represented.has(row.id))];
        const [year, monthNumber] = month.split("-").map(Number);
        const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
        for (const row of pending) {
          if (row.paid || row.due_day < 1 || !row.due_day) continue;
          const due = Date.UTC(year, monthNumber - 1, Math.min(row.due_day, lastDay));
          const days = (due - Date.parse(todayStr)) / 86400000;
          if (days < 0) overdueAccs.push(row);
          else if (days === 0) dueTodayAccs.push(row);
          else if (days <= 2) dueSoonAccs.push(row);        }
      }

      const totalItems = overdueAccs.length + dueTodayAccs.length + dueSoonAccs.length;
      if (totalItems === 0) continue;

      let title = "🐷 Lembrete do Cofrinho";
      let bodyText = "";

      if (overdueAccs.length > 0) {
        const sum = overdueAccs.reduce((s, a) => s + Number(a.amount || 0), 0);
        title = "⚠️ Contas Atrasadas!";
        bodyText = `Você possui ${overdueAccs.length} conta(s) atrasada(s) somando R$ ${sum.toFixed(2)}.`;
      } else if (dueTodayAccs.length > 0) {
        const sum = dueTodayAccs.reduce((s, a) => s + Number(a.amount || 0), 0);
        title = "⏰ Vencimento Hoje!";
        bodyText = `${dueTodayAccs.length} conta(s) vence(m) hoje (Total: R$ ${sum.toFixed(2)}). Abra para conferir.`;
      } else if (dueSoonAccs.length > 0) {
        title = "📅 Contas a Vencer em Breve";
        bodyText = `Você tem ${dueSoonAccs.length} conta(s) a vencer nos próximos dias.`;
      }

      try {
        const fcmRes = await fetch(`${SUPA_URL}/functions/v1/send-fcm`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SERVICE_KEY}`,
            apikey: SERVICE_KEY,
          },
          body: JSON.stringify({
            user_id: uid,
            title,
            body: bodyText,
            url: "/expenses",
          }),
        });

        const fcmJson = await fcmRes.json();
        if (fcmRes.ok && fcmJson.skipped) continue;
        if (fcmRes.ok && fcmJson.success > 0) {          sentCount++;
          results.push({ uid, status: "sent", fcmJson });
        } else {
          results.push({ uid, status: "error", error: fcmJson });
        }
      } catch (e: any) {
        console.warn(`[due-accounts-reminder] Error calling send-fcm for user ${uid}:`, e);
        results.push({ uid, status: "failed", error: e.message });
      }
    }

    return new Response(
      JSON.stringify({ ok: results.every(row => row.status === "sent"), processedUsers: userIds.length, sent: sentCount, results }),      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e: any) {
    console.error("[due-accounts-reminder] Fatal error:", e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
