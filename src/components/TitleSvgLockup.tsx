export function TitleSvgLockup() {
  return (
    <div className="flex flex-col items-start select-none" aria-label="СВЕТОЧ">
      <svg
        width="380"
        height="136"
        viewBox="0 0 380 136"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-[300px] sm:w-[360px] lg:w-[410px] h-auto"
        role="img"
        aria-label="Эмблема и название игры СВЕТОЧ"
      >
        <defs>
          <linearGradient id="svetochGold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff1c7" />
            <stop offset="48%" stopColor="#efc068" />
            <stop offset="100%" stopColor="#c98732" />
          </linearGradient>
          <linearGradient id="lanternGlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff6d6" />
            <stop offset="100%" stopColor="#e88f32" />
          </linearGradient>
          <radialGradient id="haloGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f5b84b" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f5b84b" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Мягкий ореол за лампадой */}
        <circle cx="38" cy="56" r="38" fill="url(#haloGrad)" />

        {/* Стилизованная бронзовая лампада */}
        <g transform="translate(14, 14)">
          {/* Дужка */}
          <path
            d="M14 18C14 8 34 8 34 18"
            stroke="#d49e4b"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Крышка */}
          <path
            d="M10 22L24 14L38 22H10Z"
            fill="#8c6430"
            stroke="#f0c778"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Стеклянный корпус */}
          <path
            d="M13 24H35L32 58H16L13 24Z"
            fill="#19282b"
            stroke="#e0aa53"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Ребра лампады */}
          <path d="M24 24V58" stroke="#c89140" strokeWidth="1.3" opacity="0.8" />
          {/* Живое пламя */}
          <path
            d="M24 30C29 37 31 44 24 52C17 44 19 37 24 30Z"
            fill="url(#lanternGlow)"
          />
          <path
            d="M24 36C26.5 40 27.5 44 24 49C20.5 44 21.5 40 24 36Z"
            fill="#fff9e3"
          />
          {/* Основание */}
          <path
            d="M12 58H36L39 64H9L12 58Z"
            fill="#8c6430"
            stroke="#f0c778"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M18 68H30" stroke="#c89140" strokeWidth="2" strokeLinecap="round" />
        </g>

        {/* Резной заголовок */}
        <text
          x="76"
          y="78"
          fontFamily="'Cormorant Garamond', Georgia, serif"
          fontWeight="700"
          fontSize="66"
          letterSpacing="5"
          fill="url(#svetochGold)"
        >
          СВЕТОЧ
        </text>

        {/* Тонкий бронзовый орнамент-линия */}
        <line x1="78" y1="96" x2="346" y2="96" stroke="#c89140" strokeWidth="1.2" opacity="0.55" />
        <polygon points="354,96 360,92 366,96 360,100" fill="#e6b15a" />

        {/* Подпись под орнаментом */}
        <text
          x="78"
          y="118"
          fontFamily="'Manrope', system-ui, sans-serif"
          fontWeight="600"
          fontSize="12.5"
          letterSpacing="3.2"
          fill="#cbb999"
        >
          ЗАТОНУВШАЯ ОРАНЖЕРЕЯ
        </text>
      </svg>
    </div>
  );
}
