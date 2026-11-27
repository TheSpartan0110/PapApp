param(
    [Parameter(Mandatory = $true, HelpMessage = "Ruta al archivo de respaldo (.sql.gz o .sql)")]
    [string]$BackupFile,

    [string]$ContainerName = "papapp_db",
    [string]$DbUser = "papapp",
    [string]$DbName = "papapp_db"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -Path $BackupFile)) {
    Write-Error "No se encontro el archivo de respaldo: $BackupFile"
    exit 1
}

$ResolvedPath = (Resolve-Path $BackupFile).Path
Write-Host "==========================================================" -ForegroundColor Yellow
Write-Host " ADVERTENCIA: Se restaurara la base de datos '$DbName'" -ForegroundColor Yellow
Write-Host " Archivo origen : $ResolvedPath" -ForegroundColor Yellow
Write-Host " Contenedor DB  : $ContainerName" -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Yellow

$Confirmacion = Read-Host "Escriba RESTAURAR para continuar"
if ($Confirmacion -cne "RESTAURAR") {
    Write-Host "Operacion cancelada por el usuario." -ForegroundColor Cyan
    exit 0
}

Write-Host "Copiando respaldo al contenedor..." -ForegroundColor Cyan
$TempTarget = "/tmp/restore_backup" + [System.IO.Path]::GetExtension($ResolvedPath)
if ($ResolvedPath.EndsWith(".sql.gz")) {
    $TempTarget = "/tmp/restore_backup.sql.gz"
}

docker cp $ResolvedPath "${ContainerName}:${TempTarget}"

Write-Host "Reiniciando esquema publico y aplicando respaldo..." -ForegroundColor Cyan
docker exec $ContainerName psql -U $DbUser -d $DbName -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

if ($TempTarget.EndsWith(".gz")) {
    docker exec $ContainerName sh -c "gunzip -c $TempTarget | psql -v ON_ERROR_STOP=1 -U $DbUser -d $DbName"
} else {
    docker exec $ContainerName psql -v ON_ERROR_STOP=1 -U $DbUser -d $DbName -f $TempTarget
}

docker exec $ContainerName rm -f $TempTarget
Write-Host "Restauracion completada exitosamente." -ForegroundColor Green
