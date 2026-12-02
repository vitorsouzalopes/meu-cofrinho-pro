import { Home, Wallet, Target, TrendingUp, User } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { hapticImpact } from "@/lib/native-ui";
import { ImpactStyle } from "@capacitor/haptics";

const navItems = [
  { path: "/", icon: Home, label: "Início" },
  { path: "/accounts", icon: Wallet, label: "Finanças" },
  { path: "/progress", icon: TrendingUp, label: "Relatórios" },
  { path: "/goals", icon: Target, label: "Metas" },
  { path: "/profile", icon: User, label: "Perfil" },
];

const BottomNav = () => {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 bg-card/90 backdrop-blur-xl border-t border-border/40 px-4 pb-safe-offset-2 rounded-t-3xl shadow-[0_-10px_30px_rgba(0,0,0,0.5)]"
      aria-label="Navegação principal"
    >
      <div className="flex items-center justify-between max-w-lg mx-auto h-20">
        {navItems.map(({ path, icon: Icon, label }) => {
          const isActive = location.pathname === path;
          return (
            <button
              key={path}
              onClick={() => {
                hapticImpact(ImpactStyle.Light);
                navigate(path);
              }}
              aria-label={label}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1.5 flex-1 h-full transition-all duration-300 relative group ${
                isActive
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {isActive && (
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-1 bg-primary rounded-b-full shadow-[0_2px_12px_rgba(0,230,118,0.6)]" />
              )}
              <div className={`p-1.5 rounded-2xl transition-all duration-300 ${isActive ? "bg-primary/10 shadow-lg" : "group-hover:bg-muted/30"}`}>
                <Icon
                  className={`w-5 h-5 transition-transform duration-300 ${isActive ? "scale-110 text-primary" : "scale-100"}`}
                  aria-hidden="true"
                />
              </div>
              <span className={`text-[10px] font-semibold tracking-tight ${isActive ? "opacity-100 text-primary font-bold" : "opacity-75"}`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
