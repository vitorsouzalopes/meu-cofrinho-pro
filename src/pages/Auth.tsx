import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, Lock, User, ArrowRight, Fingerprint } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { hapticNotification } from "@/lib/native-ui";
import { NotificationType } from "@capacitor/haptics";
import { checkBiometric, authenticateBiometric, getBiometricCredentials, setBiometricCredentials } from "@/lib/biometric";
import { Capacitor } from "@capacitor/core";

const Auth = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [isResetPassword, setIsResetPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasBiometric, setHasBiometric] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    const checkBio = async () => {
      const bio = await checkBiometric();
      if (bio.available) {
        const creds = await getBiometricCredentials();
        if (creds) {
          setHasBiometric(true);
        }
      }
    };
    checkBio();
  }, []);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      toast({ title: "Email enviado", description: "Verifique sua caixa de entrada para redefinir sua senha." });
      setIsResetPassword(false);
      setIsLogin(true);
    } catch (error: any) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricLogin = async () => {
    const success = await authenticateBiometric();
    if (success) {
      const creds = await getBiometricCredentials();
      if (creds) {
        setLoading(true);
        try {
          const { error } = await supabase.auth.signInWithPassword({
            email: creds.username,
            password: creds.password
          });
          if (error) throw error;
          hapticNotification(NotificationType.Success);
          navigate("/");
        } catch (error: any) {
          hapticNotification(NotificationType.Error);
          toast({ title: "Erro na biometria", description: error.message, variant: "destructive" });
        } finally {
          setLoading(false);
        }
      }
    }
  };

  const handleGoogleLogin = async () => {
    try {
      setLoading(true);
      const redirectTo = Capacitor.isNativePlatform()
        ? 'meucofrinho://'
        : window.location.origin;

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: Capacitor.isNativePlatform(),
        }
      });
      if (error) throw error;

      if (data?.url && Capacitor.isNativePlatform()) {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url: data.url });
      }
    } catch (error: any) {
      toast({ title: "Erro no Login com Google", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        if (Capacitor.isNativePlatform()) {
          const bio = await checkBiometric();
          if (bio.available) {
            await setBiometricCredentials(email, password);
          }
        }

        hapticNotification(NotificationType.Success);
        navigate("/");
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName } },
        });
        if (error) throw error;
        hapticNotification(NotificationType.Success);
        toast({
          title: "Conta criada! 🎉",
          description: "Você já está logado. Bom planejamento!",
        });
        navigate("/");
      }
    } catch (error) {
      hapticNotification(NotificationType.Error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      toast({
        title: "Erro",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (isResetPassword) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 bg-background">
        <div className="w-full max-w-sm space-y-6 animate-slide-up">
          <div className="text-center space-y-3">
             <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto shadow-xl border border-primary/20">
                <Mail className="w-8 h-8 text-primary" />
             </div>
             <h1 className="font-heading text-2xl font-bold text-foreground">Recuperar Senha</h1>
             <p className="text-sm text-muted-foreground">Enviaremos um link de acesso para o seu email.</p>
          </div>

          <form onSubmit={handleResetPassword} className="glass-card p-6 space-y-4 shadow-2xl">
            <div className="relative">
              <Mail className="absolute left-3 top-3.5 w-4 h-4 text-muted-foreground" />
              <Input
                type="email"
                placeholder="Seu email cadastrado"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-10 bg-muted/30 border-border/60 text-foreground h-11"
                required
              />
            </div>
            <Button className="w-full h-12 font-bold gradient-emerald text-primary-foreground shadow-lg hover:opacity-90 transition-opacity" type="submit" disabled={loading}>
              {loading ? "Enviando..." : "Enviar Link de Recuperação"}
              <ArrowRight className="ml-2 w-4 h-4" />
            </Button>
            <Button variant="ghost" className="w-full text-muted-foreground hover:text-foreground" onClick={() => setIsResetPassword(false)}>
              Voltar para Login
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-background">
      <div className="w-full max-w-sm space-y-6 animate-slide-up">
        {/* Logo */}
        <div className="text-center space-y-4">
          <div className="w-28 h-28 mx-auto animate-float">
            <img
              src="/logo.png"
              alt="Cofrinho PRO"
              className="w-full h-full object-contain drop-shadow-2xl"
              fetchPriority="high"
              loading="eager"
              decoding="async"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                const parent = e.currentTarget.parentElement;
                if (parent) {
                  const fallback = document.createElement('div');
                  fallback.className = "w-16 h-16 rounded-2xl gradient-emerald flex items-center justify-center mx-auto glow-emerald";
                  fallback.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-primary-foreground"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/></svg>';
                  parent.appendChild(fallback);
                }
              }}
            />
          </div>
          <div className="space-y-1">
            <h1 className="font-heading text-3xl font-extrabold tracking-tight text-foreground">Cofrinho <span className="text-primary">PRO</span></h1>
            <p className="text-xs text-muted-foreground max-w-[260px] mx-auto leading-relaxed">
              Seu futuro financeiro começa aqui. Organize suas finanças e conquiste seus objetivos.
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="glass-card p-6 space-y-4 shadow-2xl border-border/50">
          {!isLogin && (
            <div className="relative">
              <User className="absolute left-3 top-3.5 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="displayName"
                placeholder="Seu nome completo"
                aria-label="Seu nome completo"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="pl-10 bg-muted/30 border-border/60 text-foreground h-11"
                required={!isLogin}
              />
            </div>
          )}
          <div className="relative">
            <Mail className="absolute left-3 top-3.5 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="email"
              type="email"
              placeholder="Seu e-mail"
              aria-label="Endereço de email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pl-10 bg-muted/30 border-border/60 text-foreground h-11"
              required
            />
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-3.5 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="password"
              type="password"
              placeholder="Sua senha"
              aria-label="Sua senha"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pl-10 bg-muted/30 border-border/60 text-foreground h-11"
              required
              minLength={6}
            />
          </div>

          {isLogin && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setIsResetPassword(true)}
                className="text-xs text-muted-foreground hover:text-primary transition-colors font-medium"
              >
                Esqueci minha senha
              </button>
            </div>
          )}

          <Button className="w-full h-12 font-bold gradient-emerald text-primary-foreground shadow-lg hover:opacity-90 transition-opacity flex items-center justify-center gap-2" type="submit" disabled={loading}>
            {loading ? "Processando..." : isLogin ? "Entrar na Conta" : "Criar Conta Gratuita"}
            <ArrowRight className="w-4 h-4" />
          </Button>

          <Button
            type="button"
            variant="outline"
            className="w-full h-12 border-border/60 bg-background/50 hover:bg-muted/40 font-bold flex items-center justify-center gap-2 text-foreground"
            onClick={handleGoogleLogin}
            disabled={loading}
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-8.87z"/>
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.95H1.14v3.14C3.16 21.37 7.23 24 12 24z"/>
              <path fill="#FBBC05" d="M5.28 14.25c-.25-.72-.38-1.49-.38-2.25s.13-1.53.38-2.25V6.61H1.14C.41 8.09 0 9.75 0 12s.41 3.91 1.14 5.39l4.14-3.14z"/>
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.23 0 3.16 2.63 1.14 6.61l4.14 3.14c.95-2.84 3.6-4.95 6.72-4.95z"/>
            </svg>
            Continuar com Google
          </Button>

          {isLogin && hasBiometric && (
            <Button
              type="button"
              variant="outline"
              className="w-full h-12 border-primary/30 text-primary bg-primary/5 hover:bg-primary/10"
              onClick={handleBiometricLogin}
              disabled={loading}
            >
              Entrar com Biometria
              <Fingerprint className="w-4 h-4 ml-2" />
            </Button>
          )}
        </form>

        {/* Toggle */}
        <p className="text-center text-sm text-muted-foreground">
          {isLogin ? "Ainda não tem uma conta?" : "Já possui cadastro?"}{" "}
          <button
            onClick={() => setIsLogin(!isLogin)}
            className="text-primary font-semibold hover:underline"
          >
            {isLogin ? "Criar conta" : "Fazer login"}
          </button>
        </p>
      </div>
    </div>
  );
};

export default Auth;
