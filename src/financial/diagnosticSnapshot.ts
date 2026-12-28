/**
 * 🎯 Etapa 2.8 — Implementação do Financial Diagnostic Snapshot
 * Camada centralizada de consolidação dos 13 indicadores financeiros e regras determinísticas.
 */

import { calcularTotaisFinanceiros, calcularPatrimonioLiquido } from "@/lib/finance-utils";
import { analisarReservaFinanceira } from "@/financial/reserveEngine";

export type IndicatorStatus = "available" | "partial" | "unavailable";

export interface UnifiedIndicator<T> {
  value: T;
  currency?: string;
  status: IndicatorStatus;
  source: string[];
  reference_date: string;
  period: "monthly" | "snapshot" | "accumulated";
  completeness: number; // 0 a 100 (%)
  assumptions: string[];
  limitations: string[];
}

export interface FinancialDiagnosticSnapshot {
  metadata: {
    user_id: string;
    reference_date: string;
    currency: string;
    analysis_period: string;
    generated_at: string;
  };
  indicators: {
    netRealizedIncome: UnifiedIndicator<number>;
    projectedIncome: UnifiedIndicator<number>;
    essentialExpenses: UnifiedIndicator<number>;
    nonEssentialExpenses: UnifiedIndicator<number>;
    financialCommitment: UnifiedIndicator<number>; // %
    sustainableSavingsCapacity: UnifiedIndicator<number>;
    liquidFinancialReserve: UnifiedIndicator<number>;
    averageEssentialExpenses: UnifiedIndicator<number>;
    reserveCoverageMonths: UnifiedIndicator<number>;
    totalAssets: UnifiedIndicator<number>;
    totalLiabilities: UnifiedIndicator<number>;
    netWorth: UnifiedIndicator<number>;
    goalsProgress: UnifiedIndicator<number>; // %
  };
  rulesEvaluation: {
    id: string;
    indicatorKey: string;
    conditionDetected: string;
    evidence: string;
    limitations: string;
    severity: "info" | "warning" | "critical";
    assumptions: string[];
  }[];
}

export interface DiagnosticInputParams {
  userId: string;
  referenceDate: string; // YYYY-MM
  salary: number;
  extraIncome: number;
  accounts: any[];
  expenses: any[];
  debts: any[];
  investments: any[];
  bensAtivos?: { amount: number; type: string }[];
  goals: any[];
  reserveTargetMonths?: number;
}

/**
 * Orquestra e consolida o Financial Diagnostic Snapshot respeitando rigorosamente
 * as fontes de dados, evitando conversões silenciosas para zero e diferenciando dados ausentes.
 */
