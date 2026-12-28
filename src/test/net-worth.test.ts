import { describe, it, expect } from "vitest";
import { calcularPatrimonioLiquido } from "@/lib/finance-utils";

describe("Cálculo de Patrimônio Líquido (Etapa 2.3)", () => {
  it("deve calcular corretamente ativos, passivos e patrimônio líquido", () => {
    const ativosBens = [
      { amount: 5000, type: "caixa" },
      { amount: 20000, type: "poupanca" }
    ];
    const investimentos = [
      { amount: 10000, current_amount: 12000 }, // Usa current_amount
      { amount: 15000 } // Usa amount
    ];
    const dividas = [
      { valor_restante: 8000 },
      { amount: 2000 }
    ];

    const resultado = calcularPatrimonioLiquido({
      ativosBens,
      investimentos,
      dividas
    });

    expect(resultado.totalBensAtivos).toBe(25000); // 5000 + 20000
    expect(resultado.totalInvestimentos).toBe(27000); // 12000 + 15000
    expect(resultado.totalAtivos).toBe(52000); // 25000 + 27000
    expect(resultado.totalPassivos).toBe(10000); // 8000 + 2000
    expect(resultado.patrimonioLiquido).toBe(42000); // 52000 - 10000
  });

  it("deve lidar com arrays vazios sem erros", () => {
    const resultado = calcularPatrimonioLiquido({});
    expect(resultado.totalAtivos).toBe(0);
    expect(resultado.totalPassivos).toBe(0);
    expect(resultado.patrimonioLiquido).toBe(0);
  });
});
