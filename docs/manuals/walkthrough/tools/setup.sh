#!/bin/sh
# Rebuilds the private guide database and adds the example accounts the screenshots use.
# Run from the repository root, with DATABASE_URL in .env pointing at a database of its own
# on this machine (never the shared one): npm run db:reset deletes everything in it.
set -e
case "$(grep '^DATABASE_URL=' .env)" in
  *ggp_guide_shots*) ;;
  *) echo "DATABASE_URL in .env must point at the ggp_guide_shots database." >&2; exit 1 ;;
esac
DB="docker exec supabase_db_ggp-pillar1-dashboard psql -q -U postgres -d ggp_guide_shots -c"
npm run -s db:reset > /dev/null
add() { npm run -s users:add -- "$@" > /dev/null; }
add --email admin@example.org --name "Demo Administrator" --role programme_admin
add --email secretariat@example.org --name "Demo Secretariat" --role programme_admin
add --email lead@example.org --name "Demo Reform Lead" --role reform_lead --scope RA1:approve
add --email contributor@example.org --name "Demo Contributor" --role contributor --scope RA1
add --email merl@example.org --name "Demo MERL Officer" --role merl_officer
add --email viewer@example.org --name "Demo Viewer" --role viewer_internal
add --email counterpart@example.org --name "Demo Counterpart" --role viewer_counterpart --scope RA1
npm run -s people:add -- --name "Demo Focal Point" --institution BCC > /dev/null
$DB "update app_users set auth_user_id = gen_random_uuid(), last_sign_in_at = now() - interval '1 day', invite_expires_at = null;
     update people set institution_id = (select institution_id from institutions where name = 'BCC') where email = 'counterpart@example.org';
     update milestones set owner_person_id = (select person_id from people where email = 'contributor@example.org') where milestone_id in ('MS-002','MS-003');
     update milestones set owner_person_id = (select person_id from people where full_name = 'Demo Focal Point') where milestone_id = 'MS-004';
     update activities set owner_person_id = (select person_id from people where email = 'contributor@example.org') where deliverable_id = 'DL-RA1-001';"
echo "Guide database ready."
