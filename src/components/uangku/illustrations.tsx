/** Gambar UangKU. Tanpa "use client" supaya halaman depan tidak ikut memuat JavaScript-nya. */

export function UangkuMascotSticker({
  className = "h-9 w-9",
}: {
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 64 64"
    >
      {/* Outer white die-cut ring */}
      <circle cx="32" cy="32" fill="#FFFFFF" r="30" />
      {/* Thick black ink ring */}
      <circle
        cx="32"
        cy="32"
        fill="#FFD54F"
        r="26"
        stroke="#111111"
        strokeWidth="3.5"
      />
      {/* Inner batik coin shine */}
      <circle
        cx="32"
        cy="32"
        fill="none"
        r="20"
        stroke="#111111"
        strokeDasharray="4 4"
        strokeOpacity="0.25"
        strokeWidth="2"
      />
      {/* Cute cheek blushes */}
      <circle cx="19" cy="35" fill="#E85D26" fillOpacity="0.55" r="3.5" />
      <circle cx="45" cy="35" fill="#E85D26" fillOpacity="0.55" r="3.5" />
      {/* Happy eyes */}
      <circle cx="24" cy="27" fill="#111111" r="3.2" />
      <circle cx="40" cy="27" fill="#111111" r="3.2" />
      <circle cx="25" cy="25.8" fill="#FFFFFF" r="1.1" />
      <circle cx="41" cy="25.8" fill="#FFFFFF" r="1.1" />
      {/* Grinning mouth */}
      <path
        d="M24 36.5C26.5 41 37.5 41 40 36.5"
        stroke="#111111"
        strokeLinecap="round"
        strokeWidth="3.2"
      />
      {/* Tiny mint sparkle crown */}
      <path
        d="M32 6L34.5 11.5L40 14L34.5 16.5L32 22L29.5 16.5L24 14L29.5 11.5L32 6Z"
        fill="#8AE8A8"
        stroke="#111111"
        strokeLinejoin="round"
        strokeWidth="2"
        transform="translate(15 -4) scale(0.55)"
      />
    </svg>
  );
}

export function CoupleHeartsSticker({
  className = "h-24 w-28",
}: {
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 140 110"
    >
      {/* Left buddy */}
      <circle
        cx="46"
        cy="58"
        fill="#FFFFFF"
        r="30"
        stroke="#FFFFFF"
        strokeWidth="8"
      />
      <circle
        cx="46"
        cy="58"
        fill="#FFD54F"
        r="28"
        stroke="#111111"
        strokeWidth="3.5"
      />
      <circle cx="38" cy="54" fill="#111111" r="3" />
      <circle cx="54" cy="54" fill="#111111" r="3" />
      <path
        d="M39 63C42 67 50 67 53 63"
        stroke="#111111"
        strokeLinecap="round"
        strokeWidth="3"
      />
      {/* Right buddy */}
      <circle
        cx="94"
        cy="58"
        fill="#FFFFFF"
        r="30"
        stroke="#FFFFFF"
        strokeWidth="8"
      />
      <circle
        cx="94"
        cy="58"
        fill="#8AE8A8"
        r="28"
        stroke="#111111"
        strokeWidth="3.5"
      />
      <circle cx="86" cy="54" fill="#111111" r="3" />
      <circle cx="102" cy="54" fill="#111111" r="3" />
      <path
        d="M87 63C90 67 98 67 101 63"
        stroke="#111111"
        strokeLinecap="round"
        strokeWidth="3"
      />
      {/* Center heart sticker */}
      <path
        d="M70 42C70 42 56 32 56 22C56 16.5 60.5 13 65 13C67.8 13 69.2 14.5 70 16.5C70.8 14.5 72.2 13 75 13C79.5 13 84 16.5 84 22C84 32 70 42 70 42Z"
        fill="#E85D26"
        stroke="#111111"
        strokeLinejoin="round"
        strokeWidth="3"
      />
    </svg>
  );
}
