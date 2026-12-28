import type { Tables } from "@/integrations/supabase/types";

type Account = Tables<"accounts">;

export interface FinanceSummary {
  totalRenda: number;
  totalDespesas: number;
  totalDividas: number;
  saldoDisponivel: number;
  contasDoMes: any[];
}

/**
 * 📅 Regra de Filtragem por Mês/Ano
 */
export function filtrarContasPorMes(contas: any[], mes: number, ano: number) {
  return contas.filter(c => {
    if (!c.vencimento && !c.month_year && !c.start_date) return false;
    
    // Tenta pegar a data de várias fontes (vencimento, month_year ou start_date)
    const dataStr = c.vencimento || (c.month_year ? `${c.month_year}-01` : c.start_date);
    const d = new Date(dataStr);
    
    return d.getMonth() === mes && d.getFullYear() === ano;
  });
}

/**
 * 🔁 Sincronização Automática de Dívidas
 * Transforma templates de dívida em instâncias de conta para o cálculo
 */
export function sincronizarDividas(contas: any[], dividas: any[]) {
  // Retorna apenas a lista de contas/instâncias reais.
  // Não geramos mais dívidas virtuais a partir dos templates de dívida.
  return [...contas];
}

/**
 * 🎯 Resolve a lista final de contas do mês, unindo instâncias e templates sem duplicar.
 * Prioridade: Instância > Template
 */
export function resolverContasDoMes(instancias: any[], templates: any[], currentMonthYear: string) {
  // Une instâncias e templates sem duplicar.
  // Prioridade: Instância > Template
  const merged = templates.map((t) => {
    const inst = instancias.find((i) => i.parent_id === t.id);
    return inst || t;
  });

  const orphans = instancias.filter((i) => !i.parent_id);
  
  return [...merged, ...orphans];
}

/**
 * 💰 Cálculo de Totais (Regra: Salário -> Contas -> Dívidas -> Metas -> Dinheiro Livre)
 */
export function calcularTotaisFinanceiros({
  salario = 0,
  extra = 0,
  contas = [],
  dividas = [],
  metas = []
}: {
  salario?: number;
  extra?: number;
  contas?: any[];
  dividas?: any[];
  metas?: any[];
}) {
  const totalContas = contas
    .filter(c => c.tipo !== "divida" && c.billing_type !== "debt")
    .reduce((s, c) => s + Number(c.valor || c.amount || 0), 0);

  const totalDividas = dividas.reduce((s, d) => s + Number(d.valor || d.amount || d.parcelaMensal || 0), 0);

  const totalMetas = metas.reduce((s, m) => s + Number(m.monthly_amount || m.valorMensal || 0), 0);

  const renda = Number(salario) + Number(extra);
  const gastosObrigatorios = totalContas + totalDividas;
  const dinheiroLivre = renda - gastosObrigatorios - totalMetas;

  return {
    renda,
    gastos: gastosObrigatorios,
    totalMetas,
    disponivel: dinheiroLivre, // Agora representa o "Dinheiro Livre"
    totalContas,
    totalDividas
  };
}

export interface PatrimonioInput {
  ativosBens?: { amount: number; type: string }[]; // Caixa, Poupança, Imóveis, Veículos
  investimentos?: { amount: number; current_amount?: number }[]; // Investimentos cadastrados
  dividas?: { valor_restante?: number; amount?: number }[]; // Saldo devedor restante
}

/**
 * 🏛️ Cálculo de Patrimônio Líquido (Ativos Totais - Passivos Totais)
 * Ativos = Bens (Caixa, Poupança, Imóveis) + Investimentos
 * Passivos = Apenas o saldo restante das dívidas (sem duplicar contas correntes)
 */
export function calcularPatrimonioLiquido({
  ativosBens = [],
  investimentos = [],
  dividas = []
}: PatrimonioInput) {
  const parseNum = (v: any) => {
    const n = Number(v);
    return isNaN(n) ? 0 : n;
  };

  const totalBensAtivos = ativosBens.reduce((sum, item) => sum + Math.max(0, parseNum(item?.amount)), 0);

  const totalInvestimentos = investimentos.reduce((sum, inv) => {
    const rawVal = inv?.current_amount !== undefined && inv?.current_amount !== null
      ? inv.current_amount
      : inv?.amount;
    return sum + Math.max(0, parseNum(rawVal));
  }, 0);

  const totalAtivos = Math.round((totalBensAtivos + totalInvestimentos) * 100) / 100;
  const totalPassivos = Math.round(dividas.reduce((sum, d) => sum + Math.max(0, parseNum(d?.valor_restante ?? d?.amount)), 0) * 100) / 100;
  const patrimonioLiquido = Math.round((totalAtivos - totalPassivos) * 100) / 100;

  return {
    totalAtivos,
    totalBensAtivos: Math.round(totalBensAtivos * 100) / 100,
    totalInvestimentos: Math.round(totalInvestimentos * 100) / 100,
    totalPassivos,
    patrimonioLiquido
  };
}
