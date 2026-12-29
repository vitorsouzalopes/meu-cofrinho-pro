/**
 * 🎯 Etapa 3.1B — Motor Matemático de Planejamento Financeiro Personalizado
 * Funções puras, determinísticas e testáveis para cálculo de metas, prazos e cenários.
 */

export interface FinancialPlanInput {
  targetAmount: number;
  currentAmount?: number;
  monthlyContribution?: number;
  targetMonths?: number;
  annualInterestRate?: number; // Ex: 0.10 para 10% a.a. (opcional, premissa explícita)
  sustainableSavingsCapacity?: number; // Capacidade sustentável de economia mensal
}

export interface PlanScenario {
  scenarioName: "conservador" | "referencia" | "acelerado";
  monthlyContribution: number;
  estimatedMonths: number;
  finalAmount: number;
  differenceMonths: number; // Comparado ao cenário base ou referência
  isFeasible: boolean; // Se cabe na capacidade sustentável de economia
  assumptions: string[];
}

export interface FinancialPlanMilestone {
  monthIndex: number;
  projectedAmount: number;
  percentageCompleted: number;
}

export interface FinancialPlanResult {
  targetAmount: number;
  currentAmount: number;
  remainingAmount: number;
  isAlreadyAchieved: boolean;
  scenarios: PlanScenario[];
  milestones: FinancialPlanMilestone[];
  feasibilityStatus: "viavel" | "ajuste_necessario" | "inviavel";
  recommendation: string;
}

const parseNum = (v: any) => {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
};

/**
 * Calcula o prazo necessário (em meses) para atingir um objetivo com base no aporte mensal e taxa opcional.
 */
export function calcularPrazoObjetivo(
  target: number,
  current: number,
  monthly: number,
  annualRate = 0
): number {
  const targetAmount = Math.max(0, parseNum(target));
  const currentAmount = Math.max(0, parseNum(current));
  const monthlyContribution = Math.max(0, parseNum(monthly));

  if (currentAmount >= targetAmount) return 0;
  if (monthlyContribution <= 0) return Infinity;

  const monthlyRate = annualRate > 0 ? annualRate / 12 : 0;

  if (monthlyRate === 0) {
    const remaining = targetAmount - currentAmount;
    return Math.ceil(remaining / monthlyContribution);
  }

  // Fórmula de valor futuro com juros compostos invertida para achar n:
  // FV = PV * (1+i)^n + PMT * [((1+i)^n - 1) / i]
  // Resolvendo para n (aproximação iterativa segura ou log)
  let n = 0;
  let accumulated = currentAmount;
  const maxMonths = 1200; // Limite de 100 anos

  while (accumulated < targetAmount && n < maxMonths) {
    accumulated = accumulated * (1 + monthlyRate) + monthlyContribution;
    n++;
  }

  return n >= maxMonths ? Infinity : n;
}

/**
 * Calcula o aporte mensal necessário para atingir um objetivo em determinado prazo (meses).
 */
export function calcularAporteNecessario(
  target: number,
  current: number,
  months: number,
  annualRate = 0
): number {
  const targetAmount = Math.max(0, parseNum(target));
  const currentAmount = Math.max(0, parseNum(current));
  const totalMonths = Math.max(1, Math.round(parseNum(months)));

  if (currentAmount >= targetAmount) return 0;

  const remaining = targetAmount - currentAmount;
  const monthlyRate = annualRate > 0 ? annualRate / 12 : 0;

  if (monthlyRate === 0) {
    return Math.round((remaining / totalMonths) * 100) / 100;
  }

  // PMT = (FV - PV * (1+i)^n) * i / ((1+i)^n - 1)
  const compoundFactor = Math.pow(1 + monthlyRate, totalMonths);
  const pmt = (targetAmount - currentAmount * compoundFactor) * monthlyRate / (compoundFactor - 1);

  return Math.max(0, Math.round(pmt * 100) / 100);
}

/**
 * Gera múltiplos cenários de planejamento (Conservador, Referência, Acelerado).
 */
