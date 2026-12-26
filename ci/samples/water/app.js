const n = document.getElementById("n");
let count = Number(localStorage.getItem("count") || 0);
const draw = () => { n.textContent = count; };
document.getElementById("add").onclick = () => { count++; localStorage.setItem("count", count); draw(); console.log("잔 추가", { count }); };
document.getElementById("env").textContent = isSecureContext ? "보안 연결로 열림" : "일반 연결로 열림";
draw();
console.log("앱 시작", location.origin);
setTimeout(() => { null.boom; }, 50);
