import { describe, it, expect } from "vitest";
import { generateFinancialSnapshot, evaluateDiagnosticRules } from "@/financial/diagnosticSnapshot";

describe("Financial Diagnostic Snapshot (Etapa 2.8)", () => {
  it("deve gerar um snapshot completo e estruturado com dados válidos", () => {
    const input = {
      userId: "user-123",
      referenceDate: "2026-12",
      salary: 5000,
      extraIncome: 1000,
      accounts: [
        { id: "1", name: "Aluguel", valor: 1500, tipo: "conta" },
        { id: "2", name: "Luz", valor: 200, tipo: "conta" }
      ],
      expenses: [
        { amount: 300, date: "2026-10-10" },
        { amount: 400, date: "2026-11-15" },
        { amount: 350, date: "2026-12-05" }
      ],
      debts: [
        { id: "d1", nome: "Empréstimo", valor_restante: 5000, parcela_mensal: 500 }
      ],
      investments: [
        { id: "i1", name: "Tesouro Selic", investment_type: "Tesouro", amount: 20000, current_amount: 21000 }
      ],
      bensAtivos: [
        { amount: 10000, type: "caixa" }
      ],
      goals: [
        { id: "g1", name: "Viagem", target_amount: 5000, current_amount: 2500 }
      ],
      reserveTargetMonths: 6
    };

    const snapshot = generateFinancialSnapshot(input);

    expect(snapshot.metadata.user_id).toBe("user-123");
    expect(snapshot.metadata.reference_date).toBe("2026-12");
    expect(snapshot.indicators.netRealizedIncome.value).toBe(6000); // 5000 + 1000
    expect(snapshot.indicators.essentialExpenses.value).toBe(1700); // 1500 + 200
    expect(snapshot.indicators.liquidFinancialReserve.value).toBe(21000); // Tesouro
    expect(snapshot.indicators.totalAssets.value).toBe(31000); // 21000 + 10000
    expect(snapshot.indicators.totalLiabilities.value).toBe(5000); // 5000
    expect(snapshot.indicators.netWorth.value).toBe(26000); // 31000 - 5000
    expect(snapshot.indicators.goalsProgress.value).toBe(50); // 2500/5000 = 50%
  });

  it("deve lidar corretamente com dados parciais ou ausentes sem converter em zero acidentalmente", () => {
    const input = {
      userId: "user-456",
      referenceDate: "2026-12",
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
    expect(snapshot.indicators.netRealizedIncome.completeness).toBe(0);
    expect(snapshot.indicators.essentialExpenses.status).toBe("partial");
    expect(snapshot.indicators.liquidFinancialReserve.status).toBe("unavailable");
  });

  it("deve acionar regras determinísticas corretamente (ex: déficit ou comprometimento)", () => {
    const totais = { renda: 2000, gastos: 1800, totalMetas: 500, disponivel: -300, totalContas: 1000, totalDividas: 800 };
    const patrimonio = { totalAtivos: 10000, totalBensAtivos: 5000, totalInvestimentos: 5000, totalPassivos: 2000, patrimonioLiquido: 8000 };
    const reserva = { totalLiquid: 5000, liquidAssets: [], mediaDespesas: 2000, mesesCobertura: 2.5, metaReserva: 12000, valorRestante: 7000, progressoPercentual: 41, targetMonths: 6, outdatedCount: 0, hasCompleteData: true };

    const rules = evaluateDiagnosticRules(totais, patrimonio, reserva, []);

    // Deve detectar déficit operacional (disponivel < 0)
    const deficitRule = rules.find(r => r.id === "operational-deficit");
    expect(deficitRule).toBeDefined();
    expect(deficitRule?.severity).toBe("critical");

    // Deve detectar reserva insuficiente (2.5 meses < 3)
    const reserveRule = rules.find(r => r.id === "insufficient-reserve");
    expect(reserveRule).toBeDefined();
  });
});
