Param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^https://github\.com/[A-Za-z0-9-]+/[A-Za-z0-9_.-]+\.git$')]
    [string]$RemoteUrl
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
if (-not (Test-Path -LiteralPath (Join-Path $root 'vercel.json')) -or
    -not (Test-Path -LiteralPath (Join-Path $root 'src/App.tsx'))) {
    throw 'Run this from the Little Care project.'
}

function Invoke-RepoGit {
    & git -C $root @args
    if ($LASTEXITCODE -ne 0) { throw 'Git command failed. No force push or automatic history rewrite was attempted.' }
}

# Never add files to the surrounding D:\Web development repository.
if (-not (Test-Path -LiteralPath (Join-Path $root '.git'))) {
    Invoke-RepoGit init -b main
}
$repoRoot = Invoke-RepoGit rev-parse --show-toplevel
if ((Resolve-Path -LiteralPath $repoRoot).Path -ne $root) {
    throw 'The resolved Git root is not Little Care. Stopping to protect the parent repository.'
}
$branch = Invoke-RepoGit branch --show-current
if ($branch -ne 'main') { throw "Current branch is '$branch', not main. Resolve this manually before pushing." }

$remotes = @(Invoke-RepoGit remote)
if ($remotes -contains 'origin') {
    $current = Invoke-RepoGit remote get-url origin
    if ($current -ne $RemoteUrl) { throw "The existing origin differs from the requested repository." }
} else {
    Invoke-RepoGit remote add origin $RemoteUrl
}

# Explicit source allowlist. Git's ignore rules additionally exclude any
# provider-generated credentials or linkage artifacts inside these folders.
Invoke-RepoGit add -- .env.example .gitignore .vercelignore README.md package.json package-lock.json index.html eslint.config.js tsconfig.json vite.config.ts vercel.json src public scripts supabase docs tests

$tracked = @(Invoke-RepoGit ls-files)
$unexpected = @($tracked | Where-Object {
    ($_ -match '(^|/)(node_modules|dist|coverage|\.visual-checks|\.vercel|\.temp|\.branches)(/|$)') -or
    ($_ -match '(^|/)\.env(?:\.|$)' -and $_ -ne '.env.example') -or
    ($_ -match '(?i)(firebase-adminsdk|service-account|service_account|credentials).*\.json$|\.(pem|key|p12|pfx)$')
})
if ($unexpected.Count) {
    Write-Host 'Blocked potentially sensitive/generated files:'
    $unexpected | ForEach-Object { Write-Host $_ }
    throw 'Remove these from the index and review before pushing.'
}

# Scan the actual staged Git content, not the ignored local environment.
# Only matching file paths are printed, never credential values.
$matches = @(& git -C $root grep --cached -I -l -E -e '"private_key"[[:space:]]*:[[:space:]]*"-----BEGIN' -e 'sb_secret_[A-Za-z0-9_-]{20,}' -e 'gh[pousr]_[A-Za-z0-9]{20,}' -e 'github_pat_[A-Za-z0-9_]{25,}')
$scanExit = $LASTEXITCODE
if ($scanExit -eq 0) { $matches | ForEach-Object { Write-Host $_ }; throw 'Possible credential in staged content. Review these files.' }
if ($scanExit -ne 1) { throw 'Staged credential scan failed.' }

Invoke-RepoGit status --short
Invoke-RepoGit diff --cached --stat
$approval = Read-Host "Review the staged source files. Type PUSH to commit and push to $RemoteUrl"
if ($approval -cne 'PUSH') { Write-Host 'Stopped without committing or pushing.'; exit 0 }

& git -C $root diff --cached --quiet
$diffExit = $LASTEXITCODE
if ($diffExit -eq 1) { Invoke-RepoGit commit -m 'Build Little Care medicine reminder PWA' }
elseif ($diffExit -ne 0) { throw 'Unable to check staged changes.' }

# A non-fast-forward remote rejects this operation safely. Never use --force.
Invoke-RepoGit push -u origin main
Write-Host 'Little Care source pushed to main.'
