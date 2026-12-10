"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export default function RegisterPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [names, setNames] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [academyName, setAcademyName] = useState("");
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
        <h2>{t("registerTitle")}</h2>
        <form className="stack-form" onSubmit={submit}>
          <label>
            {t("fullName")}
            <input
              type="text"
              autoComplete="name"
              maxLength={120}
              required
              value={names}
              onChange={(event) => setNames(event.target.value)}
            />
          </label>
          <label>
            {t("email")}
            <input
              type="email"
              autoComplete="email"
              maxLength={320}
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
                autoComplete="new-password"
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
          <label>
            {t("academyName")}
            <input
              type="text"
              autoComplete="organization"
              maxLength={120}
              value={academyName}
              onChange={(event) => setAcademyName(event.target.value)}
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="button full-width" type="submit" disabled={busy}>
            {busy ? t("loading") : t("register")}
          </button>
        </form>
        <p className="auth-switch">
          {t("alreadyAccount")} <Link href="/login">{t("login")}</Link>
        </p>
      </section>
    </main>
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          names,
          email,
          password,
          academy_name: academyName,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        user?: { id: string };
      };
      if (!response.ok) {
        throw new Error(result.error || "No se pudo crear la cuenta.");
      }
      if (!result.user) throw new Error("No se pudo validar la sesión.");
      router.push("/profile");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }
}
