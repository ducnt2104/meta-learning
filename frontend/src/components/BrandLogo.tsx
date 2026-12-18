export function BrandLogo({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" className="fill-zinc-900 dark:fill-zinc-100" />
      <path
        d="M8.5 22.5V10.2C8.5 9.65 9.15 9.35 9.55 9.72L16 15.8L22.45 9.72C22.85 9.35 23.5 9.65 23.5 10.2V22.5"
        className="stroke-white dark:stroke-zinc-900"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="21.5" r="2.2" className="fill-accent-400 dark:fill-accent-600" />
    </svg>
  );
}
