"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import SaveConfirmationDialog, {
  type SaveDialogStage,
} from "@/components/SaveConfirmationDialog";

type ProfileUser = {
  id: string;
  names: string;
  email: string;
  academy_name: string | null;
  role: string;
  is_active: boolean;
  can_create_tournaments: boolean;
};

type ManagedUser = ProfileUser;
type UserAccessField = "can_create_tournaments" | "is_active";
type SaveDialog = {
  stage: SaveDialogStage;
  target: "profile" | "users";
  errorMessage?: string;
};

export default function ProfilePage() {
  const { t } = useI18n();
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [pendingUsers, setPendingUsers] = useState<ManagedUser[]>([]);
  const [names, setNames] = useState("");
  const [email, setEmail] = useState("");
  const [academyName, setAcademyName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingUsers, setSavingUsers] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [saveDialog, setSaveDialog] = useState<SaveDialog | null>(null);
  const [error, setError] = useState("");
  const hasProfileChanges =
    profile !== null &&
    (names.trim() !== profile.names ||
      email.trim().toLowerCase() !== profile.email.toLowerCase() ||
      academyName.trim() !== (profile.academy_name ?? ""));
  const hasUserChanges = users.some((user) => {
    const pendingUser = pendingUsers.find(
      (candidate) => candidate.id === user.id,
    );
    return (
      pendingUser !== undefined &&
      (pendingUser.email !== user.email ||
        pendingUser.can_create_tournaments !== user.can_create_tournaments ||
        pendingUser.is_active !== user.is_active)
    );
  });
  const dialogSaving = saveDialog?.target === "users" ? savingUsers : saving;
  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        const result = (await response.json()) as {
          error?: string;
          user?: ProfileUser;
        };
        if (!response.ok || !result.user) {
          throw new Error(result.error || "No se pudo cargar el perfil.");
        }

        if (!active) return;
        setProfile(result.user);
        setNames(result.user.names);
        setEmail(result.user.email);
        setAcademyName(result.user.academy_name ?? "");

        if (result.user.role === "SUPERADMIN") {
          const usersResponse = await fetch("/api/admin/users", {
            cache: "no-store",
          });
          const usersResult = (await usersResponse.json()) as {
            error?: string;
            users?: ManagedUser[];
          };
          if (!usersResponse.ok || !usersResult.users) {
            throw new Error(
              usersResult.error || "No se pudieron cargar los usuarios.",
            );
          }
          if (active) {
            setUsers(usersResult.users);
            setPendingUsers(usersResult.users);
          }
        }
      } catch (reason) {
        console.error("Error al cargar el perfil:", reason);
        if (active) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, [router]);

  function requestSaveConfirmation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasProfileChanges || saving) return;
    setSaveDialog({ stage: "confirm", target: "profile" });
  }

  function closeSaveDialog() {
    setSaveDialog(null);
  }

  async function saveProfile() {
    if (!hasProfileChanges || saving || saveDialog?.target !== "profile") return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names, email, academy_name: academyName }),
      });
      const result = (await response.json()) as {
        error?: string;
        user?: ProfileUser;
      };
      if (!response.ok || !result.user) {
        throw new Error(result.error || "No se pudo actualizar el perfil.");
      }
      const updatedUser = result.user;
      setProfile(updatedUser);
      setNames(updatedUser.names);
      setEmail(updatedUser.email);
      setAcademyName(updatedUser.academy_name ?? "");
      setUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.id === updatedUser.id ? updatedUser : user,
        ),
      );
      setPendingUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.id === updatedUser.id
            ? {
                ...user,
                names: updatedUser.names,
                email: updatedUser.email,
                academy_name: updatedUser.academy_name,
              }
            : user,
        ),
      );
      setSaveDialog({ stage: "success", target: "profile" });
    } catch (reason) {
      setSaveDialog({
        stage: "error",
        target: "profile",
        errorMessage:
          reason instanceof Error ? reason.message : String(reason),
      });
    } finally {
      setSaving(false);
    }
  }

  function updatePendingUserAccess(
    userId: string,
    field: UserAccessField,
    value: boolean,
  ) {
    setPendingUsers((currentUsers) =>
      currentUsers.map((user) =>
        user.id === userId ? { ...user, [field]: value } : user,
      ),
    );
  }

  function requestUserSaveConfirmation() {
    if (!hasUserChanges || savingUsers) return;
    setError("");
    setSaveDialog({ stage: "confirm", target: "users" });
  }

  async function saveUserChanges() {
    if (!hasUserChanges || savingUsers || saveDialog?.target !== "users") return;
    setSavingUsers(true);
    setError("");
    try {
      const changedUsers = pendingUsers.filter((pendingUser) => {
        const currentUser = users.find((user) => user.id === pendingUser.id);
        return (
          currentUser !== undefined &&
          (pendingUser.email !== currentUser.email ||
            pendingUser.can_create_tournaments !==
              currentUser.can_create_tournaments ||
            pendingUser.is_active !== currentUser.is_active)
        );
      });

      for (const pendingUser of changedUsers) {
        const currentUser = users.find((user) => user.id === pendingUser.id);
        const response = await fetch("/api/admin/users", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: pendingUser.id,
            ...(currentUser?.email !== pendingUser.email
              ? { email: pendingUser.email }
              : {}),
            can_create_tournaments: pendingUser.can_create_tournaments,
            is_active: pendingUser.is_active,
          }),
        });
        const result = (await response.json()) as {
          error?: string;
          user?: ManagedUser;
        };
        if (!response.ok || !result.user) {
          throw new Error(result.error || "No se pudo actualizar el usuario.");
        }

        const updatedUser = result.user;
        setUsers((currentUsers) =>
          currentUsers.map((user) =>
            user.id === updatedUser.id ? updatedUser : user,
          ),
        );
        setPendingUsers((currentUsers) =>
          currentUsers.map((user) =>
            user.id === updatedUser.id ? updatedUser : user,
          ),
        );
        if (updatedUser.id === profile?.id) {
          setProfile(updatedUser);
          setNames(updatedUser.names);
          setEmail(updatedUser.email);
          setAcademyName(updatedUser.academy_name ?? "");
        }
      }

      setSaveDialog({ stage: "success", target: "users" });
    } catch (reason) {
      setSaveDialog({
        stage: "error",
        target: "users",
        errorMessage:
          reason instanceof Error ? reason.message : String(reason),
      });
    } finally {
      setSavingUsers(false);
    }
  }

  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error(`No se pudo cerrar sesión (${response.status}).`);
      }
      router.replace("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <main className="page-shell profile-page">
      <Link href="/" className="back-link">
        <ArrowLeft size={16} />
        {t("home")}
      </Link>

      {loading && (
        <section className="panel">
          <p>{t("loading")}</p>
        </section>
      )}

      {profile && (
        <>
          <section className="panel profile-card">
            <div className="profile-card-heading">
              <div>
                <span className="eyebrow">{t("profile")}</span>
                <h1>{profile.names}</h1>
              </div>
              <button
                className="text-button profile-logout"
                type="button"
                onClick={logout}
                disabled={loggingOut}
              >
                <LogOut size={17} />
                {t("logout")}
              </button>
            </div>

            <div className="profile-grid">
              <div>
                <span className="eyebrow">{t("email")}</span>
                <p>{profile.email}</p>
              </div>
              <div>
                <span className="eyebrow">{t("academy")}</span>
                <p>{profile.academy_name || "—"}</p>
              </div>
            </div>

            <p className="profile-permission">
              <strong>{t("canCreateTournaments")}:</strong>{" "}
              {profile.can_create_tournaments
                ? t("createPermissionActive")
                : t("createPermissionInactive")}
            </p>

            <form
              className="stack-form profile-form"
              onSubmit={requestSaveConfirmation}
            >
              <h2>{t("editProfile")}</h2>
              <label>
                {t("name")}
                <input
                  required
                  maxLength={120}
                  value={names}
                  onChange={(event) => setNames(event.target.value)}
                />
              </label>
              <label>
                {t("email")}
                <input
                  type="email"
                  required
                  maxLength={320}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label>
                {t("academy")}
                <input
                  maxLength={120}
                  value={academyName}
                  onChange={(event) => setAcademyName(event.target.value)}
                />
              </label>
              <button
                className="button"
                type="submit"
                disabled={saving || !hasProfileChanges}
              >
                {saving ? t("loading") : t("saveChanges")}
              </button>
            </form>
          </section>

          {profile.role === "SUPERADMIN" && (
            <section className="profile-management">
              <h2>{t("userManagement")}</h2>
              {users.length === 0 ? (
                <p className="empty-panel">{t("noUsers")}</p>
              ) : (
                <div className="user-management-list">
                  {users.map((user) => {
                    const pendingUser =
                      pendingUsers.find((candidate) => candidate.id === user.id) ??
                      user;
                    return (
                      <article className="user-management-item" key={user.id}>
                        <div className="user-management-identity">
                          <strong>{user.names}</strong>
                          <div className="stack-form">
                            <label>
                              {t("email")}
                              <input
                                type="email"
                                required
                                maxLength={320}
                                value={pendingUser.email}
                                disabled={savingUsers}
                                onChange={(event) =>
                                  setPendingUsers((currentUsers) =>
                                    currentUsers.map((candidate) =>
                                      candidate.id === user.id
                                        ? {
                                            ...candidate,
                                            email: event.target.value,
                                          }
                                        : candidate,
                                    ),
                                  )
                                }
                              />
                            </label>
                          </div>
                          <small>{user.role}</small>
                        </div>
                        <div className="user-management-controls">
                          <label>
                            <input
                              type="checkbox"
                              checked={pendingUser.can_create_tournaments}
                              disabled={savingUsers}
                              onChange={(event) =>
                                updatePendingUserAccess(
                                  user.id,
                                  "can_create_tournaments",
                                  event.target.checked,
                                )
                              }
                            />
                            {t("canCreateTournaments")}
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={pendingUser.is_active}
                              disabled={savingUsers || user.id === profile.id}
                              onChange={(event) =>
                                updatePendingUserAccess(
                                  user.id,
                                  "is_active",
                                  event.target.checked,
                                )
                              }
                            />
                            {t("accountActive")}
                          </label>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              <button
                className="button"
                type="button"
                disabled={!hasUserChanges || savingUsers}
                onClick={requestUserSaveConfirmation}
              >
                {savingUsers ? t("loading") : t("saveChanges")}
              </button>
            </section>
          )}
        </>
      )}

      {saveDialog && (
        <SaveConfirmationDialog
          open
          stage={saveDialog.stage}
          title={
            saveDialog.stage === "error"
              ? t("saveErrorTitle")
              : t(
                  saveDialog.target === "users"
                    ? saveDialog.stage === "success"
                      ? "userChangesSaved"
                      : "confirmUserChangesTitle"
                    : saveDialog.stage === "success"
                      ? "profileSaved"
                      : "confirmSaveTitle",
                )
          }
          description={
            saveDialog.stage === "error"
              ? saveDialog.errorMessage || t("saveErrorMessage")
              : t(
                  saveDialog.target === "users"
                    ? saveDialog.stage === "success"
                      ? "userChangesSavedMessage"
                      : "confirmUserChangesMessage"
                    : saveDialog.stage === "success"
                      ? "profileUpdateSuccess"
                      : "confirmSaveProfile",
                )
          }
          saving={dialogSaving}
          confirmLabel={t("confirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("ok")}
          savingLabel={t("loading")}
          onCancel={closeSaveDialog}
          onClose={closeSaveDialog}
          onConfirm={() => {
            if (saveDialog.target === "users") {
              void saveUserChanges();
            } else {
              void saveProfile();
            }
          }}
        />
      )}
    </main>
  );
}
