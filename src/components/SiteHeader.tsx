"use client";

import Link from "next/link";
import { Volleyball } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import ThemeToggle from "@/components/ThemeToggle";
import LanguageSwitcher from "@/components/LanguageSwitcher";

export default function SiteHeader() {
  const { t } = useI18n();
  return (
    <header className="site-header">
      <Link href="/" className="brand">
        <span className="brand-mark">
          <Volleyball size={16} />
        </span>
        torneito<span className="brand-dot">.</span>
      </Link>

      <div className="header-tools">
        <LanguageSwitcher />
        <ThemeToggle />
        <Link className="button button-small" href="/login">
          {t("login")}
        </Link>
      </div>
    </header>
  );
}
