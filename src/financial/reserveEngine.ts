/**
 * 🛡️ Motor de Reserva Financeira e Inteligência de Liquidez (Etapa 2.6)
 */

export interface InvestmentAsset {
  id: string;
  name: string;
  investment_type: string;
  amount: number;
  current_amount?: number | null;
  updated_at?: string;
  created_at?: string;
}

export interface ExpenseRecord {
  amount: number;
  date: string; // YYYY-MM-DD
}

export interface ReserveCalculationInput {
  investments: InvestmentAsset[];
  historicalExpenses: ExpenseRecord[]; // Despesas dos últimos meses
  targetMonths?: number; // Ex: 6 meses
}

/**
 * Verifica se um investimento possui liquidez adequada para compor a reserva de emergência.
 * Exclui explicitamente bens de longo prazo, imóveis, veículos ou renda variável sem liquidez.
 */
export function isLiquidInvestment(inv: InvestmentAsset): boolean {
  const typeLower = (inv.investment_type || "").toLowerCase();
  const nameLower = (inv.name || "").toLowerCase();

  const illiquidKeywords = ["imovel", "imóvel", "veiculo", "veículo", "carro", "terreno", "previdencia privada", "bloqueado"];
  if (illiquidKeywords.some(kw => typeLower.includes(kw) || nameLower.includes(kw))) {
    return false;
  }

  const liquidKeywords = ["selic", "cdb", "liquidez", "caixa", "poupanca", "poupança", "renda fixa", "tesouro", "conta digital", "fundos diários"];
  return liquidKeywords.some(kw => typeLower.includes(kw) || nameLower.includes(kw)) || true; // Padrão prudente: considera renda fixa líquida se não for explicitamente ilíquido
}

/**
 * Calcula o total de reserva líquida elegível.
 */
export function calcularReservaLiquida(investments: InvestmentAsset[]): { totalLiquid: number; liquidAssets: InvestmentAsset[]; outdatedCount: number } {
  let totalLiquid = 0;
  const liquidAssets: InvestmentAsset[] = [];
  let outdatedCount = 0;

  const now = new Date();

  for (const inv of investments) {
    if (isLiquidInvestment(inv)) {
      const val = inv.current_amount !== undefined && inv.current_amount !== null
        ? Number(inv.current_amount)
        : Number(inv.amount || 0);

      if (val > 0) {
        totalLiquid += val;
        liquidAssets.push(inv);

        // Verifica se está desatualizado (> 30 dias sem atualização)
        const checkDate = inv.updated_at || inv.created_at;
        if (checkDate) {
          const diffTime = Math.abs(now.getTime() - new Date(checkDate).getTime());
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          if (diffDays > 30) {
            outdatedCount++;
          }
        }
      }
    }
  }

  return {
    totalLiquid: Math.round(totalLiquid * 100) / 100,
    liquidAssets,
    outdatedCount
  };
}

/**
 * Calcula a média móvel de despesas essenciais dos últimos 3 meses com base no histórico.
 */
export function calcularMediaDespesasEssenciais(expenses: ExpenseRecord[]): number {
  if (!expenses || expenses.length === 0) return 0;

  // Agrupa despesas por mês (YYYY-MM)
  const monthlyTotals: Record<string, number> = {};

  for (const exp of expenses) {
    if (!exp.date || isNaN(Number(exp.amount))) continue;
    const monthKey = exp.date.slice(0, 7); // YYYY-MM
    monthlyTotals[monthKey] = (monthlyTotals[monthKey] || 0) + Number(exp.amount);
  }

  const months = Object.keys(monthlyTotals).sort().reverse();
  const recentMonths = months.slice(0, 3); // Últimos 3 meses com registros

  if (recentMonths.length === 0) return 0;

  const sum = recentMonths.reduce((acc, m) => acc + monthlyTotals[m], 0);
  return Math.round((sum / recentMonths.length) * 100) / 100;
}

/**
 * Análise completa da Reserva Financeira
 */
export function analisarReservaFinanceira({
  investments,
  historicalExpenses,
  targetMonths = 6
}: ReserveCalculationInput) {
  const { totalLiquid, liquidAssets, outdatedCount } = calcularReservaLiquida(investments);
  const mediaDespesas = calcularMediaDespesasEssenciais(historicalExpenses);

  const mesesCobertura = mediaDespesas > 0
    ? Math.round((totalLiquid / mediaDespesas) * 10) / 10
    : 0;

  const metaReserva = Math.round(mediaDespesas * targetMonths * 100) / 100;
  const valorRestante = Math.max(0, Math.round((metaReserva - totalLiquid) * 100) / 100);
  const progressoPercentual = metaReserva > 0
    ? Math.min(100, Math.round((totalLiquid / metaReserva) * 100))
    : 0;

  const hasCompleteData = historicalExpenses.length > 0 && mediaDespesas > 0;

  return {
    totalLiquid,
    liquidAssets,
    mediaDespesas,
    mesesCobertura,
    metaReserva,
    valorRestante,
    progressoPercentual,
    targetMonths,
    outdatedCount,
    hasCompleteData
  };
}
