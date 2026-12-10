"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";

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

export default function ProfilePage() {
  const { t } = useI18n();
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [names, setNames] = useState("");
  const [academyName, setAcademyName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [saveDialog, setSaveDialog] = useState<"confirm" | "success" | null>(
    null,
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const saveConfirmationRef = useRef<HTMLDialogElement>(null);
  const hasProfileChanges =
    profile !== null &&
    (names.trim() !== profile.names ||
      academyName.trim() !== (profile.academy_name ?? ""));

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
          if (active) setUsers(usersResult.users);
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

  useEffect(() => {
    if (
      saveDialog &&
      saveConfirmationRef.current &&
      !saveConfirmationRef.current.open
    ) {
      saveConfirmationRef.current.showModal();
    }
  }, [saveDialog]);

  function requestSaveConfirmation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasProfileChanges || saving) return;
    setSaveDialog("confirm");
  }

  function closeSaveDialog() {
    if (saveConfirmationRef.current?.open) {
      saveConfirmationRef.current.close();
    }
    setSaveDialog(null);
  }

  async function saveProfile() {
    if (!hasProfileChanges || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names, academy_name: academyName }),
      });
      const result = (await response.json()) as {
        error?: string;
        user?: ProfileUser;
      };
      if (!response.ok || !result.user) {
        throw new Error(result.error || "No se pudo actualizar el perfil.");
      }
      setProfile(result.user);
      setNames(result.user.names);
      setAcademyName(result.user.academy_name ?? "");
      setNotice(t("profileSaved"));
      setSaveDialog("success");
    } catch (reason) {
      closeSaveDialog();
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  async function updateUserAccess(
    userId: string,
    field: UserAccessField,
    value: boolean,
  ) {
    setUpdatingUserId(userId);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: userId, [field]: value }),
      });
      const result = (await response.json()) as {
        error?: string;
        user?: ManagedUser;
      };
      const updatedUser = result.user;
      if (!response.ok || !updatedUser) {
        throw new Error(result.error || "No se pudo actualizar el usuario.");
      }
      setUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.id === updatedUser.id ? updatedUser : user,
        ),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setUpdatingUserId(null);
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
                  {users.map((user) => (
                    <article className="user-management-item" key={user.id}>
                      <div className="user-management-identity">
                        <strong>{user.names}</strong>
                        <span>{user.email}</span>
                        <small>{user.role}</small>
                      </div>
                      <div className="user-management-controls">
                        <label>
                          <input
                            type="checkbox"
                            checked={user.can_create_tournaments}
                            disabled={updatingUserId !== null}
                            onChange={(event) =>
                              void updateUserAccess(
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
                            checked={user.is_active}
                            disabled={
                              updatingUserId !== null || user.id === profile.id
                            }
                            onChange={(event) =>
                              void updateUserAccess(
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
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {saveDialog && (
        <dialog
          ref={saveConfirmationRef}
          className="save-confirmation"
          role="alertdialog"
          aria-labelledby="profile-save-dialog-title"
          aria-describedby="profile-save-dialog-description"
          onCancel={(event) => {
            if (saveDialog === "success" || saving) event.preventDefault();
            else setSaveDialog(null);
          }}
          onClick={(event) => {
            if (
              saveDialog === "confirm" &&
              !saving &&
              event.target === event.currentTarget
            ) {
              closeSaveDialog();
            }
          }}
        >
          <h2 id="profile-save-dialog-title">
            {t(saveDialog === "success" ? "profileSaved" : "confirmSaveTitle")}
          </h2>
          <p id="profile-save-dialog-description">
            {t(
              saveDialog === "success"
                ? "profileUpdateSuccess"
                : "confirmSaveProfile",
            )}
          </p>
          <div className="save-confirmation-actions">
            {saveDialog === "success" ? (
              <button
                className="button"
                type="button"
                onClick={closeSaveDialog}
                autoFocus
              >
                {t("ok")}
              </button>
            ) : (
              <>
                <button
                  className="button button-outline"
                  type="button"
                  onClick={closeSaveDialog}
                  disabled={saving}
                  autoFocus
                >
                  {t("cancel")}
                </button>
                <button
                  className="button"
                  type="button"
                  onClick={() => void saveProfile()}
                  disabled={saving}
                >
                  {saving ? t("loading") : t("confirm")}
                </button>
              </>
            )}
          </div>
        </dialog>
      )}
    </main>
  );
}