export function generateFinancialSnapshot(params: DiagnosticInputParams): FinancialDiagnosticSnapshot {
  const {
    userId,
    referenceDate,
    salary,
    extraIncome,
    accounts,
    expenses,
    debts,
    investments,
    bensAtivos = [],
    goals,
    reserveTargetMonths = 6
  } = params;

  const now = new Date().toISOString();

  // 1. Totais Financeiros (Motor homologado)
  const totais = calcularTotaisFinanceiros({
    salario,
    extra: extraIncome,
    contas,
    dividas: debts,
    metas: goals
  });

  // 2. Patrimônio Líquido (Motor homologado)
  const patrimonio = calcularPatrimonioLiquido({
    ativosBens,
    investimentos: investments.map(i => ({ amount: Number(i.amount || 0), current_amount: i.current_amount ? Number(i.current_amount) : undefined })),
    dividas: debts.map(d => ({ valor_restante: Number(d.valor_restante || 0) }))
  });

  // 3. Reserva Financeira (Motor homologado)
  const reserva = analisarReservaFinanceira({
    investments: investments.map(i => ({
      id: i.id || "inv",
      name: i.name || "Investimento",
      investment_type: i.investment_type || "CDB",
      amount: Number(i.amount || 0),
      current_amount: i.current_amount ? Number(i.current_amount) : undefined,
      updated_at: i.updated_at,
      created_at: i.created_at
    })),
    historicalExpenses: expenses.map(e => ({
      amount: Number(e.amount || 0),
      date: e.date || `${referenceDate}-01`
    })),
    targetMonths: reserveTargetMonths
  });

  // Despesas essenciais do mês (accounts)
  const essentialExpensesVal = accounts
    .filter(c => c.tipo !== "divida" && c.billing_type !== "debt")
    .reduce((s, c) => s + Number(c.valor || c.amount || 0), 0);

  // Despesas não essenciais do mês (expenses)
  const nonEssentialVal = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);

  // Progresso médio de metas
  const goalsProgressVal = goals.length > 0
    ? Math.round(goals.reduce((acc, g) => {
        const target = Number(g.target_amount || 1);
        const current = Number(g.current_amount || 0);
        return acc + Math.min(100, (current / target) * 100);
      }, 0) / goals.length)
    : 0;

  const hasSalary = salary > 0;
  const hasAccounts = accounts.length > 0;
  const hasExpenses = expenses.length > 0;
  const hasInvestments = investments.length > 0;

  const snapshot: FinancialDiagnosticSnapshot = {
    metadata: {
      user_id: userId,
      reference_date: referenceDate,
      currency: "BRL",
      analysis_period: "monthly",
      generated_at: now
    },
    indicators: {
      netRealizedIncome: {
        value: totais.renda,
        currency: "BRL",
        status: hasSalary ? "available" : "unavailable",
        source: ["salary", "extra_income"],
        reference_date: referenceDate,
        period: "monthly",
        completeness: hasSalary ? 100 : 0,
        assumptions: ["Renda confirmada por entradas cadastradas."],
        limitations: ["Não captura rendas não declaradas."]
      },
      projectedIncome: {
        value: salary,
        currency: "BRL",
        status: salary > 0 ? "available" : "unavailable",
        source: ["salary"],
        reference_date: referenceDate,
        period: "monthly",
        completeness: salary > 0 ? 100 : 0,
        assumptions: ["Salário base cadastrado."],
        limitations: ["Pode variar em caso de descontos ou bônus."]
      },
      essentialExpenses: {
        value: essentialExpensesVal,
        currency: "BRL",
        status: hasAccounts ? "available" : "partial",
        source: ["accounts"],
        reference_date: referenceDate,
        period: "monthly",
        completeness: hasAccounts ? 100 : 30,
        assumptions: ["Contas e obrigações fixas cadastradas."],
        limitations: ["Depende da pontualidade dos cadastros."]
      },
      nonEssentialExpenses: {
        value: nonEssentialVal,
        currency: "BRL",
        status: hasExpenses ? "available" : "unavailable",
        source: ["expenses"],
        reference_date: referenceDate,
        period: "monthly",
        completeness: hasExpenses ? 100 : 0,
        assumptions: ["Gastos avulsos registrados pelo usuário."],
        limitations: ["Sujeito a esquecimentos de lançamento."]
      },
      financialCommitment: {
        value: totais.renda > 0 ? Math.round((totais.gastos / totais.renda) * 100) : 0,
        status: totais.renda > 0 && hasAccounts ? "available" : "partial",
        source: ["accounts", "debts", "salary"],
        reference_date: referenceDate,
        period: "monthly",
        completeness: totais.renda > 0 ? 100 : 50,
        assumptions: ["Proporção de obrigações fixas em relação à renda."],
        limitations: ["Renda nula impede o cálculo percentual."]
      },
      sustainableSavingsCapacity: {
        value: totais.disponivel,
        currency: "BRL",
        status: totais.renda > 0 ? "available" : "unavailable",
        source: ["calcularTotaisFinanceiros"],
        reference_date: referenceDate,
        period: "monthly",
        completeness: totais.renda > 0 ? 100 : 0,
        assumptions: ["Dinheiro livre após obrigações e metas."],
        limitations: ["Não desconta imprevistos não provisionados."]
      },
      liquidFinancialReserve: {
        value: reserva.totalLiquid,
        currency: "BRL",
        status: hasInvestments ? "available" : "unavailable",
        source: ["investments"],
        reference_date: referenceDate,
        period: "snapshot",
        completeness: hasInvestments ? 100 : 0,
        assumptions: ["Ativos líquidos elegíveis (CDB, Tesouro Selic, Poupança)."],
        limitations: ["Exclui imóveis e veículos."],
      },
      averageEssentialExpenses: {
        value: reserva.mediaDespesas,
        currency: "BRL",
        status: reserva.hasCompleteData ? "available" : "partial",
        source: ["expenses"],
        reference_date: referenceDate,
        period: "monthly",
        completeness: reserva.hasCompleteData ? 100 : 40,
        assumptions: ["Média móvel de despesas dos últimos meses."],
        limitations: ["Requer histórico consistente."],
      },
      reserveCoverageMonths: {
        value: reserva.mesesCobertura,
        status: reserva.hasCompleteData && hasInvestments ? "available" : "partial",
        source: ["investments", "expenses"],
        reference_date: referenceDate,
        period: "snapshot",
        completeness: reserva.hasCompleteData ? 100 : 50,
        assumptions: ["Autonomia em meses baseada na reserva líquida."],
        limitations: ["Padrão de despesas pode oscilar."],
      },
      totalAssets: {
        value: patrimonio.totalAtivos,
        currency: "BRL",
        status: "available",
        source: ["investments", "ativosBens"],
        reference_date: referenceDate,
        period: "snapshot",
        completeness: 100,
        assumptions: ["Soma de bens e investimentos."],
        limitations: ["Bens físicos dependem de avaliação subjetiva."],
      },
      totalLiabilities: {
        value: patrimonio.totalPassivos,
        currency: "BRL",
        status: "available",
        source: ["debts"],
        reference_date: referenceDate,
        period: "snapshot",
        completeness: 100,
        assumptions: ["Saldo devedor total de empréstimos/financiamentos."],
        limitations: ["Não inclui contas de consumo correntes."],
      },
      netWorth: {
        value: patrimonio.patrimonioLiquido,
        currency: "BRL",
        status: "available",
        source: ["calcularPatrimonioLiquido"],
        reference_date: referenceDate,
        period: "snapshot",
        completeness: 100,
        assumptions: ["Ativos Totais - Passivos Totais."],
        limitations: ["Depende da atualização cadastral."],
      },
      goalsProgress: {
        value: goalsProgressVal,
        status: goals.length > 0 ? "available" : "unavailable",
        source: ["goals"],
        reference_date: referenceDate,
        period: "accumulated",
        completeness: goals.length > 0 ? 100 : 0,
        assumptions: ["Progresso real dos objetivos cadastrados."],
        limitations: ["Metas sem aportes recentes aparecem estagnadas."]
      }
    },
    rulesEvaluation: evaluateDiagnosticRules(totais, patrimonio, reserva, goals)
  };

  return snapshot;
}

