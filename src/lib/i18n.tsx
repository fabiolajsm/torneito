"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Language = "es" | "en";
const translations = {
  es: {
    home: "Inicio",
    tournaments: "Torneos",
    admin: "Admin",
    login: "Ingresar",
    loginTitle: "Ingresa a tu cuenta",
    search: "Buscar por nombre...",
    current: "Actuales",
    finished: "Finalizados",
    upcoming: "Por venir",
    grid: "Grilla",
    list: "Listado",
    groups: "Grupos",
    teams: "Equipos",
    matches: "Partidos",
    rules: "Reglas",
    prizes: "Premios",
    standings: "Tabla de posiciones",
    noTournaments: "No hay torneos para mostrar",
    loading: "Cargando...",
    draft: "Por venir",
    active: "En curso",
    completed: "Finalizado",
    scheduled: "Programado",
    live: "En vivo",
    grace: "En revisión",
    locked: "Cerrado",
    sport: "Deporte",
    back: "Volver",
    tournamentNotFound: "No se encontró el torneo.",
    configure: "Configura Supabase para comenzar.",
    language: "Idioma",
    lightTheme: "Cambiar a tema claro",
    darkTheme: "Cambiar a tema oscuro",
    referee: "Planillero",
    submit: "Guardar",
    name: "Nombre",
    email: "Correo",
    password: "Contraseña",
    showPassword: "Mostrar contraseña",
    hidePassword: "Ocultar contraseña",
    createTournament: "Crear torneo",
    newTournament: "Nuevo torneo",
    noMatches: "Todavía no hay partidos.",
    heroSubtitle:
      "Beach vóley, vóley y fútbol. Organizá, jugá y viví cada punto.",
    catalogHeading: "ENCUENTRA",
    catalogHeadingTitle: "Tus torneos",
    teamUnit: "equipos",
    groupCount: "grupos",
    directElimination: "Eliminación directa",
    periodUnit: "períodos",
    matchCount: "partidos",
    rulesFormat: "Formato del torneo",
    formatLabel: "Formato",
    qualifiers: "clasifican",
    playersPerTeam: "Jugadores por equipo",
    periodsPerMatch: "Períodos por partido",
    targetPoints: "Puntos objetivo",
    minDifference: "diferencia",
    duration: "Duración",
    upcomingHeadline: "El torneo está por comenzar",
    upcomingBody:
      "Las fases y partidos se habilitarán cuando el torneo esté activo.",
    registrations: "Inscripciones",
    teamRegistrations: "Equipos inscriptos",
    noRegistrations: "Las inscripciones aparecerán aquí.",
    prizesSoon: "Premios por anunciar.",
    group: "Grupo",
    groupPhase: "Fase de grupos",
    detailTitle: "Detalle del partido",
    scorekeeperSheet: "Planilla de juego",
    pinLabel: "PIN del torneo",
    enter: "Ingresar",
    selectMatch: "Seleccionar partido",
    match: "Partido",
    periodType: "Tipo de período",
    regularPeriod: "Set / tiempo",
    penaltyPeriod: "Penales",
    periodNumber: "Set / período",
    scoreTeamA: "Puntos A",
    scoreTeamB: "Puntos B",
    completeMatch: "Completar partido",
    completedForReview: "Partido completado; comenzó el período de revisión.",
    myTournaments: "Mis torneos",
    yourSpace: "TU ESPACIO",
    noCreatedTournaments: "Aún no creaste torneos.",
    startOrganizing: "EMPEZÁ A ORGANIZAR",
    newTournamentHelp:
      "Definí lo básico. Podrás ajustar las reglas y completar los equipos después.",
    tournamentName: "Nombre del torneo",
    teamQuantity: "Cantidad de equipos",
    includeGroupPhase: "Incluir fase de grupos",
    tournamentSettings: "CONFIGURACIÓN",
    registrationSection: "INSCRIPCIONES",
    fixtures: "FIXTURE",
    phases: "Fases eliminatorias",
    recognitions: "RECONOCIMIENTOS",
    refereePin: "PIN DEL PLANILLERO",
    footer: "website hecha por ",
  },
  en: {
    home: "Home",
    tournaments: "Tournaments",
    admin: "Admin",
    login: "Sign in",
    loginTitle: "Sign in",
    search: "Search by name...",
    current: "Current",
    finished: "Finished",
    upcoming: "Upcoming",
    grid: "Grid",
    list: "List",
    groups: "Groups",
    teams: "Teams",
    matches: "Matches",
    rules: "Rules",
    prizes: "Prizes",
    standings: "Standings",
    noTournaments: "No tournaments to display",
    loading: "Loading...",
    draft: "Upcoming",
    active: "In progress",
    completed: "Finished",
    scheduled: "Scheduled",
    live: "Live",
    grace: "Under review",
    locked: "Locked",
    sport: "Sport",
    back: "Back",
    tournamentNotFound: "Tournament not found.",
    configure: "Configure Supabase to get started.",
    language: "Language",
    lightTheme: "Switch to light theme",
    darkTheme: "Switch to dark theme",
    referee: "Scorekeeper",
    submit: "Save",
    name: "Name",
    email: "Email",
    password: "Password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    createTournament: "Create tournament",
    newTournament: "New tournament",
    noMatches: "No matches yet.",
    heroSubtitle:
      "Beach volleyball, volleyball and football. Organize, play and enjoy every point.",
    catalogHeading: "FIND",
    catalogHeadingTitle: "Your tournaments",
    teamUnit: "teams",
    groupCount: "groups",
    directElimination: "Single elimination",
    periodUnit: "periods",
    matchCount: "matches",
    rulesFormat: "Tournament format",
    formatLabel: "Format",
    qualifiers: "advance",
    playersPerTeam: "Players per team",
    periodsPerMatch: "Periods per match",
    targetPoints: "Target points",
    minDifference: "difference",
    duration: "Duration",
    upcomingHeadline: "The tournament is about to begin",
    upcomingBody:
      "Phases and matches will be available once the tournament is active.",
    registrations: "Registrations",
    teamRegistrations: "Registered teams",
    noRegistrations: "Registrations will appear here.",
    prizesSoon: "Prizes to be announced.",
    group: "Group",
    groupPhase: "Group stage",
    detailTitle: "Match details",
    scorekeeperSheet: "Scorekeeper sheet",
    pinLabel: "Tournament PIN",
    enter: "Sign in",
    selectMatch: "Select a match",
    match: "Match",
    periodType: "Period type",
    regularPeriod: "Set / period",
    penaltyPeriod: "Penalties",
    periodNumber: "Set / period",
    scoreTeamA: "Team A score",
    scoreTeamB: "Team B score",
    completeMatch: "Complete match",
    completedForReview: "Match completed; the review period has started.",
    myTournaments: "My tournaments",
    yourSpace: "YOUR SPACE",
    noCreatedTournaments: "You haven't created a tournament yet.",
    startOrganizing: "START ORGANIZING",
    newTournamentHelp:
      "Set the basics. You can adjust rules and add teams later.",
    tournamentName: "Tournament name",
    teamQuantity: "Number of teams",
    includeGroupPhase: "Include group stage",
    tournamentSettings: "SETTINGS",
    registrationSection: "REGISTRATIONS",
    fixtures: "FIXTURES",
    phases: "Knockout brackets",
    recognitions: "AWARDS",
    refereePin: "SCOREKEEPER PIN",
    footer: "website made by ",
  },
} as const;

type TranslationKey = keyof typeof translations.es;
interface I18nValue {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: TranslationKey) => string;
}
const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>("es");
  useEffect(() => {
    const saved = localStorage.getItem("torneito-language");
    if (saved === "es" || saved === "en") setLanguageState(saved);
    document.documentElement.lang = saved === "en" ? "en" : "es";
  }, []);
  const setLanguage = (next: Language) => {
    setLanguageState(next);
    localStorage.setItem("torneito-language", next);
    document.documentElement.lang = next;
  };
  const value = useMemo(
    () => ({
      language,
      setLanguage,
      t: (key: TranslationKey) => translations[language][key],
    }),
    [language],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n debe usarse dentro de I18nProvider.");
  return context;
}

export function translateStatus(status: string, t: I18nValue["t"]): string {
  const labels: Record<string, TranslationKey> = {
    draft: "draft",
    active: "active",
    finished: "completed",
    SCHEDULED: "scheduled",
    LIVE: "live",
    COMPLETED_GRACE: "grace",
    LOCKED: "locked",
  };
  const key = labels[status];
  return key ? t(key) : status;
}
