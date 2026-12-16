# OmniQR local verification gate.
#
# Mirrors .github/workflows/ci.yml step-for-step and stops at the first
# failing step with a non-zero exit code. Run from the repository root:
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify.ps1
#
# Why this exists: piping long npm output through Select-Object/Select-String
# can hide failures (PowerShell interleaves native stderr separately from
# stdout). This script never truncates the gate result — every step's real
# exit code decides pass or fail.

$steps = [System.Collections.Generic.List[object]]::new()
$steps.Add(@{ Name = 'format:check'; Command = 'npm'; Arguments = @('run', 'format:check') })
$steps.Add(@{ Name = 'lint'; Command = 'npm'; Arguments = @('run', 'lint') })
$steps.Add(@{ Name = 'typecheck'; Command = 'npm'; Arguments = @('run', 'typecheck') })
$steps.Add(@{ Name = 'test'; Command = 'npm'; Arguments = @('run', 'test') })
$steps.Add(@{ Name = 'build'; Command = 'npm'; Arguments = @('run', 'build') })
$steps.Add(@{ Name = 'audit'; Command = 'npm'; Arguments = @('audit', '--omit=dev', '--audit-level=high') })

foreach ($step in $steps) {
    Write-Host "==> $($step.Name)" -ForegroundColor Cyan
    & $step.Command @($step.Arguments)
    if ($LASTEXITCODE -ne 0) {
        Write-Host "FAILED: $($step.Name) (exit $LASTEXITCODE)" -ForegroundColor Red
        exit $LASTEXITCODE
    }
}

Write-Host 'All checks passed.' -ForegroundColor Green
exit 0