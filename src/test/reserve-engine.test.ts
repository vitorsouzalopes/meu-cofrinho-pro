import { describe, it, expect } from "vitest";
import {
  isLiquidInvestment,
  calcularReservaLiquida,
  calcularMediaDespesasEssenciais,
  analisarReservaFinanceira
} from "@/financial/reserveEngine";

describe("Motor de Reserva Financeira e Liquidez (Etapa 2.6)", () => {
  it("deve filtrar ativos líquidos corretamente e excluir ilíquidos (imóveis/veículos)", () => {
    const inv1 = { id: "1", name: "Tesouro Selic", investment_type: "Renda Fixa", amount: 10000 };
    const inv2 = { id: "2", name: "Casa Própria", investment_type: "Imóvel", amount: 300000 };
    const inv3 = { id: "3", name: "Carro", investment_type: "Veículo", amount: 50000 };
    const inv4 = { id: "4", name: "CDB Liquidez Diária", investment_type: "CDB", amount: 5000 };

    expect(isLiquidInvestment(inv1)).toBe(true);
    expect(isLiquidInvestment(inv2)).toBe(false);
    expect(isLiquidInvestment(inv3)).toBe(false);
    expect(isLiquidInvestment(inv4)).toBe(true);
  });

  it("deve calcular corretamente a média móvel de 3 meses de despesas", () => {
    const expenses = [
      { amount: 2000, date: "2026-10-15" },
      { amount: 2500, date: "2026-11-10" },
      { amount: 3000, date: "2026-12-05" },
      { amount: 1000, date: "2026-09-01" } // Fora dos últimos 3 meses (Out, Nov, Dez)
    ];

    const media = calcularMediaDespesasEssenciais(expenses);
    // Últimos 3 meses: Out(2000), Nov(2500), Dez(3000) -> Soma = 7500 / 3 = 2500
    expect(media).toBe(2500);
  });

  it("deve analisar a reserva financeira completa com meses de cobertura e progresso", () => {
    const investments = [
      { id: "1", name: "CDB", investment_type: "CDB", amount: 15000, current_amount: 15000 },
      { id: "2", name: "Tesouro", investment_type: "Tesouro", amount: 15000 }
    ];
    const expenses = [
      { amount: 5000, date: "2026-10-01" },
      { amount: 5000, date: "2026-11-01" },
      { amount: 5000, date: "2026-12-01" }
    ];

    const analise = analisarReservaFinanceira({
      investments,
      historicalExpenses: expenses,
      targetMonths: 6
    });

    expect(analise.totalLiquid).toBe(30000); // 15k + 15k
    expect(analise.mediaDespesas).toBe(5000);
    expect(analise.mesesCobertura).toBe(6); // 30000 / 5000 = 6 meses
    expect(analise.metaReserva).toBe(30000); // 6 * 5000
    expect(analise.valorRestante).toBe(0); // Já atingiu a meta
    expect(analise.progressoPercentual).toBe(100);
    expect(analise.hasCompleteData).toBe(true);
  });

  it("deve lidar com ausência de dados sem falhar", () => {
    const analise = analisarReservaFinanceira({
      investments: [],
      historicalExpenses: [],
      targetMonths: 6
    });

    expect(analise.totalLiquid).toBe(0);
    expect(analise.mediaDespesas).toBe(0);
    expect(analise.mesesCobertura).toBe(0);
    expect(analise.progressoPercentual).toBe(0);
    expect(analise.hasCompleteData).toBe(false);
  });
});
