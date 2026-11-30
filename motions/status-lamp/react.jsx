const COLORS = { ok: "#3CF08A", sync: "#3CF08A", warn: "#F2A541", error: "#FF5A4E" };
const LABELS = { ok: "Online", sync: "Syncing", warn: "Partial", error: "No signal" };
const CSS = `@keyframes live-lamp-blink{from{opacity:1}to{opacity:.2}}
@media (prefers-reduced-motion: reduce){.live-lamp-sync{animation:none!important;opacity:.6}}`;

export default function StatusLamp({ status = "ok", size = 10 }) {
  return (
    <>
      <style>{CSS}</style>
      <span
        role="img"
        aria-label={LABELS[status]}
        className={status === "sync" ? "live-lamp-sync" : undefined}
        style={{
          display: "inline-block", width: size, height: size, borderRadius: "50%",
          background: COLORS[status],
          animation: status === "sync" ? "live-lamp-blink .9s linear infinite alternate" : undefined,
        }}
      />
    </>
  );
}
