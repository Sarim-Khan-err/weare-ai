# Send the backend live: apply new database migrations, then deploy every Edge Function.
# Run from anywhere:   powershell -File "D:\Weare Ai\backend\deploy.ps1"
# Safe to re-run: migrations use "create or replace" / "if not exists".

$ErrorActionPreference = 'Stop'
$ref = 'shplbytbkrfrxamzydqa'
Set-Location $PSScriptRoot

# Migrations not yet applied by hand. Add new ones here.
$migrations = @('supabase/migrations/0006_search_by_time_and_words.sql', 'supabase/migrations/0007_loose_ends.sql', 'supabase/migrations/0008_actions.sql', 'supabase/migrations/0009_owed_unknown.sql', 'supabase/migrations/0010_gmail_send.sql', 'supabase/migrations/0011_save_google_token.sql', 'supabase/migrations/0012_action_seen.sql', 'supabase/migrations/0013_google_status.sql', 'supabase/migrations/0014_facts.sql')
foreach ($m in $migrations) {
  Write-Host "Applying $m"
  npx supabase db query --remote=$ref -f $m --yes
  if ($LASTEXITCODE -ne 0) { throw "Migration failed: $m" }
}

$functions = @('process-segment', 'ask', 'digest', 'transcribe', 'backfill-embeddings', 'delete-account', 'send-email', 'add-event', 'google-status', 'briefs')
Write-Host "Deploying: $($functions -join ', ')"
npx supabase functions deploy @functions --remote=$ref --use-api --yes
# The eval harness checks its own private token (x-eval-token), not a user login.
npx supabase functions deploy eval --remote=$ref --use-api --yes --no-verify-jwt
if ($LASTEXITCODE -ne 0) { throw 'Function deploy failed' }
Write-Host 'Backend is live.'
