# Signs in as asha, uploads the four sample files and shows the matching result.
# Start the application first. Running this twice is safe: no file is saved twice.
param([string]$Url = 'http://localhost:8080')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http

$settings = Join-Path $PSScriptRoot 'backend\application-local.properties'
$line = Get-Content $settings | Where-Object { $_ -like 'tallybridge.demo-passwords.asha=*' } | Select-Object -First 1
if (-not $line) { throw "There is no password for asha in $settings" }
$password = $line.Substring($line.IndexOf('=') + 1).Trim()

$handler = New-Object System.Net.Http.HttpClientHandler
$client = New-Object System.Net.Http.HttpClient($handler)

function Send-Request($method, $path, $content) {
    $request = New-Object System.Net.Http.HttpRequestMessage($method, "$Url$path")
    $token = $handler.CookieContainer.GetCookies($Url)['XSRF-TOKEN']
    if ($token) { $request.Headers.Add('X-XSRF-TOKEN', $token.Value) }
    $request.Content = $content
    $client.SendAsync($request).GetAwaiter().GetResult()
}

function Read-Json($response) {
    $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
}

Send-Request 'GET' '/api/me' | Out-Null
$form = New-Object 'System.Collections.Generic.Dictionary[string,string]'
$form['username'] = 'asha'
$form['password'] = $password
$login = Send-Request 'POST' '/api/login' (New-Object System.Net.Http.FormUrlEncodedContent($form))
if (-not $login.IsSuccessStatusCode) { throw "Could not sign in as asha: $([int]$login.StatusCode)" }
"Signed in as $((Read-Json (Send-Request 'GET' '/api/me')).username)"

$files = [ordered]@{
    'Demo Shop' = 'orders.csv'
    'DemoPay'   = 'demopay-report.csv'
    'QuickPay'  = 'quickpay-report.csv'
    'Demo Bank' = 'bank-statement.csv'
}
foreach ($source in $files.Keys) {
    $name = $files[$source]
    $bytes = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot "sample-data\$name"))
    $upload = New-Object System.Net.Http.MultipartFormDataContent
    $upload.Add((New-Object System.Net.Http.StringContent($source)), 'source')
    $upload.Add((New-Object System.Net.Http.ByteArrayContent(, $bytes)), 'file', $name)
    $response = Send-Request 'POST' '/api/imports' $upload
    $result = Read-Json $response
    if (-not $response.IsSuccessStatusCode) { throw "$name was refused ($([int]$response.StatusCode)): $($result.detail)" }
    "$name : $($result.totalRows) rows, already imported: $($result.alreadyImported)"
}

(Read-Json (Send-Request 'GET' '/api/matching')).summary | Format-List
Send-Request 'POST' '/api/logout' | Out-Null
$client.Dispose()
