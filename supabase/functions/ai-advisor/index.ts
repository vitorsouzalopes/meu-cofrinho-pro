import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * Função determinística para cálculo de planejamento (integrada na Edge Function)
 */
function calcularPlanejamentoDeterministico(targetAmount: number, currentAmount: number, monthly: number) {
  const target = Math.max(0, Number(targetAmount) || 0);
  const current = Math.max(0, Number(currentAmount) || 0);
  const contribution = Math.max(0, Number(monthly) || 0);

  if (current >= target) return { months: 0, feasible: true };
  if (contribution <= 0) return { months: Infinity, feasible: false };

  const remaining = target - current;
  const months = Math.ceil(remaining / contribution);
  return { months, feasible: true };
}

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
    const { message } = await req.json();

    if (!message) {
      return new Response(JSON.stringify({ error: "Message is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. Fetch user financial data securely server-side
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

    // 3. Calculate Financial Snapshot and Planning Calculations
    const totalSalary = Number(salary?.amount || 0);
    const totalExtra = (extraIncomes || []).reduce((s, e) => s + Number(e.amount || 0), 0);
    const totalIncome = totalSalary + totalExtra;

    const totalAccounts = (accounts || []).reduce((s, a) => s + Number(a.amount || a.valor || 0), 0);
    const totalDebts = (debts || []).reduce((s, d) => s + Number(d.parcela_mensal || 0), 0);
    const totalGoals = (goals || []).reduce((s, g) => s + Number(g.monthly_amount || 0), 0);
    const disposable = totalIncome - totalAccounts - totalDebts - totalGoals;

    // Detect if user asked for a specific financial plan / goal calculation
    const amountMatch = message.match(/R\$\s?(\d+([.,]\d+)?)|(\d+([.,]\d+)?)/);
    const targetAmount = amountMatch ? parseFloat(amountMatch[0].replace("R$", "").replace(/\./g, "").replace(",", ".")) : null;

    let planningMathResult = null;
    if (targetAmount && (message.toLowerCase().includes("juntar") || message.toLowerCase().includes("comprar") || message.toLowerCase().includes("meta") || message.toLowerCase().includes("planejar"))) {
      const suggestedMonthly = Math.max(100, Math.round(disposable * 0.5));
      const plan = calcularPlanejamentoDeterministico(targetAmount, 0, suggestedMonthly);
      planningMathResult = {
        targetAmount,
        suggestedMonthlyContribution: suggestedMonthly,
        estimatedMonths: plan.months,
        isFeasible: suggestedMonthly <= disposable && disposable > 0
      };
    }

    const financialContext = {
      userName: profile?.display_name || "Usuário",
      referenceMonth: currentMonthYear,
      income: { salary: totalSalary, extra: totalExtra, total: totalIncome },
      expenses: { essentialAccounts: totalAccounts, debtInstallments: totalDebts, savingsGoals: totalGoals },
      disposableIncome: disposable,
      planningMathResult
    };

    // 4. Call LLM (Gemini 1.5 Flash) with deterministic financial context
    let aiReply = "";

    if (GEMINI_API_KEY) {
      const systemPrompt = `Você é o Consultor Financeiro IA do Cofrinho Pro, especialista em planejamento financeiro personalizado.
Contexto financeiro do usuário em JSON:
${JSON.stringify(financialContext, null, 2)}

Responda à pergunta do usuário de forma profissional, estruturada em português. Se houver 'planningMathResult', apresente os cenários calculados de forma clara (aporte sugerido e prazo), explicando a viabilidade com base no dinheiro livre. Nunca invente dados numéricos além dos fornecidos.`;

      const geminiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            { role: "user", parts: [{ text: `${systemPrompt}\n\nSolicitação do usuário: ${message}` }] }
          ]
        })
      });

      const geminiJson = await geminiRes.json();
      aiReply = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "Desculpe, não consegui processar seu plano no momento.";
    } else {
      if (planningMathResult) {
        aiReply = `Plano de Planejamento Financeiro Calculado:
• **Objetivo:** R$ ${planningMathResult.targetAmount.toFixed(2)}
• **Aporte Sugerido:** R$ ${planningMathResult.suggestedMonthlyContribution.toFixed(2)}/mês
• **Prazo Estimado:** ${planningMathResult.estimatedMonths} meses
• **Viabilidade:** ${planningMathResult.isFeasible ? "Viável dentro da sua capacidade de economia." : "Requer ajuste orçamentário."}`;
      } else {
        aiReply = `Olá ${financialContext.userName}! Seu dinheiro livre atual é R$ ${disposable.toFixed(2)}. Como posso te ajudar a planejar suas metas hoje?`;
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
