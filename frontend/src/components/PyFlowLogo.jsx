export default function PyFlowLogo({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="8"
        fill="var(--brand)"
        fillOpacity="0.16"
        stroke="var(--brand)"
        strokeWidth="1.5"
      />
      <path
        d="M9.5 11.5L16 16M9.5 20.5L16 16M16 16H22.5"
        stroke="var(--brand)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9" cy="11" r="2.6" fill="var(--brand)" />
      <circle cx="9" cy="21" r="2.6" fill="var(--brand)" />
      <circle cx="16" cy="16" r="2.6" fill="var(--text-primary)" stroke="var(--brand)" strokeWidth="1.6" />
      <circle cx="23" cy="16" r="2.6" fill="var(--status-success)" />
    </svg>
  );
}
