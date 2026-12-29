import { describe, it, expect } from "vitest";
import {
  calcularPrazoObjetivo,
  calcularAporteNecessario,
  gerarCenáriosPlanejamento
} from "@/financial/financialPlanningEngine";

describe("Motor Matemático de Planejamento Financeiro (Etapa 2.1B / 3.1B)", () => {
  it("deve calcular corretamente o prazo (em meses) sem juros", () => {
    // Alvo: 6000, Atual: 1000, Aporte: 500 -> Resta 5000 / 500 = 10 meses
    const meses = calcularPrazoObjetivo(6000, 1000, 500, 0);
    expect(meses).toBe(10);
  });

  it("deve calcular corretamente o aporte necessário para um prazo", () => {
    // Alvo: 12000, Atual: 2000, Prazo: 10 meses -> Resta 10000 / 10 = 1000/mês
    const aporte = calcularAporteNecessario(12000, 2000, 10, 0);
    expect(aporte).toBe(1000);
  });

  it("deve tratar metas já alcançadas", () => {
    const meses = calcularPrazoObjetivo(5000, 6000, 500, 0);
    expect(meses).toBe(0);

    const resultado = gerarCenáriosPlanejamento({
      targetAmount: 5000,
      currentAmount: 5000,
      monthlyContribution: 500
    });
    expect(resultado.isAlreadyAchieved).toBe(true);
    expect(resultado.remainingAmount).toBe(0);
  });

  it("deve gerar cenários de planejamento consistentes (conservador, referência, acelerado)", () => {
    const planejamento = gerarCenáriosPlanejamento({
      targetAmount: 12000,
      currentAmount: 0,
      monthlyContribution: 1000,
      annualInterestRate: 0,
      sustainableSavingsCapacity: 1200
    });

    expect(planejamento.scenarios.length).toBe(3);
    const refScenario = planejamento.scenarios.find(s => s.scenarioName === "referencia");
    expect(refScenario?.monthlyContribution).toBe(1000);
    expect(refScenario?.estimatedMonths).toBe(12); // 12000 / 1000
    expect(refScenario?.isFeasible).toBe(true); // 1000 <= 1200
  });

  it("deve sinalizar inviabilidade quando o aporte excede a capacidade sustentável", () => {
    const planejamento = gerarCenáriosPlanejamento({
      targetAmount: 12000,
      currentAmount: 0,
      monthlyContribution: 2000,
      sustainableSavingsCapacity: 1000
    });

    expect(planejamento.feasibilityStatus).toBe("inviavel");
    const refScenario = planejamento.scenarios.find(s => s.scenarioName === "referencia");
    expect(refScenario?.isFeasible).toBe(false);
  });
});