export function gerarCenáriosPlanejamento(input: FinancialPlanInput): FinancialPlanResult {
  const targetAmount = Math.max(0, parseNum(input.targetAmount));
  const currentAmount = Math.max(0, parseNum(input.currentAmount));
  const sustainableSavings = parseNum(input.sustainableSavingsCapacity);
  const annualRate = parseNum(input.annualInterestRate);

  const isAlreadyAchieved = currentAmount >= targetAmount;
  const remainingAmount = Math.max(0, targetAmount - currentAmount);

  if (isAlreadyAchieved) {
    return {
      targetAmount,
      currentAmount,
      remainingAmount: 0,
      isAlreadyAchieved: true,
      scenarios: [],
      milestones: [],
      feasibilityStatus: "viavel",
      recommendation: "Parabéns! Este objetivo já foi alcançado."
    };
  }

  // Definir aportes para os 3 cenários
  const refMonthly = input.monthlyContribution && input.monthlyContribution > 0
    ? input.monthlyContribution
    : (input.targetMonths && input.targetMonths > 0 ? calcularAporteNecessario(targetAmount, currentAmount, input.targetMonths, annualRate) : sustainableSavings * 0.5);

  const conservativeMonthly = Math.round(refMonthly * 0.7 * 100) / 100;
  const acceleratedMonthly = Math.round(refMonthly * 1.3 * 100) / 100;

  const monthsRef = calcularPrazoObjetivo(targetAmount, currentAmount, refMonthly, annualRate);
  const monthsCons = calcularPrazoObjetivo(targetAmount, currentAmount, conservativeMonthly, annualRate);
  const monthsAccel = calcularPrazoObjetivo(targetAmount, currentAmount, acceleratedMonthly, annualRate);

  const scenarios: PlanScenario[] = [
    {
      scenarioName: "conservador",
      monthlyContribution: conservativeMonthly,
      estimatedMonths: monthsCons,
      finalAmount: targetAmount,
      differenceMonths: monthsCons - monthsRef,
      isFeasible: conservativeMonthly <= sustainableSavings || sustainableSavings <= 0,
      assumptions: [`Aporte reduzido em 30%`, `Taxa de rendimento: ${(annualRate * 100).toFixed(1)}% a.a.`]
    },
    {
      scenarioName: "referencia",
      monthlyContribution: refMonthly,
      estimatedMonths: monthsRef,
      finalAmount: targetAmount,
      differenceMonths: 0,
      isFeasible: refMonthly <= sustainableSavings || sustainableSavings <= 0,
      assumptions: [`Aporte padrão planejado`, `Taxa de rendimento: ${(annualRate * 100).toFixed(1)}% a.a.`]
    },
    {
      scenarioName: "acelerado",
      monthlyContribution: acceleratedMonthly,
      estimatedMonths: monthsAccel,
      finalAmount: targetAmount,
      differenceMonths: monthsAccel - monthsRef,
      isFeasible: acceleratedMonthly <= sustainableSavings || sustainableSavings <= 0,
      assumptions: [`Aporte elevado em 30%`, `Taxa de rendimento: ${(annualRate * 100).toFixed(1)}% a.a.`]
    }
  ];

  // Definir status de viabilidade com base no cenário de referência
  let feasibilityStatus: FinancialPlanResult["feasibilityStatus"] = "viavel";
  let recommendation = "O plano está totalmente alinhado com sua capacidade de economia.";

  if (sustainableSavings > 0) {
    if (refMonthly > sustainableSavings) {
      feasibilityStatus = "inviavel";
      recommendation = "O aporte necessário excede sua capacidade sustentável de economia atual. Considere estender o prazo.";
    } else if (refMonthly > sustainableSavings * 0.8) {
      feasibilityStatus = "ajuste_necessario";
      recommendation = "O plano é viável, mas consumirá grande parte da sua margem de economia. Monitore seus gastos.";
    }
  }

  // Gerar marcos (milestones) para o cenário de referência
  const milestones: FinancialPlanMilestone[] = [];
  const totalM = isFinite(monthsRef) && monthsRef > 0 ? Math.min(monthsRef, 60) : 12;
  let runningAmount = currentAmount;
  const step = Math.max(1, Math.floor(totalM / 5));

  for (let m = 0; m <= totalM; m += step) {
    const pct = Math.min(100, Math.round((runningAmount / targetAmount) * 100));
    milestones.push({
      monthIndex: m,
      projectedAmount: Math.round(runningAmount * 100) / 100,
      percentageCompleted: pct
    });
    runningAmount += refMonthly;
  }

  return {
    targetAmount,
    currentAmount,
    remainingAmount,
    isAlreadyAchieved: false,
    scenarios,
    milestones,
    feasibilityStatus,
    recommendation
  };
}
