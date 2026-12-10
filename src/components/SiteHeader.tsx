"use client";

import Link from "next/link";
import { LoaderCircle, LogOut, UserRound, Volleyball } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import ThemeToggle from "@/components/ThemeToggle";
import LanguageSwitcher from "@/components/LanguageSwitcher";

export default function SiteHeader() {
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();

  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => {
        if (response.status === 401) return false;
        if (!response.ok) {
          throw new Error(`No se pudo validar la sesión (${response.status}).`);
        }
        return true;
      })
      .then((authenticated) => {
        if (active) setIsAuthenticated(authenticated);
      })
      .catch((error: unknown) => {
        console.error("Error al validar la sesión:", error);
        if (active) setIsAuthenticated(false);
      });

    return () => {
      active = false;
    };
  }, [pathname]);

  return (
    <header className="site-header">
      <Link href="/" className="brand">
        <span className="brand-mark">
          <Volleyball size={16} />
        </span>
        torneito<span className="brand-dot">.</span>
      </Link>

      <nav className="primary-nav" aria-label={t("navigation")}>
        {isAuthenticated && (
          <>
            <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
              {t("home")}
            </Link>
            <Link
              href="/myTournaments"
              aria-current={
                pathname.startsWith("/myTournaments") ? "page" : undefined
              }
            >
              {t("myTournaments")}
            </Link>
          </>
        )}
      </nav>

      <div className="header-tools">
        <LanguageSwitcher />
        <ThemeToggle />
        {isAuthenticated && (
          <Link
            className="icon-button"
            href="/profile"
            aria-label={t("profile")}
            title={t("profile")}
          >
            <UserRound size={18} />
          </Link>
        )}
        {isAuthenticated ? (
          <button
            className="icon-button"
            aria-label={loggingOut ? t("loading") : t("logout")}
            title={loggingOut ? t("loading") : t("logout")}
            type="button"
            onClick={logout}
            disabled={loggingOut}
          >
            {loggingOut ? (
              <LoaderCircle className="logout-spinner" size={17} />
            ) : (
              <LogOut size={17} />
            )}
          </button>
        ) : isAuthenticated === false ? (
          <Link className="button button-small" href="/login">
            {t("login")}
          </Link>
        ) : null}
        {logoutError && (
          <span className="form-error" role="alert">
            {logoutError}
          </span>
        )}
      </div>
    </header>
  );

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error(`No se pudo cerrar sesión (${response.status}).`);
      }
      setIsAuthenticated(false);
      router.replace("/");
    } catch (reason) {
      console.error("Error al cerrar sesión:", reason);
      setLogoutError(t("logoutFailed"));
    } finally {
      setLoggingOut(false);
    }
  }
}
