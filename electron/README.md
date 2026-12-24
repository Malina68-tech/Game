# Сборка «СВЕТОЧ» как нативного приложения для ПК и Steam

## Способ 1. Установка из браузера (PWA)
Откройте опубликованную ссылку игры в Chrome, Edge или Brave и нажмите **«Установить на ПК»** на титульном экране — игра откроется в отдельном окне без рамок браузера и будет работать офлайн.

## Способ 2. Автоматическая сборка `SVETOCH.exe` в GitHub Actions
В репозитории настроен готовый workflow `.github/workflows/build-steam-windows.yml`. После синхронизации с GitHub вкладка **Actions** сама соберёт Windows-архивы:
- `SVETOCH-Steam-Win64` (`win-unpacked/SVETOCH.exe` для SteamPipe)
- `SVETOCH-Portable-x64` (`SVETOCH-Portable-x64.exe` для теста)

## Способ 3. Локальная сборка на вашем ПК
```bash
npm install --legacy-peer-deps
npx vite build --base=./
npm install --legacy-peer-deps --no-save electron electron-builder
npx electron-builder --config electron/builder.config.json --win --x64 --publish never
```

Подробная инструкция по загрузке в Steamworks (`.vdf`-скрипты и `steamcmd`) лежит в папке **`steam/README.md`**.
