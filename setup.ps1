# TaskTracker Setup Script
# Run this after cloning the repository

Write-Host "🚀 TaskTracker Setup" -ForegroundColor Cyan
Write-Host "===================" -ForegroundColor Cyan
Write-Host ""

# Backend Setup
Write-Host "📦 Setting up Backend..." -ForegroundColor Yellow
cd TaskTracker.API

if (!(Test-Path "appsettings.Development.json")) {
    Write-Host "Creating appsettings.Development.json..." -ForegroundColor Green
    Copy-Item "appsettings.example.json" "appsettings.Development.json"
    Write-Host "✅ Created! Please edit appsettings.Development.json with your settings" -ForegroundColor Green
} else {
    Write-Host "✅ appsettings.Development.json already exists" -ForegroundColor Green
}

Write-Host ""
Write-Host "📦 Restoring .NET packages..." -ForegroundColor Yellow
dotnet restore

cd ..

# Frontend Setup
Write-Host ""
Write-Host "📦 Setting up Frontend..." -ForegroundColor Yellow
cd tasktracker-ui

if (!(Test-Path ".env.development")) {
    Write-Host "Creating .env.development..." -ForegroundColor Green
    Copy-Item ".env.example" ".env.development"
    Write-Host "✅ Created!" -ForegroundColor Green
} else {
    Write-Host "✅ .env.development already exists" -ForegroundColor Green
}

Write-Host ""
Write-Host "📦 Installing npm packages..." -ForegroundColor Yellow
npm install

cd ..

# Summary
Write-Host ""
Write-Host "✅ Setup Complete!" -ForegroundColor Green
Write-Host ""
Write-Host "📝 Next Steps:" -ForegroundColor Cyan
Write-Host "1. Edit TaskTracker.API\appsettings.Development.json with your SQL Server connection" -ForegroundColor White
Write-Host "2. Run database_migration_recurring.sql in your SQL Server" -ForegroundColor White
Write-Host "3. Start the backend: cd TaskTracker.API && dotnet run" -ForegroundColor White
Write-Host "4. Start the frontend: cd tasktracker-ui && npm start" -ForegroundColor White
Write-Host ""
Write-Host "Happy coding! 🎉" -ForegroundColor Cyan
