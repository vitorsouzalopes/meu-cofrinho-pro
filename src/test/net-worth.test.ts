import { describe, it, expect } from "vitest";
import { calcularPatrimonioLiquido } from "@/lib/finance-utils";

describe("Cálculo de Patrimônio Líquido (Etapa 2.3 - Homologação)", () => {
  it("deve calcular corretamente ativos, passivos e patrimônio líquido", () => {
    const ativosBens = [
      { amount: 5000.50, type: "caixa" },
      { amount: 20000.25, type: "poupanca" }
    ];
    const investimentos = [
      { amount: 10000, current_amount: 12000.10 }, // Usa current_amount
      { amount: 15000.15 } // Usa amount
    ];
    const dividas = [
      { valor_restante: 8000.50 },
      { amount: 2000.50 }
    ];

    const resultado = calcularPatrimonioLiquido({
      ativosBens,
      investimentos,
      dividas
    });

    expect(resultado.totalBensAtivos).toBe(25000.75); // 5000.50 + 20000.25
    expect(resultado.totalInvestimentos).toBe(27002.25); // 12000.10 + 15000.15
    expect(resultado.totalAtivos).toBe(52003.00); // 25000.75 + 27002.25
    expect(resultado.totalPassivos).toBe(10001.00); // 8000.50 + 2000.50
    expect(resultado.patrimonioLiquido).toBe(42002.00); // 52003.00 - 10001.00
  });

  it("deve lidar com arrays vazios, nulos ou indefinidos sem erros", () => {
    const resultado = calcularPatrimonioLiquido({
      ativosBens: undefined as any,
      investimentos: null as any,
      dividas: []
    });
    expect(resultado.totalAtivos).toBe(0);
    expect(resultado.totalPassivos).toBe(0);
    expect(resultado.patrimonioLiquido).toBe(0);
  });

  it("deve ignorar valores negativos e tratar entradas inválidas", () => {
    const resultado = calcularPatrimonioLiquido({
      ativosBens: [{ amount: -500, type: "invalido" }, { amount: 1000, type: "caixa" }],
      investimentos: [{ amount: NaN, current_amount: 5000 }],
      dividas: [{ valor_restante: -200 }, { amount: 1500 }]
    });

    expect(resultado.totalBensAtivos).toBe(1000);
    expect(resultado.totalInvestimentos).toBe(5000);
    expect(resultado.totalPassivos).toBe(1500);
    expect(resultado.patrimonioLiquido).toBe(4500); // 6000 - 1500
  });
});
