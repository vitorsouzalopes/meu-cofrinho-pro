import { describe, it, expect } from "vitest";
import { generateFinancialSnapshot, evaluateDiagnosticRules } from "@/financial/diagnosticSnapshot";

describe("Homologação Integrada do Diagnóstico Financeiro (Etapa 2.9)", () => {
  const baseUser = "user-homolog";
  const refDate = "2026-12";

  it("Cenário A — Situação financeira equilibrada (renda > despesas, reserva ok, patrimônio positivo)", () => {
    const input = {
      userId: baseUser,
      referenceDate: refDate,
      salary: 8000,
      extraIncome: 2000,
      accounts: [{ id: "1", name: "Aluguel", valor: 2000, tipo: "conta" }],
      expenses: [{ amount: 500, date: "2026-12-01" }],
      debts: [{ id: "d1", nome: "Financiamento", valor_restante: 15000, parcela_mensal: 1000 }],
      investments: [{ id: "i1", name: "Tesouro Selic", investment_type: "Selic", amount: 30000, current_amount: 32000 }],
      bensAtivos: [{ amount: 50000, type: "imovel" }],
      goals: [{ id: "g1", name: "Reserva", target_amount: 10000, current_amount: 10000 }],
      reserveTargetMonths: 6
    };

    const snapshot = generateFinancialSnapshot(input);

    // Verificar cobertura dos 13 indicadores
    expect(snapshot.indicators.netRealizedIncome.status).toBe("available");
    expect(snapshot.indicators.projectedIncome.status).toBe("available");
    expect(snapshot.indicators.essentialExpenses.status).toBe("available");
    expect(snapshot.indicators.nonEssentialExpenses.status).toBe("available");
    expect(snapshot.indicators.financialCommitment.status).toBe("available");
    expect(snapshot.indicators.sustainableSavingsCapacity.status).toBe("available");
    expect(snapshot.indicators.liquidFinancialReserve.status).toBe("available");
    expect(snapshot.indicators.averageEssentialExpenses.status).toBe("available");
    expect(snapshot.indicators.reserveCoverageMonths.status).toBe("available");
    expect(snapshot.indicators.totalAssets.status).toBe("available");
    expect(snapshot.indicators.totalLiabilities.status).toBe("available");
    expect(snapshot.indicators.netWorth.status).toBe("available");
    expect(snapshot.indicators.goalsProgress.status).toBe("available");

    // Sem alertas críticos de déficit
    const criticalRules = snapshot.rulesEvaluation.filter(r => r.severity === "critical");
    expect(criticalRules.length).toBe(0);
  });

  it("Cenário B — Déficit operacional (despesas superiores à renda realizada)", () => {
    const input = {
      userId: baseUser,
      referenceDate: refDate,
      salary: 3000,
      extraIncome: 0,
      accounts: [{ id: "1", name: "Aluguel", valor: 2500, tipo: "conta" }],
      expenses: [{ amount: 1000, date: "2026-12-01" }],
      debts: [{ id: "d1", nome: "Empréstimo", valor_restante: 5000, parcela_mensal: 1000 }],
      investments: [],
      goals: []
    };

    const snapshot = generateFinancialSnapshot(input);
    expect(snapshot.indicators.sustainableSavingsCapacity.value).toBeLessThan(0);

    const deficitRule = snapshot.rulesEvaluation.find(r => r.id === "operational-deficit");
    expect(deficitRule).toBeDefined();
    expect(deficitRule?.severity).toBe("critical");
  });

  it("Cenário C — Comprometimento elevado (> 70% da renda)", () => {
    const input = {
      userId: baseUser,
      referenceDate: refDate,
      salary: 4000,
      extraIncome: 0,
      accounts: [{ id: "1", name: "Financiamento", valor: 3000, tipo: "conta" }],
      expenses: [],
      debts: [],
      investments: [],
      goals: []
    };

    const snapshot = generateFinancialSnapshot(input);
    expect(snapshot.indicators.financialCommitment.value).toBe(75); // 3000/4000 = 75%

    const commitmentRule = snapshot.rulesEvaluation.find(r => r.id === "high-commitment");
    expect(commitmentRule).toBeDefined();
    expect(commitmentRule?.severity).toBe("warning");
  });

  it("Cenário D — Reserva insuficiente (< 3 meses de cobertura)", () => {
    const input = {
      userId: baseUser,
      referenceDate: refDate,
      salary: 5000,
      extraIncome: 0,
      accounts: [],
      expenses: [
        { amount: 3000, date: "2026-10-01" },
        { amount: 3000, date: "2026-11-01" },
        { amount: 3000, date: "2026-12-01" }
      ],
      debts: [],
      investments: [{ id: "i1", name: "CDB", investment_type: "CDB", amount: 4000 }], // Cobertura de 4000/3000 = 1.3 meses
      goals: []
    };

    const snapshot = generateFinancialSnapshot(input);
    expect(snapshot.indicators.reserveCoverageMonths.value).toBeLessThan(3);

    const reserveRule = snapshot.rulesEvaluation.find(r => r.id === "insufficient-reserve");
    expect(reserveRule).toBeDefined();
  });

  it("Cenário E — Dados incompletos (status parcial ou indisponível)", () => {
    const input = {
      userId: baseUser,
      referenceDate: refDate,
      salary: 0,
      extraIncome: 0,
      accounts: [],
      expenses: [],
      debts: [],
      investments: [],
      goals: []
    };

    const snapshot = generateFinancialSnapshot(input);
    expect(snapshot.indicators.netRealizedIncome.status).toBe("unavailable");
    expect(snapshot.indicators.nonEssentialExpenses.status).toBe("unavailable");
    expect(snapshot.indicators.liquidFinancialReserve.status).toBe("unavailable");
    // Não deve gerar falsos positivos de saúde financeira perfeita
    expect(snapshot.rulesEvaluation.length).toBe(0);
  });
});
