import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TrendingUp, Wallet, Clock, AlertCircle, Sparkles, CheckCircle2, Target, Menu, Settings, Pencil, Trash2, Calendar as CalendarIcon, CreditCard, Lock, Crown, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Helmet } from "react-helmet-async";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";
import { ensureMonthlyInstances } from "@/lib/account-utils";
import { calcularTotaisFinanceiros, resolverContasDoMes, calcularPatrimonioLiquido } from "@/lib/finance-utils";
import type { Tables } from "@/integrations/supabase/types";
import { notifyEvent } from "@/lib/notify";
import { useDebts } from "@/hooks/use-finance-data";
import { forecastMonth } from "@/financial/forecastEngine";
import { cn } from "@/lib/utils";
import { initializeAds, showBannerAd, hideBannerAd } from "@/lib/ads";
import { usePremium } from "@/lib/premium";
import { scheduleFinancialReminders, requestNotificationPermission } from "@/lib/notification-engine";
import { Capacitor } from "@capacitor/core";
import { safeStorage } from "@/lib/safe-storage";
import { analisarReservaFinanceira } from "@/financial/reserveEngine";
const lastDayOfMonth = (my: string) => { const [y, m] = my.split("-").map(Number); return `${my}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; };

type Account = Tables<"accounts">;
type Profile = Tables<"profiles">;

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

const today = new Date();
const currentMonthYear = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

const DonutChart = ({ percentage, label, color = "var(--primary)" }: { percentage: number, label: string, color?: string }) => {
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-24 h-24 flex items-center justify-center">
        <svg className="w-full h-full transform -rotate-90">
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke="currentColor"
            strokeWidth="8"
            fill="transparent"
            className="text-muted/20"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            stroke={color}
            strokeWidth="8"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            fill="transparent"
            className="transition-all duration-1000 ease-out"
          />
        </svg>
        <span className="absolute text-sm font-bold text-foreground">{percentage}%</span>
      </div>
      <p className="text-[10px] text-muted-foreground mt-3 font-medium text-center leading-tight">{label}</p>
    </div>
  );
};

const Today = () => {
  const { user } = useAuth();
  const { isPremium, loading: premiumLoading } = usePremium();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [templates, setTemplates] = useState<Account[]>([]);
  const { data: debts = [] } = useDebts();
  const [goals, setGoals] = useState<any[]>([]);
  const [expensesData, setExpensesData] = useState<any[]>([]);
  const [investments, setInvestments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [salary, setSalary] = useState(0);
  const [salaryId, setSalaryId] = useState<string | null>(null);
  const [salaryHistory, setSalaryHistory] = useState<any[]>([]);
  const [salaryDialogOpen, setSalaryDialogOpen] = useState(false);
  const [salaryInput, setSalaryInput] = useState("");
  const [salaryMonthInput, setSalaryMonthInput] = useState(currentMonthYear);
  const [extraIncomes, setExtraIncomes] = useState<any[]>([]);
  const [extraDialogOpen, setExtraDialogOpen] = useState(false);
  const [extraInput, setExtraInput] = useState("");
  const [extraDesc, setExtraDesc] = useState("");
  const [editingExtraId, setEditingExtraId] = useState<string | null>(null);
  const [extraListOpen, setExtraListOpen] = useState(false);
  const [savingExtra, setSavingExtra] = useState(false);

  const uiMode = safeStorage.get("ui_mode", "simple");
  const hasGenerated = useRef(false);
  const currentMonthName = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(today).toUpperCase();

  // 1. Move MEMOS to the top so they are initialized before use in Effects
  const totais = useMemo(() => {
    const totalExtra = extraIncomes.reduce((s, e) => s + Number(e.amount), 0);
    const dividasParaSoma = debts.map((d: any) => ({ amount: d.parcela_mensal }));

    const allContas = [
      ...accounts,
      ...expensesData.map(e => ({ amount: e.amount, tipo: "expense", billing_type: "expense" }))
    ];

    return calcularTotaisFinanceiros({
      salario: salary,
      extra: totalExtra,
      contas: allContas,
      dividas: dividasParaSoma,
      metas: goals
    });
  }, [accounts, salary, extraIncomes, debts, expensesData, goals]);

  const stats = useMemo(() => {
    const pendentes = accounts.filter(a => a.status !== "pago");
    const nextAccount = [...pendentes].sort((a, b) => (a.due_day || 99) - (b.due_day || 99))[0];
    const economy = goals.reduce((s, g) => s + Number(g.current_amount || 0), 0);

    return {
      remainingAccounts: pendentes.length,
      nextAccount,
      economy
    };
  }, [accounts, goals]);

  const patrimonio = useMemo(() => {
    return calcularPatrimonioLiquido({
      investimentos: investments.map(i => ({ amount: Number(i.amount), current_amount: i.current_amount ? Number(i.current_amount) : undefined })),
      dividas: debts.map((d: any) => ({ valor_restante: Number(d.valor_restante || 0) }))
    });
  }, [investments, debts]);

  const reservaAnalise = useMemo(() => {
    const targetMonths = Number(safeStorage.get(`reserve_target_${user?.id}`, 6));
    return analisarReservaFinanceira({
      investments: investments.map(i => ({
        id: i.id,
        name: i.name,
        investment_type: i.investment_type,
        amount: Number(i.amount),
        current_amount: i.current_amount ? Number(i.current_amount) : undefined,
        updated_at: i.updated_at,
        created_at: i.created_at
      })),
      historicalExpenses: expensesData.map(e => ({
        amount: Number(e.amount),
        date: e.date
      })),
      targetMonths
    });
  }, [investments, expensesData, user?.id]);

  const fetchData = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    
    try {
      setLoading(true);

      if (!hasGenerated.current) {
        await ensureMonthlyInstances(user.id, currentMonthYear);
        hasGenerated.current = true;
      }

      const [resProf, resInst, resTemp, resSal, resSalaryHistory, resExtra, resGoals, resExp, resInv] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).single(),
        supabase.from("accounts").select("*").eq("user_id", user.id).eq("is_template", false).eq("month_year", currentMonthYear),
        supabase.from("accounts").select("*").eq("user_id", user.id).eq("is_template", true),
        supabase.from("salary" as any).select("*").eq("user_id", user.id).eq("month_year", currentMonthYear).maybeSingle(),
        supabase.from("salary" as any).select("*").eq("user_id", user.id).order("month_year", { ascending: false }),
        supabase.from("extra_income").select("*").eq("user_id", user.id).eq("month_year", currentMonthYear),
        supabase.from("goals" as any).select("*").eq("user_id", user.id),
        supabase.from("expenses").select("*").eq("user_id", user.id).gte("date", `${currentMonthYear}-01`).lte("date", lastDayOfMonth(currentMonthYear)),
        supabase.from("investments").select("*").eq("user_id", user.id),
      ]);

      if (resProf.data) setProfile(resProf.data as Profile);

      const resolved = resolverContasDoMes(resInst.data || [], resTemp.data || [], currentMonthYear);

      const mappedAccounts = resolved.map(a => ({
        id: a.id,
        nome: a.name || a.nome,
        valor: Number(a.amount || a.valor || 0),
        due_day: a.due_day,
        tipo: a.billing_type || a.tipo,
        status: (a.paid || a.status === "pago") ? "pago" : "pendente",
      }));

      setAccounts(mappedAccounts);
      setTemplates(resTemp.data || []);
      setSalaryHistory((resSalaryHistory.data || []) as any[]);
      setExtraIncomes(resExtra.data || []);
      setGoals(resGoals.data || []);
      setExpensesData(resExp.data || []);
      setInvestments(resInv.data || []);

      if (resSal.data) {
        const s = resSal.data as any;
        setSalary(Number(s.amount));
        setSalaryId(s.id);
      } else {
        setSalary(0);
        setSalaryId(null);
      }
    } catch (error: any) {
      toast({ title: "Erro ao carregar dados", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [user?.id, toast]);

  useEffect(() => {
    fetchData();
    const handleSync = () => fetchData();
    window.addEventListener("finance-data-updated", handleSync);
    return () => window.removeEventListener("finance-data-updated", handleSync);
  }, [user?.id, fetchData]);

  // Handle smart notification scheduling - Uses totais.disponivel safely now
  useEffect(() => {
    const handleNotifications = async () => {
      try {
        if (!loading && user && accounts.length > 0 && Capacitor.isNativePlatform()) {
          // Add delay to prevent CPU spike during startup
          await new Promise(resolve => setTimeout(resolve, 3000));

          const granted = await requestNotificationPermission();
          if (granted) {
            await scheduleFinancialReminders({
              accounts,
              salary,
              goals,
              disponivel: totais.disponivel
            });
          }
        }
      } catch (e) {
        console.error("[Today] Notification setup fail:", e);
      }
    };
    handleNotifications();
  }, [loading, user, accounts, salary, goals, totais.disponivel]);

  // Ads initialization - Non-blocking
  useEffect(() => {
    let active = true;
    const handleAds = async () => {
      try {
        // Add delay to let the app settle
        await new Promise(resolve => setTimeout(resolve, 5000));
        if (!active) return;

        await initializeAds();
        if (!active) return;
        if (!premiumLoading && !isPremium) {
          showBannerAd();
        } else {
          hideBannerAd();
        }
      } catch (err) {
        console.error("Ads fail:", err);
      }
    };
    handleAds();
    return () => {
      active = false;
      hideBannerAd().catch(() => {});
    };
  }, [isPremium, premiumLoading]);

  const saveSalary = async () => {
    if (!user) return;
    const amount = parseFloat(salaryInput);
    if (isNaN(amount) || amount < 0 || !/^\d{4}-\d{2}$/.test(salaryMonthInput)) {
      toast({ title: "Informe um valor e mês válidos", variant: "destructive" });
      return;
    }

    const { error } = await supabase.from("salary" as any).upsert(
      { user_id: user.id, amount, month_year: salaryMonthInput },
      { onConflict: "user_id,month_year" }
    );

    if (error) {
      toast({ title: "Erro ao salvar salário", description: error.message, variant: "destructive" });
      return;
    }

    setSalaryDialogOpen(false);
    fetchData();
    toast({ title: "Salário salvo!", description: `Referência: ${salaryMonthInput}` });
    if (salaryMonthInput === currentMonthYear) {
      notifyEvent("salary", { amount, month_year: salaryMonthInput, received: !!salaryId });
    }
  };

  const saveExtra = async () => {
    if (!user || !extraInput) return;
    setSavingExtra(true);
    const payload = {
      description: extraDesc.trim() || "Renda extra",
      amount: parseFloat(extraInput),
    };
    const { error } = editingExtraId
      ? await supabase.from("extra_income").update(payload).eq("id", editingExtraId)
      : await supabase.from("extra_income").insert({
          ...payload,
          user_id: user.id,
          month_year: currentMonthYear,
          date: new Date().toISOString().split("T")[0],
        });
    setSavingExtra(false);
    if (error) {
      toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" });
    } else {
      toast({ title: editingExtraId ? "Renda extra atualizada!" : "Renda extra adicionada!" });
      setExtraInput("");
      setExtraDesc("");
      setEditingExtraId(null);
      setExtraDialogOpen(false);
      fetchData();
    }
  };

  const deleteExtra = async (id: string) => {
    if (!window.confirm("Excluir esta renda extra?")) return;
    await supabase.from("extra_income").delete().eq("id", id);
    fetchData();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24 px-6 pt-6 max-w-lg mx-auto bg-background overflow-x-hidden">
      <Helmet>
        <title>Dashboard | Cofrinho PRO</title>
      </Helmet>
      <div className="flex justify-between items-center mb-8">
        <Menu className="w-6 h-6 text-foreground" />
        <p className="font-heading font-bold text-lg text-foreground">
          Cofrinho <span className="text-gold">PRO</span>
        </p>
        <div className="bg-card p-2 rounded-xl border border-border/50 cursor-pointer" onClick={() => navigate("/profile")}>
          <Settings className="w-5 h-5 text-foreground" />
        </div>
      </div>

      {/* Header Section */}
      <div className="animate-slide-up mb-8">
        <h1 className="text-2xl font-bold text-foreground mb-1">
          Bom dia, {profile?.display_name?.split(' ')[0] || "usuário"}
        </h1>
        <p className="text-[10px] text-muted-foreground uppercase tracking-widest">
          {uiMode === "simple" ? "Seu resumo de" : "Seu planejamento de"} <span className="text-foreground font-semibold">{currentMonthName}</span>
        </p>
      </div>

      {/* Main Money Card */}
      <div className="mb-8">
        <Card className="p-8 border-none bg-primary shadow-2xl shadow-primary/30 animate-scale-in relative overflow-hidden group">
          <div className="relative z-10 text-center">
            <div className="flex justify-center mb-4">
              {(() => {
                const ratio = totais.renda > 0 ? (totais.gastos + totais.totalMetas) / totais.renda : 1;
                let health = { label: "Excelente", color: "bg-emerald-500", text: "text-emerald-500" };
                if (ratio > 0.95 || totais.disponivel < 0) health = { label: "Crítica", color: "bg-red-500", text: "text-red-500" };
                else if (ratio > 0.8) health = { label: "Atenção", color: "bg-amber-500", text: "text-amber-500" };

                return (
                  <div className={cn("px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest border border-white/20 bg-white/10 flex items-center gap-1.5")}>
                    <div className={cn("w-2 h-2 rounded-full", health.color)} />
                    Saúde: <span className="text-white">{health.label}</span>
                  </div>
                );
              })()}
            </div>
            <p className="text-white/70 text-xs uppercase font-bold mb-2 tracking-widest">Você ainda pode gastar</p>
            <h2 className="text-4xl font-bold text-white mb-2">{formatCurrency(totais.disponivel)}</h2>
            <div className="bg-white/20 rounded-full px-4 py-1 inline-block">
              <p className="text-[10px] text-white font-medium italic">Dinheiro Livre</p>
            </div>
          </div>
          <div className="absolute -right-4 -bottom-4 opacity-10 group-hover:scale-110 transition-transform">
            <Wallet className="w-24 h-24 text-white" />
          </div>
        </Card>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-4 mb-8">
        <div className="grid grid-cols-2 gap-4">
          <Card className="p-5 border border-border/50 bg-card shadow-sm flex flex-col justify-between">
            <p className="text-[9px] uppercase font-bold text-muted-foreground mb-1 tracking-tighter">Saldo Disponível Hoje</p>
            <p className="text-lg font-bold text-foreground">{formatCurrency(totais.renda - accounts.filter(a => a.status === "pago").reduce((s, a) => s + a.valor, 0))}</p>
          </Card>
          <Card className="p-5 border border-border/50 bg-card shadow-sm flex flex-col justify-between cursor-pointer" onClick={() => navigate("/accounts")}>
            <p className="text-[9px] uppercase font-bold text-muted-foreground mb-1 tracking-tighter">Contas Restantes</p>
            <p className="text-lg font-bold text-foreground">{stats.remainingAccounts}</p>
          </Card>
        </div>

        <Card className="p-5 border border-border/50 bg-card shadow-sm flex items-center justify-between cursor-pointer" onClick={() => navigate("/accounts")}>
          <div>
            <p className="text-[9px] uppercase font-bold text-muted-foreground mb-1 tracking-tighter">Próxima Conta</p>
            {stats.nextAccount ? (
              <p className="text-sm font-bold text-foreground">{stats.nextAccount.nome}</p>
            ) : (
              <p className="text-sm font-bold text-emerald-accent">Tudo pago! 🎉</p>
            )}
          </div>
          {stats.nextAccount && (
            <div className="text-right">
              <p className="text-[9px] text-muted-foreground uppercase font-bold">Vence dia</p>
              <p className="text-sm font-bold text-primary">{stats.nextAccount.due_day}/0{today.getMonth() + 1}</p>
            </div>
          )}
        </Card>

        <div className="grid grid-cols-2 gap-4">
          <Card className="p-5 border border-border/50 bg-card shadow-sm flex flex-col justify-between cursor-pointer" onClick={() => navigate("/goals")}>
            <p className="text-[9px] uppercase font-bold text-muted-foreground mb-1 tracking-tighter">Objetivos Ativos</p>
            <p className="text-lg font-bold text-foreground">{goals.length}</p>
          </Card>
          <Card className="p-5 border border-border/50 bg-card shadow-sm flex flex-col justify-between">
            <p className="text-[9px] uppercase font-bold text-muted-foreground mb-1 tracking-tighter">Você economizou</p>
            <p className="text-lg font-bold text-emerald-accent">{formatCurrency(stats.economy)}</p>
          </Card>
        </div>
      </div>

      {/* Net Worth Card (Etapa 2.4) */}
      <div className="mb-8 animate-slide-up">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-3 px-1">Patrimônio Líquido</p>
        <Card className="p-6 border border-border/50 bg-card shadow-lg relative overflow-hidden">
          <div className="flex justify-between items-start mb-4">
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Patrimônio Total</p>
              <h3 className="text-2xl font-bold text-primary mt-1">{formatCurrency(patrimonio.patrimonioLiquido)}</h3>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border/40">
            <div>
              <p className="text-[9px] uppercase font-bold text-muted-foreground tracking-tighter">Ativos (Investimentos)</p>
              <p className="text-sm font-bold text-foreground mt-1">{formatCurrency(patrimonio.totalAtivos)}</p>
            </div>
            <div className="border-l border-border/40 pl-4">
              <p className="text-[9px] uppercase font-bold text-muted-foreground tracking-tighter">Passivos (Dívidas)</p>
              <p className="text-sm font-bold text-destructive mt-1">{formatCurrency(patrimonio.totalPassivos)}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Financial Reserve Card (Etapa 2.6.1) */}
      <div className="mb-8 animate-slide-up">
        <div className="flex justify-between items-center mb-3 px-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Reserva de Emergência & Liquidez</p>
          <button
            onClick={() => {
              const newTarget = prompt("Quantos meses de reserva você deseja como meta?", String(reservaAnalise.targetMonths));
              if (newTarget && !isNaN(Number(newTarget)) && Number(newTarget) > 0) {
                safeStorage.set(`reserve_target_${user?.id}`, Number(newTarget));
                window.location.reload();
              }
            }}
            className="text-[10px] font-bold text-primary hover:underline uppercase"
          >
            Meta: {reservaAnalise.targetMonths} meses ⚙️
          </button>
        </div>
        <Card className="p-6 border border-border/50 bg-card shadow-lg relative overflow-hidden">
          <div className="flex justify-between items-start mb-4">
            <div>
              <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Reserva Líquida Atual</p>
              <h3 className="text-2xl font-bold text-emerald-accent mt-1">{formatCurrency(reservaAnalise.totalLiquid)}</h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">Cobertura: <span className="font-bold text-foreground">{reservaAnalise.mesesCobertura} meses</span> de despesas</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 flex items-center justify-center text-emerald-accent">
              <Shield className="w-5 h-5" />
            </div>
          </div>

          {/* Progress bar */}
          <div className="space-y-2 mb-4">
            <div className="flex justify-between text-[10px] font-bold">
              <span className="text-muted-foreground">Progresso da Meta ({reservaAnalise.targetMonths}m)</span>
              <span className="text-primary">{reservaAnalise.progressoPercentual}%</span>
            </div>
            <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-500 rounded-full"
                style={{ width: `${reservaAnalise.progressoPercentual}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border/40 text-xs">
            <div>
              <p className="text-[9px] uppercase font-bold text-muted-foreground tracking-tighter">Média Despesas/Mês</p>
              <p className="font-bold text-foreground mt-0.5">{formatCurrency(reservaAnalise.mediaDespesas)}</p>
            </div>
            <div className="border-l border-border/40 pl-4">
              <p className="text-[9px] uppercase font-bold text-muted-foreground tracking-tighter">Falta para Meta</p>
              <p className="font-bold text-primary mt-0.5">{formatCurrency(reservaAnalise.valorRestante)}</p>
            </div>
          </div>

          {reservaAnalise.outdatedCount > 0 && (
            <div className="mt-4 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-500 font-medium">
              ⚠️ {reservaAnalise.outdatedCount} ativo(s) sem atualização há mais de 30 dias.
            </div>
          )}
        </Card>
      </div>

      {/* IA Consultant Quick Access */}
      <div className="mb-8">
        <Card
          className={cn(
            "p-5 border border-primary/20 bg-primary/5 shadow-lg relative overflow-hidden group cursor-pointer",
            !isPremium && "opacity-60 grayscale-[0.5] border-muted bg-muted/10"
          )}
          onClick={() => navigate("/ai-consultant")}
        >
          <div className="flex items-center gap-4 relative z-10">
            <div className={cn(
              "w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg shadow-primary/20",
              isPremium ? "bg-primary" : "bg-muted text-muted-foreground"
            )}>
              {isPremium ? <Sparkles className="w-6 h-6 text-white" /> : <Lock className="w-6 h-6" />}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-foreground">Consultor IA</p>
                {!isPremium && (
                  <div className="px-2 py-0.5 rounded-full bg-primary/10 border border-primary/20 flex items-center gap-1">
                    <Crown className="w-2.5 h-2.5 text-primary" />
                    <span className="text-[8px] font-bold text-primary uppercase">Premium</span>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground font-medium italic">
                {isPremium ? '"Posso comprar um tênis de R$ 600?"' : "Análise inteligente de compras e saúde financeira"}
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Quick Settings */}
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1 rounded-2xl text-[11px] font-bold" onClick={() => {
          setSalaryInput(String(salary || ""));
          setSalaryMonthInput(currentMonthYear);
          setSalaryDialogOpen(true);
        }}>
          Configurar Renda
        </Button>
        <Button variant="outline" className="flex-1 rounded-2xl text-[11px] font-bold" onClick={() => { setEditingExtraId(null); setExtraInput(""); setExtraDesc(""); setExtraDialogOpen(true); }}>
          + Renda Extra
        </Button>
      </div>

      {/* Advanced Mode extra details */}
      {(uiMode as string) === "advanced" && (
        <div className="mt-10 animate-slide-up">
           <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-4">Detalhamento Avançado</p>
           {/* Aqui entrariam os gráficos e tabelas detalhadas que estavam antes */}
           <Card className="p-5 bg-card border border-border/50">
              <div className="space-y-4">
                 <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Contas Mensais</span>
                    <span className="font-bold">{formatCurrency(totais.totalContas)}</span>
                 </div>
                 <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Dívidas ativas</span>
                    <span className="font-bold">{formatCurrency(totais.totalDividas)}</span>
                 </div>
                 <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Reserva para Metas</span>
                    <span className="font-bold">{formatCurrency(totais.totalMetas)}</span>
                 </div>
              </div>
           </Card>
        </div>
      )}

      {/* Dialogs */}
      <Dialog open={salaryDialogOpen} onOpenChange={setSalaryDialogOpen}>
        <DialogContent className="bg-card border-border max-w-[calc(100vw-2rem)]">
          <DialogHeader><DialogTitle>Configurar Renda</DialogTitle></DialogHeader>
          <div className="space-y-4 mt-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Mês de referência</p>
              <Input type="month" value={salaryMonthInput} onChange={(e) => {
                const month = e.target.value;
                setSalaryMonthInput(month);
                const existing = salaryHistory.find((s: any) => s.month_year === month);
                setSalaryInput(existing ? String(existing.amount) : "");
              }} className="h-12" />
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Salário</p>
              <Input type="number" min="0" step="0.01" value={salaryInput} onChange={(e) => setSalaryInput(e.target.value)} placeholder="0.00" className="h-12" />
            </div>
            {salaryHistory.length > 0 && (
              <div className="rounded-2xl border border-border/50 p-3 max-h-48 overflow-y-auto space-y-2">
                <p className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">Histórico</p>
                {salaryHistory.map((item: any) => (
                  <button key={item.id} type="button" className="w-full flex items-center justify-between p-3 rounded-xl bg-muted/40 hover:bg-muted text-left"
                    onClick={() => {
                      setSalaryMonthInput(item.month_year);
                      setSalaryInput(String(item.amount));
                    }}>
                    <span className="text-sm font-medium">{item.month_year}</span>
                    <span className="text-sm font-bold">{formatCurrency(Number(item.amount))}</span>
                  </button>
                ))}
              </div>
            )}
            <Button className="w-full h-12" onClick={saveSalary}>Salvar salário</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={extraDialogOpen} onOpenChange={setExtraDialogOpen}>
        <DialogContent className="bg-card border-border max-w-[calc(100vw-2rem)]">
          <DialogHeader><DialogTitle>Renda Extra</DialogTitle></DialogHeader>
          <div className="space-y-4 mt-3">
            <Input value={extraDesc} onChange={(e) => setExtraDesc(e.target.value)} placeholder="Descrição" className="h-12" />
            <Input type="number" value={extraInput} onChange={(e) => setExtraInput(e.target.value)} placeholder="Valor" className="h-12" />
            <Button className="w-full h-12" onClick={saveExtra} disabled={savingExtra}>Adicionar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Today;
