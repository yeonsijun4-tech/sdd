/* Grid Scan — LIVE. Motion · MIT License · © 2026 CSRIFT
 * 사용: <GridScan /> 를 화면 맨 뒤에 깔아 주세요.
 */
const CSS = `
.live-grid-scan{position:absolute;inset:0;overflow:hidden;background-color:#050706;
background-image:linear-gradient(rgba(var(--c),.05) 1px,transparent 1px),linear-gradient(90deg,rgba(var(--c),.05) 1px,transparent 1px);
background-size:var(--step) var(--step)}
.live-grid-scan::after{content:"";position:absolute;left:0;right:0;height:120px;top:-120px;
background:linear-gradient(transparent,rgba(var(--c),.08) 85%,rgba(var(--c),.35) 100%);
animation:live-grid-scan var(--dur) linear infinite}
@keyframes live-grid-scan{to{transform:translateY(calc(100vh + 120px))}}
@media (prefers-reduced-motion: reduce){.live-grid-scan::after{display:none}}`;

export default function GridScan({ color = "60, 240, 138", step = 32, duration = 5, style }) {
  return (
    <>
      <style>{CSS}</style>
      <div
        className="live-grid-scan"
        aria-hidden="true"
        style={{ "--c": color, "--step": `${step}px`, "--dur": `${duration}s`, ...style }}
      />
    </>
  );
}
