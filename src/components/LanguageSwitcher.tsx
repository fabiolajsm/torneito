"use client";

import { Languages } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export default function LanguageSwitcher() {
  const { language, setLanguage, t } = useI18n();
  return <label className="language-control" aria-label={t("language")}>
    <Languages size={16} aria-hidden="true" />
    <select value={language} onChange={(event) => setLanguage(event.target.value as "es" | "en")} aria-label={t("language")}>
      <option value="es">ES</option><option value="en">EN</option>
    </select>
  </label>;
}
