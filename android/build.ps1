#Requires -Version 7.2
param(
    [string] $Sdk = $env:ANDROID_HOME,
    [Parameter(Mandatory)][string] $KeyDir,
    [Parameter(Mandatory)][string] $OutputDir,
    [string] $WorkDir = [IO.Path]::GetTempPath(),
    [switch] $InitializeKey
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw '此构建脚本使用 Windows 当前用户的数据保护功能。' }
function Invoke-HaojianTool([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "构建工具失败 $Command" }
}
function Get-HaojianDirectory([string]$Directory) {
    return [IO.Path]::TrimEndingDirectorySeparator($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Directory))
}
function Test-HaojianNested([string]$Folder, [string]$Parent) {
    return $Folder.Equals($Parent, [StringComparison]::OrdinalIgnoreCase) -or
        $Folder.StartsWith($Parent + '\', [StringComparison]::OrdinalIgnoreCase)
}
$project = Split-Path -Parent $PSScriptRoot
$htmlPath = Join-Path $project 'index.html'
if (-not (Test-Path -LiteralPath $htmlPath -PathType Leaf)) { throw '请先在项目根目录运行 node build.mjs' }
if (-not $Sdk) { throw '请用 -Sdk 指定 Android SDK 目录。' }
$platform = Join-Path $Sdk 'platforms\android-36\android.jar'
$tools = Join-Path $Sdk 'build-tools\36.0.0'
$aapt = Join-Path $tools 'aapt2.exe'
$align = Join-Path $tools 'zipalign.exe'
$d8 = Join-Path $tools 'lib\d8.jar'
$signer = Join-Path $tools 'lib\apksigner.jar'
foreach ($f in @($platform,$aapt,$align,$d8,$signer)) {
    if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { throw "缺少构建组件 $f" }
}
foreach ($tool in @('java','javac','jar','keytool')) { [void](Get-Command $tool -CommandType Application) }
$KeyDir = Get-HaojianDirectory $KeyDir
$OutputDir = Get-HaojianDirectory $OutputDir
$WorkDir = Get-HaojianDirectory $WorkDir
foreach ($other in @($project, $OutputDir)) {
    if ((Test-HaojianNested $KeyDir $other) -or (Test-HaojianNested $other $KeyDir)) {
        throw '签名目录必须与项目和发布目录分开。'
    }
}
if ((Test-HaojianNested $WorkDir $KeyDir) -or (Test-HaojianNested $WorkDir $project)) {
    throw '请把临时目录放在项目与签名目录以外。'
}
$keyFile = Join-Path $KeyDir 'haojian-release.p12'
$protectedFile = Join-Path $KeyDir 'password.dpapi'
if ($InitializeKey) {
    if ((Test-Path -LiteralPath $keyFile) -or (Test-Path -LiteralPath $protectedFile)) {
        throw '已有签名文件，不会覆盖。再次打包请去掉 -InitializeKey。'
    }
} elseif (-not ((Test-Path -LiteralPath $keyFile) -and (Test-Path -LiteralPath $protectedFile))) {
    throw '未找到已有签名。仅在首次创建新应用签名时使用 -InitializeKey。'
}
$stage = Join-Path $WorkDir ('haojian-android-' + [guid]::NewGuid().ToString('N'))
foreach ($dir in @($OutputDir, "$stage\assets", "$stage\classes", "$stage\dex")) {
    [void][IO.Directory]::CreateDirectory($dir)
}
$destination = Join-Path $OutputDir 'HaoJian-Android.apk'
Copy-Item -LiteralPath $htmlPath -Destination "$stage\assets\index.html"
$manifest = Join-Path $PSScriptRoot 'AndroidManifest.xml'
$values = Join-Path $PSScriptRoot 'res'
$sources = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'src') -Filter '*.java' -File | Sort-Object Name | ForEach-Object FullName)
Invoke-HaojianTool $aapt @('compile','--dir',$values,'-o',"$stage\res.zip")
Invoke-HaojianTool $aapt @('link','-I',$platform,'--manifest',$manifest,'-A',"$stage\assets",'-o',"$stage\raw.apk","$stage\res.zip")
Invoke-HaojianTool javac (@('-encoding','UTF-8','-source','8','-target','8','-bootclasspath',"$platform;$tools\core-lambda-stubs.jar",
    '-g:none','-d',"$stage\classes") + $sources)
Invoke-HaojianTool jar @('cf',"$stage\app.jar",'-C',"$stage\classes",'.')
Invoke-HaojianTool java @('-cp',$d8,'com.android.tools.r8.D8','--release','--min-api','29','--lib',$platform,
    '--output',"$stage\dex","$stage\app.jar")
Invoke-HaojianTool jar @('uf',"$stage\raw.apk",'-C',"$stage\dex",'classes.dex')
Invoke-HaojianTool $align @('-f','4',"$stage\raw.apk","$stage\aligned.apk")

# Only child processes see the short-lived environment value. Neither command lines nor files contain the password.
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
try {
    if ($InitializeKey) {
        [void][IO.Directory]::CreateDirectory($KeyDir)
        $bytes = [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
        [IO.File]::WriteAllBytes($protectedFile,[Security.Cryptography.ProtectedData]::Protect($bytes,$null,$scope))
        $env:HAOJIAN_ANDROID_BUILD_PASS = [Convert]::ToBase64String($bytes)
        Invoke-HaojianTool keytool @('-genkeypair','-keystore',$keyFile,'-storetype','PKCS12',
            '-storepass:env','HAOJIAN_ANDROID_BUILD_PASS','-alias','haojian','-keyalg','RSA','-keysize','3072',
            '-sigalg','SHA256withRSA','-validity','15000','-dname','CN=Haojian','-noprompt')
    } else {
        $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($protectedFile),$null,$scope)
        $env:HAOJIAN_ANDROID_BUILD_PASS = [Convert]::ToBase64String($bytes)
    }
    Invoke-HaojianTool java @('-jar',$signer,'sign','--ks',$keyFile,'--ks-key-alias','haojian',
        '--ks-pass','env:HAOJIAN_ANDROID_BUILD_PASS','--v4-signing-enabled','false',
        '--out',"$stage\signed.apk","$stage\aligned.apk")
} finally {
    $env:HAOJIAN_ANDROID_BUILD_PASS = $null
    if ($bytes) { [Array]::Clear($bytes,0,$bytes.Length) }
}
Invoke-HaojianTool java @('-jar',$signer,'verify','--verbose',"$stage\signed.apk")
Invoke-HaojianTool $align @('-c','4',"$stage\signed.apk")
Copy-Item -LiteralPath "$stage\signed.apk" -Destination $destination -Force
Get-FileHash -Algorithm SHA256 -LiteralPath $destination | Format-List Hash,Path
