import { useState } from 'react';
import { Download, Monitor, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function DesktopInstallControl() {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Если игра уже запущена как установленное приложение на ПК — кнопку скрываем
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 text-sm text-[#e0c48a] hover:text-[#fff1c7] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
      >
        <Download className="w-4 h-4" />
        <span>Установить на ПК</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1214]/82 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="desktop-install-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="modal-settle w-full max-w-lg rounded-md bg-[#152427] border border-[#3a4b4c] p-6 sm:p-7 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <Monitor className="w-5 h-5 text-[#e8a841] shrink-0" />
                <h2
                  id="desktop-install-title"
                  className="font-display text-2xl sm:text-3xl font-bold text-[#fff0ca]"
                >
                  Установка на ПК
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Закрыть"
                className="p-1.5 rounded-md text-[#a69a83] hover:text-[#fff0ca] hover:bg-[#1e3236] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <p className="mt-4 text-sm leading-relaxed text-[#d4c8b0]">
                В Safari нажмите кнопку <strong>«Поделиться»</strong>, затем выберите{' '}
                <strong>«На экран „Домой“»</strong> — игра появится как отдельное приложение и
                сможет запускаться без интернета.
              </p>
            ) : (
              <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#d4c8b0]">
                <div>
                  <h3 className="font-semibold text-[#ffe3a3]">
                    1. Быстрая установка (Chrome / Edge / Brave)
                  </h3>
                  <p className="mt-1">
                    {isInIframe
                      ? 'Откройте игру в отдельной вкладке браузера (по прямой ссылке приложения), затем нажмите значок установки в адресной строке справа — игра установится как отдельное окно с ярлыком на рабочем столе и офлайн-режимом.'
                      : 'Нажмите значок установки в адресной строке браузера справа или выберите в меню «Установить приложение СВЕТОЧ». Игра запустится в отдельном окне без рамок браузера и будет работать офлайн.'}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#293a3d]">
                  <h3 className="font-semibold text-[#ffe3a3]">
                    2. Сборка отдельного .exe / .dmg / .AppImage
                  </h3>
                  <p className="mt-1">
                    В проекте уже подготовлена папка <code className="font-mono text-xs text-[#ffd37a]">electron/</code> с
                    готовым окном Electron и инструкцией для сборки установщика на Windows, macOS или Linux
                    после экспорта кода.
                  </p>
                </div>
              </div>
            )}

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-5 py-2.5 rounded-md bg-[#e8a841] text-[#141a18] text-sm font-semibold hover:bg-[#f5be5d] transition-colors cursor-pointer"
              >
                Понятно
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineNotice() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-40 flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#223438] border border-[#e8a841]/50 text-xs text-[#ffe3a3]">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Офлайн-режим</span>
    </div>
  );
}