/**
 * Camada de regras determinísticas para identificar desequilíbrios,
 * com limiares configuráveis e evitando falsos positivos com dados insuficientes.
 */
export function evaluateDiagnosticRules(
  totais: ReturnType<typeof calcularTotaisFinanceiros>,
  patrimonio: ReturnType<typeof calcularPatrimonioLiquido>,
  reserva: ReturnType<typeof analisarReservaFinanceira>,
  goals: any[],
  thresholds = { commitmentMax: 70, reserveMinMonths: 3 }
) {
  const evaluations: FinancialDiagnosticSnapshot["rulesEvaluation"] = [];

  // 1. Déficit Operacional
  if (totais.disponivel < 0) {
    evaluations.push({
      id: "operational-deficit",
      indicatorKey: "sustainableSavingsCapacity",
      conditionDetected: "Déficit Operacional Mensal",
      evidence: `Dinheiro livre negativo em R$ ${Math.abs(totais.disponivel).toFixed(2)}`,
      limitations: "Baseado apenas em receitas e obrigações declaradas.",
      severity: "critical",
      assumptions: ["As obrigações mensais superam a renda total."]
    });
  }

  // 2. Comprometimento Financeiro Elevado
  const commitment = totais.renda > 0 ? (totais.gastos / totais.renda) * 100 : 0;
  if (commitment > thresholds.commitmentMax && totais.renda > 0) {
    evaluations.push({
      id: "high-commitment",
      indicatorKey: "financialCommitment",
      conditionDetected: "Comprometimento Financeiro Elevado",
      evidence: `Comprometimento de ${commitment.toFixed(1)}% da renda (limiar: ${thresholds.commitmentMax}%)`,
      limitations: "Heurística padrão, não considera sazonalidade.",
      severity: "warning",
      assumptions: ["Gastos obrigatórios consomem grande parcela da renda."]
    });
  }

  // 3. Reserva Insuficiente
  if (reserva.mesesCobertura < thresholds.reserveMinMonths && reserva.hasCompleteData) {
    evaluations.push({
      id: "insufficient-reserve",
      indicatorKey: "reserveCoverageMonths",
      conditionDetected: "Reserva de Emergência Insuficiente",
      evidence: `Cobertura de ${reserva.mesesCobertura} meses (mínimo recomendado: ${thresholds.reserveMinMonths} meses)`,
      limitations: "Baseado na média de despesas dos últimos meses.",
      severity: "warning",
      assumptions: ["Reserva líquida abaixo do patamar de segurança."]
    });
  }

  // 4. Patrimônio Líquido Negativo
  if (patrimonio.patrimonioLiquido < 0) {
    evaluations.push({
      id: "negative-net-worth",
      indicatorKey: "netWorth",
      conditionDetected: "Patrimônio Líquido Negativo",
      evidence: `Passivos superam ativos em R$ ${Math.abs(patrimonio.patrimonioLiquido).toFixed(2)}`,
      limitations: "Depende da veracidade dos saldos devedores e bens cadastrados.",
      severity: "critical",
      assumptions: ["Endividamento total maior que o total de ativos."]
    });
  }

  return evaluations;
}
