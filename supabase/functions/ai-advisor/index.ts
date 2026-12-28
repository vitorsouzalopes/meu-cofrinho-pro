import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const SUPA_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY");

    // 1. Validate user JWT
    const supabaseClient = createClient(SUPA_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userErr } = await supabaseClient.auth.getUser();

    if (userErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized user" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = user.id;
    const { message, history } = await req.json();

    if (!message) {
      return new Response(JSON.stringify({ error: "Message is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Fetch user financial data using Service Role client (secure server-side)
    const adminSupabase = createClient(SUPA_URL, SERVICE_KEY);
    const today = new Date();
    const currentMonthYear = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

    const [
      { data: profile },
      { data: accounts },
      { data: salary },
      { data: extraIncomes },
      { data: goals },
      { data: debts },
      { data: investments },
      { data: expenses }
    ] = await Promise.all([
      adminSupabase.from("profiles").select("*").eq("id", userId).single(),
      adminSupabase.from("accounts").select("*").eq("user_id", userId).eq("month_year", currentMonthYear),
      adminSupabase.from("salary" as any).select("*").eq("user_id", userId).eq("month_year", currentMonthYear).maybeSingle(),
      adminSupabase.from("extra_income").select("*").eq("user_id", userId).eq("month_year", currentMonthYear),
      adminSupabase.from("goals" as any).select("*").eq("user_id", userId),
      adminSupabase.from("debts" as any).select("*").eq("user_id", userId),
      adminSupabase.from("investments").select("*").eq("user_id", userId),
      adminSupabase.from("expenses").select("*").eq("user_id", userId).gte("date", `${currentMonthYear}-01`),
    ]);

    // 3. Build Financial Snapshot context for LLM
    const totalSalary = Number(salary?.amount || 0);
    const totalExtra = (extraIncomes || []).reduce((s, e) => s + Number(e.amount || 0), 0);
    const totalIncome = totalSalary + totalExtra;

    const totalAccounts = (accounts || []).reduce((s, a) => s + Number(a.amount || a.valor || 0), 0);
    const totalDebts = (debts || []).reduce((s, d) => s + Number(d.parcela_mensal || 0), 0);
    const totalGoals = (goals || []).reduce((s, g) => s + Number(g.monthly_amount || 0), 0);
    const disposable = totalIncome - totalAccounts - totalDebts - totalGoals;

    const totalInvestments = (investments || []).reduce((s, i) => s + Number(i.current_amount || i.amount || 0), 0);
    const totalDebtsRemaining = (debts || []).reduce((s, d) => s + Number(d.valor_restante || 0), 0);
    const netWorth = totalInvestments - totalDebtsRemaining;

    const financialContext = {
      userName: profile?.display_name || "Usuário",
      referenceMonth: currentMonthYear,
      income: { salary: totalSalary, extra: totalExtra, total: totalIncome },
      expenses: { essentialAccounts: totalAccounts, debtInstallments: totalDebts, savingsGoals: totalGoals },
      disposableIncome: disposable,
      patrimony: { investments: totalInvestments, remainingDebt: totalDebtsRemaining, netWorth },
      activeGoalsCount: (goals || []).length,
      activeDebtsCount: (debts || []).length
    };

    // 4. Call LLM (Gemini 1.5 Flash) if key is configured, else fallback to intelligent deterministic advice
    let aiReply = "";

    if (GEMINI_API_KEY) {
      const systemPrompt = `Você é o Consultor Financeiro IA do Cofrinho Pro, uma fintech de planejamento financeiro pessoal de alto padrão.
Analise a seguinte situação financeira real do usuário em JSON:
${JSON.stringify(financialContext, null, 2)}

Responda à pergunta do usuário de forma profissional, objetiva, empática e estruturada em português. Forneça análises numéricas quando pertinente. Nunca invente dados que não estejam no contexto. Se faltarem dados, reconheça com transparência.`;

      const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            { role: "user", parts: [{ text: `${systemPrompt}\n\nPergunta do usuário: ${message}` }] }
          ]
        })
      });

      const geminiJson = await geminiRes.json();
      aiReply = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "Desculpe, não consegui processar sua análise no momento.";
    } else {
      // Fallback deterministic intelligent response
      const isPurchase = message.toLowerCase().includes("comprar") || message.toLowerCase().includes("posso");
      if (isPurchase) {
        aiReply = `Análise baseada no seu orçamento de ${currentMonthYear}:
• **Renda Total:** R$ ${totalIncome.toFixed(2)}
• **Dinheiro Livre Atual:** R$ ${disponivel.toFixed(2)}
• **Parecer:** ${disponivel > 0 ? "Você possui margem livre, mas avalie se a compra impacta suas metas de longo prazo." : "Seu orçamento está comprometido no momento. Evite novas despesas."}`;
      } else {
        aiReply = `Olá ${financialContext.userName}! Analisando suas finanças para ${currentMonthYear}:
• **Patrimônio Líquido:** R$ ${netWorth.toFixed(2)}
• **Dinheiro Livre:** R$ ${disponivel.toFixed(2)}
• **Metas Ativas:** ${financialContext.activeGoalsCount}
Como posso te ajudar a otimizar seus investimentos ou planejar suas economias hoje?`;
      }
    }

    return new Response(JSON.stringify({ ok: true, reply: aiReply }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (e: any) {
    console.error("[ai-advisor] Error:", e);
    return new Response(JSON.stringify({ ok: false, error: e.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
