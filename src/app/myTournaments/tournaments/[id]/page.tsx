"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Dices, Plus, Save, Users } from "lucide-react";
import TeamDisplay from "@/components/TeamDisplay";
import { fetchMatches, fetchTournamentBundle } from "@/lib/tournament-data";
import { getSupabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import type { MatchWithTeams, TeamWithParticipants, TournamentOverview } from "@/types/database";

export default function TournamentAdminDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [tournament, setTournament] = useState<TournamentOverview | null>(null);
  const [matches, setMatches] = useState<MatchWithTeams[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [people, setPeople] = useState([{ full_name: "", age: "", contact: "" }, { full_name: "", age: "", contact: "" }]);
  const [bracketName, setBracketName] = useState("");
  const [prizeTitle, setPrizeTitle] = useState("");
  const [prizeBracket, setPrizeBracket] = useState("");
  const [refereePin, setRefereePin] = useState("");

  const reload = useCallback(async () => {
    const supabase = getSupabase();
    const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
    if (!sessionResponse.ok) { router.replace("/login"); throw new Error("Iniciá sesión para administrar este torneo."); }
    const { user } = await sessionResponse.json() as {
      user: { id: string; role: "ADMIN" | "SUPERADMIN" };
    };
    const [bundle, matchRows] = await Promise.all([fetchTournamentBundle(id), fetchMatches(id)]);
    if (bundle.user_id !== user.id && user.role !== "SUPERADMIN") throw new Error("No tienes permiso para administrar este torneo.");
    const { data: pinData, error: pinError } = await supabase.from("tournaments").select("referee_pin").eq("id", id).single();
    if (pinError) throw pinError;
    setRefereePin(pinData.referee_pin);
    setTournament(bundle);
    setMatches(matchRows);
    setPrizeBracket((current) => current || bundle.brackets[0]?.id || "");
  }, [id, router]);

  useEffect(() => {
    void reload().catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, [reload]);

  async function addTeam(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const supabase = getSupabase();
      const validPeople = people.filter((person) => person.full_name.trim());
      if (validPeople.length < (tournament?.min_players_per_team ?? 1)) throw new Error(`Ingresá al menos ${tournament?.min_players_per_team} participante(s).`);
      if ((tournament?.teams.length ?? 0) >= (tournament?.teams_count ?? 0)) throw new Error("Se alcanzó el límite de equipos del torneo.");
      const ids: string[] = [];
      for (const person of validPeople) {
        const { data, error: participantError } = await supabase.from("participants").insert({
          full_name: person.full_name.trim(), age: person.age ? Number(person.age) : null, contact: person.contact.trim() || null,
        }).select("id").single();
        if (participantError) throw participantError;
        ids.push(data.id);
      }
      const { error: teamError } = await supabase.from("teams").insert({
        tournament_id: id, name: teamName.trim() || null, participant_ids: ids,
      });
      if (teamError) throw teamError;
      setTeamName(""); setPeople([{ full_name: "", age: "", contact: "" }, { full_name: "", age: "", contact: "" }]);
      await reload(); setNotice("Equipo agregado.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function updateTournament(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const form = new FormData(event.currentTarget);
    try {
      const supabase = getSupabase();
      const { error: updateError } = await supabase.from("tournaments").update({
        name: String(form.get("name")), status: String(form.get("status")),
        teams_count: Number(form.get("teams_count")), periods_count: Number(form.get("periods_count")),
        has_group_stage: form.get("has_group_stage") === "on", groups_count: Number(form.get("groups_count")),
        qualifiers_per_group: Number(form.get("qualifiers_per_group")), min_players_per_team: Number(form.get("min_players_per_team")),
        max_players_per_team: Number(form.get("max_players_per_team")), target_points: form.get("target_points") ? Number(form.get("target_points")) : null,
        min_point_diff: form.get("min_point_diff") ? Number(form.get("min_point_diff")) : null,
        period_duration_minutes: form.get("period_duration_minutes") ? Number(form.get("period_duration_minutes")) : null,
        grace_period_hours: Number(form.get("grace_period_hours")), updated_at: new Date().toISOString(),
      }).eq("id", id);
      if (updateError) throw updateError;
      await reload(); setNotice("Reglas actualizadas.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function createGroupsAndAssign() {
    if (!tournament || !tournament.has_group_stage) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const supabase = getSupabase();
      if (tournament.groups_count < 1) throw new Error("Configura al menos un grupo antes de asignar equipos.");
      if (tournament.groups?.length) throw new Error("Ya existen grupos. Para evitar perder resultados no se reemplazan automáticamente.");
      const groupPayload = Array.from({ length: tournament.groups_count }, (_, index) => ({
        tournament_id: id, name: `Grupo ${String.fromCharCode(65 + index)}`, code: String.fromCharCode(65 + index),
      }));
      const { data: groups, error: groupError } = await supabase.from("groups").insert(groupPayload).select("*");
      if (groupError) throw groupError;
      const assignments = tournament.teams.map((team, index) => ({
        group_id: groups[index % groups.length].id, team_id: team.id, points: 0, score_for: 0, score_against: 0, score_diff: 0,
      }));
      if (assignments.length) {
        const { error: entryError } = await supabase.from("group_entries").insert(assignments);
        if (entryError) throw entryError;
      }
      await reload(); setNotice("Grupos y asignaciones creados.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function generateMatches(randomize: boolean) {
    if (!tournament) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const supabase = getSupabase();
      if (matches.some((match) => match.status !== "SCHEDULED")) throw new Error("No se pueden regenerar cruces después de iniciar un partido.");
      if (matches.length) {
        const { error: deleteError } = await supabase.from("matches").delete().eq("tournament_id", id).eq("status", "SCHEDULED");
        if (deleteError) throw deleteError;
      }
      let payload: Record<string, unknown>[] = [];
      if (tournament.has_group_stage) {
        const { data: entries, error: entriesError } = await supabase.from("group_entries").select("group_id, team_id").in("group_id", (tournament.groups ?? []).map((group) => group.id));
        if (entriesError) throw entriesError;
        for (const group of tournament.groups ?? []) {
          const groupTeams = (entries ?? []).filter((entry) => entry.group_id === group.id).map((entry) => entry.team_id as string);
          for (let a = 0; a < groupTeams.length; a++) for (let b = a + 1; b < groupTeams.length; b++) {
            payload.push({ tournament_id: id, group_id: group.id, round_name: "Fase de grupos", team_a_id: groupTeams[a], team_b_id: groupTeams[b], status: "SCHEDULED", period_sequence: [] });
          }
        }
      } else {
        let participants = tournament.teams.map((team) => team.id);
        if (randomize) participants = shuffle(participants);
        const bracket = tournament.brackets[0];
        if (!bracket) throw new Error("Agregá una llave antes de generar los cruces eliminatorios.");
        const bracketSize = 2 ** Math.ceil(Math.log2(participants.length));
        const preliminaryMatches = participants.length - bracketSize / 2;
        const nextSlots: Array<{ teamId: string | null; reference: string | null }> = [];
        for (let index = 0; index < preliminaryMatches; index++) {
          const matchNumber = payload.length + 1;
          payload.push({
            tournament_id: id, bracket_id: bracket.id, round_name: bracket.name,
            team_a_id: participants[index * 2], team_b_id: participants[index * 2 + 1],
            status: "SCHEDULED", period_sequence: [],
          });
          nextSlots.push({ teamId: null, reference: `Ganador M${matchNumber}` });
        }
        for (const teamId of participants.slice(preliminaryMatches * 2)) nextSlots.push({ teamId, reference: null });
        let slots = nextSlots;
        let roundNumber = 2;
        while (slots.length > 1) {
          const nextRound: Array<{ teamId: string | null; reference: string | null }> = [];
          for (let index = 0; index < slots.length; index += 2) {
            const sideA = slots[index];
            const sideB = slots[index + 1];
            const matchNumber = payload.length + 1;
            payload.push({
              tournament_id: id, bracket_id: bracket.id,
              round_name: slots.length === 2 ? "Final" : `${bracket.name} · Ronda ${roundNumber}`,
              team_a_id: sideA.teamId, team_b_id: sideB.teamId,
              slot_a_ref: sideA.reference, slot_b_ref: sideB.reference,
              status: "SCHEDULED", period_sequence: [],
            });
            nextRound.push({ teamId: null, reference: `Ganador M${matchNumber}` });
          }
          slots = nextRound;
          roundNumber++;
        }
      }
      if (!payload.length) throw new Error("No hay suficientes equipos asignados para generar partidos.");
      const { error: insertError } = await supabase.from("matches").insert(payload);
      if (insertError) throw insertError;
      await reload(); setNotice(randomize ? "Cruces sorteados." : "Partidos generados.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function changeMatch(matchId: string, side: "team_a_id" | "team_b_id", teamId: string) {
    try {
      const supabase = getSupabase();
      const update = side === "team_a_id"
        ? { team_a_id: teamId || null, slot_a_ref: null, updated_at: new Date().toISOString() }
        : { team_b_id: teamId || null, slot_b_ref: null, updated_at: new Date().toISOString() };
      const { error: updateError } = await supabase.from("matches").update(update).eq("id", matchId).eq("status", "SCHEDULED");
      if (updateError) throw updateError;
      await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  }

  async function addBracket(event: FormEvent) {
    event.preventDefault(); if (!bracketName.trim()) return;
    try {
      const supabase = getSupabase();
      const { error: insertError } = await supabase.from("tournament_brackets").insert({
        tournament_id: id, name: bracketName.trim(), qualifiers_count: tournament?.teams_count ?? 0,
        source_ranks: [], order_index: tournament?.brackets.length ?? 0,
      });
      if (insertError) throw insertError;
      setBracketName(""); await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  }

  async function editBracket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const supabase = getSupabase();
      const { error: updateError } = await supabase.from("tournament_brackets").update({
        name: String(form.get("name")).trim(), qualifiers_count: Number(form.get("qualifiers_count")),
      }).eq("id", String(form.get("bracket_id")));
      if (updateError) throw updateError;
      await reload(); setNotice("Llave actualizada.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  }

  async function addPrize(event: FormEvent) {
    event.preventDefault(); if (!prizeTitle.trim() || !prizeBracket) return;
    try {
      const supabase = getSupabase();
      const { error: insertError } = await supabase.from("prizes").insert({
        tournament_id: id, bracket_id: prizeBracket, rank_position: tournament?.prizes.length ? tournament.prizes.length + 1 : 1,
        title: prizeTitle.trim(), description: null,
      });
      if (insertError) throw insertError;
      setPrizeTitle(""); await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  }

  async function editPrize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const supabase = getSupabase();
      const { error: updateError } = await supabase.from("prizes").update({
        title: String(form.get("title")).trim(), description: String(form.get("description")).trim() || null,
        rank_position: Number(form.get("rank_position")),
      }).eq("id", String(form.get("prize_id")));
      if (updateError) throw updateError;
      await reload(); setNotice("Premio actualizado.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  }

  if (!tournament) return <main className="page-shell narrow-page"><Link href="/myTournaments" className="back-link"><ArrowLeft size={16} />Volver</Link><p className={error ? "notice notice-error" : "empty-state"}>{error || "Cargando..."}</p></main>;
  return <main className="page-shell admin-page">
    <Link href="/myTournaments" className="back-link"><ArrowLeft size={16} />Volver a mis torneos</Link>
    <div className="section-heading admin-heading"><div><span className="eyebrow">ADMINISTRACIÓN</span><h1>{tournament.name}</h1></div><Link className="button button-outline" href={`/t/${id}`}>Ver página pública</Link></div>
    {error && <p className="notice notice-error">{error}</p>}{notice && <p className="notice">{notice}</p>}
    <div className="admin-layout">
      <div className="admin-main-column">
        <section className="panel admin-panel"><span className="eyebrow">CONFIGURACIÓN</span><h2>Reglas y formato</h2>
          <form className="admin-form" onSubmit={updateTournament}>
            <label className="wide-field">Nombre<input name="name" required defaultValue={tournament.name} /></label>
            <label>Estado<select name="status" defaultValue={tournament.status}><option value="draft">Por venir</option><option value="active">En curso</option><option value="finished">Finalizado</option></select></label>
            <label>Equipos<input name="teams_count" type="number" min="2" defaultValue={tournament.teams_count} /></label>
            <label>Jugadores mín.<input name="min_players_per_team" type="number" min="1" defaultValue={tournament.min_players_per_team} /></label>
            <label>Jugadores máx.<input name="max_players_per_team" type="number" min="1" defaultValue={tournament.max_players_per_team} /></label>
            <label>Sets / períodos<input name="periods_count" type="number" min="1" defaultValue={tournament.periods_count} /></label>
            <label>Puntos objetivo<input name="target_points" type="number" min="1" defaultValue={tournament.target_points ?? ""} /></label>
            <label>Diferencia mínima<input name="min_point_diff" type="number" min="1" defaultValue={tournament.min_point_diff ?? ""} /></label>
            <label>Minutos por período<input name="period_duration_minutes" type="number" min="1" defaultValue={tournament.period_duration_minutes ?? ""} /></label>
            <label>Horas para revisión<input name="grace_period_hours" type="number" min="0" defaultValue={tournament.grace_period_hours} /></label>
            <label className="checkbox-row wide-field"><input name="has_group_stage" type="checkbox" defaultChecked={tournament.has_group_stage} />Incluir fase de grupos</label>
            <label>Grupos<input name="groups_count" type="number" min="0" defaultValue={tournament.groups_count} /></label>
            <label>Clasifican por grupo<input name="qualifiers_per_group" type="number" min="0" defaultValue={tournament.qualifiers_per_group} /></label>
            <button className="button wide-field" disabled={busy}><Save size={16} />Guardar reglas</button>
          </form>
        </section>
        <section className="panel admin-panel"><div className="content-heading"><div><span className="eyebrow">INSCRIPCIONES</span><h2>Equipos y duplas</h2></div><span className="quiet-count">{tournament.teams.length}/{tournament.teams_count}</span></div>
          <form className="stack-form" onSubmit={addTeam}><label>Nombre del equipo <span className="quiet-count">(opcional)</span><input value={teamName} onChange={(event) => setTeamName(event.target.value)} placeholder="Se mostrarán los nombres si queda vacío" /></label>
            {people.map((person, index) => <div className="participant-fields" key={index}><label>Participante {index + 1}<input required={index < tournament.min_players_per_team} value={person.full_name} onChange={(event) => setPeople((prev) => prev.map((item, i) => i === index ? { ...item, full_name: event.target.value } : item))} /></label>
              <label>Edad<input type="number" min="1" value={person.age} onChange={(event) => setPeople((prev) => prev.map((item, i) => i === index ? { ...item, age: event.target.value } : item))} /></label>
              <label>Contacto<input value={person.contact} onChange={(event) => setPeople((prev) => prev.map((item, i) => i === index ? { ...item, contact: event.target.value } : item))} /></label></div>)}
            {people.length < tournament.max_players_per_team && <button className="text-button" type="button" onClick={() => setPeople((prev) => [...prev, { full_name: "", age: "", contact: "" }])}><Plus size={15} />Agregar participante</button>}
            <button className="button" disabled={busy || tournament.teams.length >= tournament.teams_count}><Users size={16} />Agregar equipo</button>
          </form>
          <div className="registered-teams admin-team-list">{tournament.teams.map((team: TeamWithParticipants, index) => <div className="registered-team" key={team.id}><span className="team-number">{index + 1}</span><TeamDisplay team={team} /></div>)}</div>
        </section>
        <section className="panel admin-panel"><span className="eyebrow">FIXTURE</span><h2>Fases y cruces</h2>
          {tournament.has_group_stage && <div className="fixture-actions"><button className="button button-outline" onClick={createGroupsAndAssign} disabled={busy || Boolean(tournament.groups?.length)}><Users size={16} />Crear grupos y asignar equipos</button></div>}
          <div className="fixture-actions"><button className="button button-outline" onClick={() => generateMatches(false)} disabled={busy}><Plus size={16} />Generar partidos</button><button className="button" onClick={() => generateMatches(true)} disabled={busy}><Dices size={16} />Sortear cruces</button></div>
          <div className="admin-match-list">{matches.map((match) => <div className="admin-match-row" key={match.id}><span className="eyebrow">{match.round_name}</span>
            {match.status === "SCHEDULED" ? <div className="match-edit-selects"><select aria-label="Equipo A" value={match.team_a_id ?? ""} onChange={(event) => void changeMatch(match.id, "team_a_id", event.target.value)}><option value="">Equipo A</option>{tournament.teams.map((team) => <option key={team.id} value={team.id}>{team.name || team.participants.map((p) => p.full_name).join(" / ")}</option>)}</select><span>vs</span><select aria-label="Equipo B" value={match.team_b_id ?? ""} onChange={(event) => void changeMatch(match.id, "team_b_id", event.target.value)}><option value="">Equipo B</option>{tournament.teams.map((team) => <option key={team.id} value={team.id}>{team.name || team.participants.map((p) => p.full_name).join(" / ")}</option>)}</select></div>
              : <div className="match-edit-selects"><TeamDisplay team={match.team_a} /><span>vs</span><TeamDisplay team={match.team_b} /></div>}</div>)}</div>
        </section>
      </div>
      <aside className="admin-side-column">
        <section className="panel admin-panel"><span className="eyebrow">{t("referee")}</span><h2>{t("refereePin")}</h2><p className="pin-code">{refereePin || "------"}</p><p className="empty-inline">Compartí este PIN solo con el planillero.</p></section>
        <section className="panel admin-panel"><span className="eyebrow">{t("phases")}</span><h2>Fases eliminatorias</h2>
          <div className="simple-list">{tournament.brackets.map((bracket) => <form className="edit-config-form" key={bracket.id} onSubmit={editBracket}>
            <input type="hidden" name="bracket_id" value={bracket.id} /><label>Llave<input name="name" required defaultValue={bracket.name} /></label>
            <label>Clasifican<input name="qualifiers_count" type="number" min="1" defaultValue={bracket.qualifiers_count} /></label>
            <button type="submit" className="text-button">Guardar</button>
          </form>)}</div>
          <form className="inline-form" onSubmit={addBracket}><input placeholder="Nombre de la llave" value={bracketName} onChange={(event) => setBracketName(event.target.value)} required /><button className="icon-button" aria-label="Agregar llave"><Plus size={17} /></button></form>
        </section>
        <section className="panel admin-panel"><span className="eyebrow">{t("recognitions")}</span><h2>Premios</h2>
          <div className="simple-list">{tournament.prizes.map((prize) => <form className="edit-config-form" key={prize.id} onSubmit={editPrize}>
            <input type="hidden" name="prize_id" value={prize.id} /><label>Premio<input name="title" required defaultValue={prize.title} /></label>
            <label>Detalle<input name="description" defaultValue={prize.description ?? ""} /></label>
            <label>Puesto<input name="rank_position" type="number" min="1" defaultValue={prize.rank_position} /></label>
            <button type="submit" className="text-button">Guardar</button>
          </form>)}</div>
          {tournament.brackets.length ? <form className="stack-form compact-form" onSubmit={addPrize}><label>Llave<select value={prizeBracket} onChange={(event) => setPrizeBracket(event.target.value)}>{tournament.brackets.map((bracket) => <option value={bracket.id} key={bracket.id}>{bracket.name}</option>)}</select></label><label>Premio<input required value={prizeTitle} onChange={(event) => setPrizeTitle(event.target.value)} placeholder="Ej. Campeones" /></label><button className="button button-outline"><Plus size={15} />Agregar premio</button></form> : <p className="empty-inline">Agregá una llave para configurar premios.</p>}
        </section>
      </aside>
    </div>
  </main>;
}

function shuffle(items: string[]): string[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
