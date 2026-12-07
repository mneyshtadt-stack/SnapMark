// The SnapMark logo (same drawing as build/icon.ico, from scripts/make-icon.py): one pen line drawing an S
// between two drag handles. `circle` adds the dark disc; without it the S sits on whatever is behind it.
export default function Logo({ className, circle = true }: { className?: string; circle?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 140 140" className={className}>
      {circle && <circle cx="70" cy="70" r="70" fill="#141a22" />}
      <path d="M96 40H58a14 14 0 0 0 0 28h24a14 14 0 0 1 0 28H44" stroke="#fff" strokeWidth="13" fill="none" strokeLinecap="round" />
      <circle cx="96" cy="40" r="10" fill="#f08c00" />
      <circle cx="44" cy="96" r="10" fill="#5b9bff" />
    </svg>
  )
}
