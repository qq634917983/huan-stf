#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'
$ruleName = 'huan-stf LAN'
$ports = @('7100', '7110', '7400-7700')
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
    $existing | Set-NetFirewallRule -Enabled True -Direction Inbound -Action Allow -Profile Any
    $existing | Get-NetFirewallPortFilter | Set-NetFirewallPortFilter -Protocol TCP -LocalPort $ports
    $existing | Get-NetFirewallAddressFilter | Set-NetFirewallAddressFilter -RemoteAddress LocalSubnet
} else {
    New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow `
        -Protocol TCP -LocalPort $ports -RemoteAddress LocalSubnet -Profile Any | Out-Null
}
Write-Output 'huan-stf: LAN access enabled for TCP 7100, 7110, 7400-7700.'
