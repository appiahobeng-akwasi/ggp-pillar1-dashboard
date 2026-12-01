#!/bin/sh
# Rebuilds the private guide database and adds the example accounts the screenshots use.
# The repository's .env must point DATABASE_URL at a database of its own on this machine, named
# ggp_guide_shots (never the shared one): npm run db:reset deletes everything in it.
set -e
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$ROOT"

# The scripts below take DATABASE_URL from the environment before .env, and from the file
# ENV_FILE names instead of .env. So read the address from .env here, check it, and hand that
# exact address to every command: an address already exported in the shell, or an ENV_FILE,
# can then not send the reset anywhere else.
[ -f .env ] || { echo "No .env in $ROOT. See docs/manuals/walkthrough/README.md." >&2; exit 1; }
URL="$(sed -n 's/^DATABASE_URL=//p' .env | tail -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/")"
node -e '
  let url;
  try { url = new URL(process.argv[1]); } catch { process.exit(1); }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const local = ["localhost", "127.0.0.1", "::1"].includes(host);
  process.exit(local && url.pathname === "/ggp_guide_shots" ? 0 : 1);
' "$URL" || { echo "DATABASE_URL in .env must be the ggp_guide_shots database on this machine. Nothing was changed." >&2; exit 1; }
unset ENV_FILE
export DATABASE_URL="$URL"

DB="docker exec supabase_db_ggp-pillar1-dashboard psql -q -U postgres -d ggp_guide_shots -c"
npm run -s db:reset > /dev/null
add() { npm run -s users:add -- "$@" --language "$LANGUAGE" > /dev/null; }
# GUIDE_LANG=fr makes the people of the French edition: French names, French as their language.
if [ "$GUIDE_LANG" = fr ]; then
  LANGUAGE=fr; ADMIN="Administrateur (démo)"; SECRETARIAT="Secrétariat (démo)"; LEAD="Responsable de réforme (démo)"; CONTRIBUTOR="Point focal (démo)"
  MERL="Chargé de suivi-évaluation (démo)"; VIEWER="Lecteur (démo)"; COUNTERPART="Partie gouvernementale (démo)"; FOCAL="Point focal BCC (démo)"
else
  LANGUAGE=en; ADMIN="Demo Administrator"; SECRETARIAT="Demo Secretariat"; LEAD="Demo Reform Lead"; CONTRIBUTOR="Demo Contributor"
  MERL="Demo MERL Officer"; VIEWER="Demo Viewer"; COUNTERPART="Demo Counterpart"; FOCAL="Demo Focal Point"
fi
add --email admin@example.org --name "$ADMIN" --role programme_admin
add --email secretariat@example.org --name "$SECRETARIAT" --role programme_admin
add --email lead@example.org --name "$LEAD" --role reform_lead --scope RA1:approve --scope RA2:approve
add --email contributor@example.org --name "$CONTRIBUTOR" --role contributor --scope RA1 --scope RA2
add --email merl@example.org --name "$MERL" --role merl_officer
add --email viewer@example.org --name "$VIEWER" --role viewer_internal
add --email counterpart@example.org --name "$COUNTERPART" --role viewer_counterpart --scope RA1
npm run -s people:add -- --name "$FOCAL" --institution BCC > /dev/null
$DB "update app_users set auth_user_id = gen_random_uuid(), last_sign_in_at = now() - interval '1 day', invite_expires_at = null;
     update people set institution_id = (select institution_id from institutions where name = 'BCC') where email = 'counterpart@example.org';
     update milestones set owner_person_id = (select person_id from people where email = 'contributor@example.org') where milestone_id in ('MS-002','MS-003');
     update milestones set owner_person_id = (select person_id from people where full_name = '$FOCAL') where milestone_id = 'MS-004';
     update activities set owner_person_id = (select person_id from people where email = 'contributor@example.org') where deliverable_id = 'DL-RA1-001' or activity_id = 'AC-RA2-0002';"
echo "Guide database ready."
