"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  const { t } = useI18n();
  useEffect(() => {
    const preference = localStorage.getItem("torneito-theme");
    const useDark = preference ? preference === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    setDark(useDark);
    document.documentElement.classList.toggle("dark", useDark);
  }, []);
  function toggle() {
    const next = !dark;
    setDark(next);
    localStorage.setItem("torneito-theme", next ? "dark" : "light");
    document.documentElement.classList.toggle("dark", next);
  }
  return <button aria-label={dark ? t("lightTheme") : t("darkTheme")} className="icon-button" onClick={toggle} type="button">
    {dark ? <Sun size={18} /> : <Moon size={18} />}
  </button>;
}
