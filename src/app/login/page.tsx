"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Trophy } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export default function LoginPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <main className="page-shell login-page">
      <Link href="/" className="back-link">
        <ArrowLeft size={16} />
        {t("back")}
      </Link>

      <section className="panel">
        <h2>{t("loginTitle")}</h2>
        <form className="stack-form" onSubmit={submit}>
          <label>
            {t("email")}
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label>
            {t("password")}
            <div className="password-input">
              <input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                className="password-toggle"
                type="button"
                aria-label={t(showPassword ? "hidePassword" : "showPassword")}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {!showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="button full-width" type="submit" disabled={busy}>
            {busy ? t("loading") : t("login")}
          </button>
        </form>
        <p className="auth-switch">
          {t("noAccount")} <Link href="/register">{t("register")}</Link>
        </p>
      </section>
    </main>
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = (await response.json()) as {
        error?: string;
        user?: { role: string; can_create_tournaments: boolean };
      };
      if (!response.ok) {
        throw new Error(result.error || "No se pudo iniciar sesión.");
      }
      if (!result.user) throw new Error("No se pudo validar la sesión.");
      router.push(
        result.user.role === "SUPERADMIN" || result.user.can_create_tournaments
          ? "/myTournaments"
          : "/profile",
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }
}
