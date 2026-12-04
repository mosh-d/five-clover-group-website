// The PMS's one progress bar (owner, 2026-12-04: "These bars should show the
// unfilled parts. So we can see the container it's filling"): a rounded
// track in a quiet tint, the filled part in front of it. Every bar uses this
// one, so a change here shows on every page.
//
// `fraction` 0..1 of the track filled. `tone`: "brand" (the brand's colour,
// the default) or "level" - green, orange, red as it fills (occupancy).
// `className` sizes the track (w-40...); `thin` for one under a figure.
const LEVEL = (fraction) => (fraction >= 0.9 ? "bg-red-500" : fraction >= 0.6 ? "bg-orange-400" : "bg-green-500");

export default function Meter({ fraction = 0, tone = "brand", thin = false, className = "w-full" }) {
  const f = Math.max(0, Math.min(1, Number(fraction) || 0));
  return (
    <span aria-hidden="true" className={`block ${thin ? "h-1.5" : "h-3"} overflow-hidden rounded-full bg-(--text-color)/12 ${className}`}>
      <span className={`block h-full rounded-full ${tone === "level" ? LEVEL(f) : "bg-(--emphasis)"}`} style={{ width: `${Math.round(f * 10000) / 100}%` }} />
    </span>
  );
}
