# Публикация «СВЕТОЧ» в Steam (Windows `.exe`)

Здесь уже настроено всё, чтобы получить настоящий Windows-файл **`SVETOCH.exe`** и загрузить его в Steamworks — **без ошибок с иконками, путями или кириллицей**.

## Вариант А. Автоматическая сборка `.exe` в облаке (рекомендуется, без установки программ)
1. Экспортируйте/синхронизируйте этот проект в репозиторий **GitHub**.
2. Откройте вкладку **Actions** → workflow **«Build Steam Windows EXE»** (запустится сам при пуше в `main` или вручную через **Run workflow**).
3. Через 2–4 минуты скачайте два готовых архива в разделе **Artifacts**:
   - **`SVETOCH-Steam-Win64`** — распакованная папка с `SVETOCH.exe` специально для загрузки в SteamPipe.
   - **`SVETOCH-Portable-x64`** — один файл `SVETOCH-Portable-x64.exe` для быстрого запуска и проверки на Windows.

## Вариант Б. Локальная сборка на вашем Windows-ПК
В корне проекта выполните:
```bash
npm install --legacy-peer-deps
npx vite build --base=./
npm install --legacy-peer-deps --no-save electron electron-builder
npx electron-builder --config electron/builder.config.json --win --x64 --publish never
```
Готовые файлы появятся в:
- `release/win-unpacked/SVETOCH.exe` (для Steam)
- `release/SVETOCH-Portable-x64.exe` (один файл для теста)

## Загрузка в Steamworks (SteamPipe)
1. Зарегистрируйте игру в партнёрском портале Steamworks и получите **`AppID`** и **`Windows DepotID`**.
2. В файлах `steam/app_build.vdf` и `steam/depot_build_win.vdf` замените `YOUR_STEAM_APP_ID` и `YOUR_WINDOWS_DEPOT_ID`.
3. В настройках запуска Steamworks укажите исполняемый файл: **`SVETOCH.exe`**.
4. Загрузите сборку через `steamcmd`:
   ```bash
   steamcmd +login ВАШ_ЛОГИН +run_app_build steam/app_build.vdf +quit
   ```
5. В Steamworks перейдите в **Builds**, выберите свежую сборку и назначьте её на ветку `default`.

## Что уже учтено под Steam
- Иконка `electron/icon.ico` содержит все размеры Windows включая **256×256 PNG** (требование `electron-builder`).
- Имя файла `SVETOCH.exe` в ASCII (без проблем с кодировкой на любой локали Windows).
- Запрет запуска второй копии окна (`requestSingleInstanceLock`), полноэкранный режим по **F11** / **Alt+Enter**, отключённый троттлинг кадров.
- Регистрация PWA Service Worker автоматически пропускается внутри Electron (`file://`).
