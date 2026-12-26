/** One drawing style for all icons: a 20 by 20 grid and a 1.6 line. */
const PATHS = {
  overview: 'M3 3h6v8H3zM11 3h6v5h-6zM11 10h6v7h-6zM3 13h6v4H3z',
  payments: 'M2.5 5h15v10.5h-15zM2.5 8.5h15M5.5 12.5h3',
  corrections: 'M12.5 4 16 7.5 7.5 16H4v-3.5L12.5 4ZM10.5 6l3.5 3.5',
  ledger: 'M4 3.5h12v13H4zM7.5 3.5v13M10 7.5h3.5M10 10.5h3.5',
  upload: 'M10 13V3.5M6.5 7 10 3.5 13.5 7M3.5 12.5v4h13v-4',
  search: 'M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM13 13l4 4',
  filter: 'M3 5.5h14M6 10h8M8.5 14.5h3',
  close: 'M5 5l10 10M15 5 5 15',
  minus: 'M5 10h10',
  arrow: 'M4 10h12M11 5l5 5-5 5',
  check: 'M4.5 10.5 8.5 14.5 15.5 6',
  broken: 'M2.5 10h4.5l1.5-2.5M17.5 10H13l-1.5 2.5M10 3.5v2M10 14.5v2',
  clock: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6v4.2l2.8 1.6',
  left: 'M12 5l-5 5 5 5',
  right: 'M8 5l5 5-5 5',
  up: 'M5.5 12 10 7.5l4.5 4.5',
  down: 'M5.5 8 10 12.5 14.5 8',
  signOut: 'M8 3.5H4v13h4M8.5 10H17M13.5 6.5 17 10l-3.5 3.5',
  eye: 'M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10ZM10 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z',
  sidebar: 'M3 4h14v12H3zM8 4v12',
  file: 'M5 2.5h6.5L15.5 6.5v11H5zM11.5 2.5v4h4M7.5 11h5M7.5 14h5',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
