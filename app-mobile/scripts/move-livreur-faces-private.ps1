param([switch]$Apply)
# One-off (2026-12-24): moves courier face photos that still sit in the PUBLIC
# `avatars` bucket into the PRIVATE `livreur-faces` bucket, then points
# livreur_applications.id_photo_url at the private reference and deletes the
# public copy. Needs migration 20261224_03 (the bucket) applied first.
#
# Without -Apply: read-only rehearsal (lists what would move, checks access).
# With -Apply: per photo, copy -> prove the copy is readable with the service
# key AND unreachable publicly -> update the row (guarded on the old value) ->
# delete the public copy -> prove the old public URL is dead.
#
# Credentials: the Management token comes from the user registry
# (SB_DEPLOY_TOKEN); the service key is fetched in memory and never printed.
$ErrorActionPreference = 'Stop'
$ref = 'mkaddhcjneilvwqethjo'
$base = "https://$ref.supabase.co"
$tok = [Environment]::GetEnvironmentVariable('SB_DEPLOY_TOKEN', 'User')
if (-not $tok) { throw 'SB_DEPLOY_TOKEN missing in the user registry' }
$mgmt = @{ Authorization = "Bearer $tok" }

function Invoke-Sql([string]$sql) {
  $body = [Text.Encoding]::UTF8.GetBytes((@{ query = $sql } | ConvertTo-Json))
  Invoke-RestMethod -Method Post -Uri "https://api.supabase.com/v1/projects/$ref/database/query" -Headers $mgmt -ContentType 'application/json; charset=utf-8' -Body $body
}

function Get-Status([string]$uri, [hashtable]$headers) {
  try { (Invoke-WebRequest -UseBasicParsing -Method Get -Uri $uri -Headers $headers).StatusCode }
  catch { if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { -1 } }
}

$keys = Invoke-RestMethod -Method Get -Uri "https://api.supabase.com/v1/projects/$ref/api-keys?reveal=true" -Headers $mgmt
$svc = ($keys | Where-Object { $_.name -eq 'service_role' } | Select-Object -First 1).api_key
if (-not $svc) { throw 'service_role key not returned by the Management API' }
$sh = @{ apikey = $svc; Authorization = "Bearer $svc" }

$bucket = Invoke-Sql "select id, public from storage.buckets where id = 'livreur-faces'"
if (-not $bucket -or $bucket[0].public) { throw 'bucket livreur-faces missing or public: apply migration 20261224_03 first' }

$rows = Invoke-Sql "select id, user_id, id_photo_url from public.livreur_applications where id_photo_url like '$base/storage/v1/object/public/avatars/avatars/%'"
"photos still public: $(@($rows).Count)"

foreach ($r in @($rows)) {
  $old = $r.id_photo_url
  $src = $old.Substring("$base/storage/v1/object/public/avatars/".Length)
  if ($src -notmatch "^avatars/$($r.user_id)/[A-Za-z0-9][A-Za-z0-9._-]*$") { "SKIP $($r.id): unexpected path"; continue }
  $file = $src.Split('/')[-1]
  $dest = "faces/$($r.user_id)/$file"
  $newRef = "$base/storage/v1/object/livreur-faces/$dest"
  $srcCode = Get-Status "$base/storage/v1/object/public/avatars/$src" @{}
  "app $($r.id): source public=$srcCode -> $dest"
  if (-not $Apply) { continue }

  $copy = @{ bucketId = 'avatars'; sourceKey = $src; destinationBucket = 'livreur-faces'; destinationKey = $dest } | ConvertTo-Json
  Invoke-RestMethod -Method Post -Uri "$base/storage/v1/object/copy" -Headers $sh -ContentType 'application/json' -Body $copy | Out-Null
  $authCode = Get-Status "$base/storage/v1/object/livreur-faces/$dest" $sh
  $pubCode = Get-Status "$base/storage/v1/object/public/livreur-faces/$dest" @{}
  "  copy: service read=$authCode public read=$pubCode"
  if ($authCode -ne 200 -or $pubCode -eq 200) { throw "copy check failed for $($r.id); row untouched" }

  $upd = Invoke-Sql "update public.livreur_applications set id_photo_url = '$newRef' where id = '$($r.id)' and id_photo_url = '$old' returning id"
  if (@($upd).Count -ne 1) { throw "row update did not apply for $($r.id); public copy kept" }

  $del = @{ prefixes = @($src) } | ConvertTo-Json
  Invoke-RestMethod -Method Delete -Uri "$base/storage/v1/object/avatars" -Headers $sh -ContentType 'application/json' -Body $del | Out-Null
  $goneCode = Get-Status "$base/storage/v1/object/public/avatars/$src" @{}
  "  row updated; old public URL now=$goneCode"
}
$left = Invoke-Sql "select count(*)::int n from public.livreur_applications where id_photo_url like '%/object/public/%'"
"public photo URLs left: $($left[0].n)"
