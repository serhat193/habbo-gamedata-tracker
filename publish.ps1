$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$repo = 'serhat193/habbo-gamedata-tracker'
$env:Path += ";$env:ProgramFiles\Git\cmd;$env:ProgramFiles\GitHub CLI;$env:LOCALAPPDATA\Programs\Git\cmd"
if (!(Get-Command git.exe -ErrorAction SilentlyContinue)) {
    winget install --id Git.Git --exact --source winget
    if (!(Get-Command git.exe -ErrorAction SilentlyContinue)) { throw "Git for Windows bulunamadi." }
}
if (!(Get-Command gh -ErrorAction SilentlyContinue)) {
    winget install --id GitHub.cli --exact --source winget
    $env:Path += ";$env:ProgramFiles\GitHub CLI"
}
function Invoke-GithubCli {
    & gh @args
    if ($LASTEXITCODE) { throw "GitHub islemi basarisiz." }
}
$ErrorActionPreference = 'Continue'
$login = gh api user --jq .login 2>$null
$ErrorActionPreference = 'Stop'
if ($login -ne 'serhat193') {
    Invoke-GithubCli auth login --hostname github.com --web --git-protocol https --scopes workflow
}
if ((Invoke-GithubCli api user --jq .login) -ne 'serhat193') { throw "serhat193 hesabi gerekli." }
$origin = git remote
if ($origin -notcontains 'origin') {
    Invoke-GithubCli repo create $repo --public --source . --remote origin
}
if ((git remote get-url origin) -notin @("https://github.com/$repo.git","https://github.com/$repo")) { throw 'Beklenmeyen origin' }
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push -u origin main
if ($LASTEXITCODE) { throw 'Git push basarisiz.' }
$ErrorActionPreference = 'Continue'
$mode = gh api "repos/$repo/pages" --jq .build_type 2>$null
if ($LASTEXITCODE -ne 0) { $mode = $null }
$ErrorActionPreference = 'Stop'
if (!$mode) {
    Invoke-GithubCli api --method POST "repos/$repo/pages" -f build_type=workflow --silent
} elseif ($mode -ne 'workflow') {
    Invoke-GithubCli api --method PUT "repos/$repo/pages" -f build_type=workflow --silent
}
$start = [DateTime]::UtcNow.AddSeconds(-5).ToString("yyyy-MM-ddTHH:mm:ssZ")
Invoke-GithubCli workflow run track.yml -R $repo --ref main
for ($i=0; $i -lt 24; $i++) {
    Start-Sleep 5
    $run = Invoke-GithubCli run list -R $repo --workflow track.yml --event workflow_dispatch --created ">=$start" --limit 1 --json databaseId --jq '.[0].databaseId'
    if ($run -match '^\d+$') {
        Invoke-GithubCli run watch $run -R $repo --exit-status --interval 10
        Write-Host "Yayin dogrulandi https://serhat193.github.io/habbo-gamedata-tracker/"
        exit 0
    }
}
throw "Actions sayfasini kontrol edin."

