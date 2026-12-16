const title = document.querySelector("#title"),
  note = document.querySelector("#note"),
  actions = document.querySelector("#actions"),
  retry = document.querySelector("#retry");
function show({ view, version }) {
  document.querySelector("#badge").textContent = "Secure desktop · v" + version;
  const offline = view !== "connecting";
  title.textContent = offline
    ? view === "stopped"
      ? "The exam page stopped"
      : "Can’t reach Skilltimate"
    : "Opening your exam room…";
  note.textContent = offline
    ? "Check your internet connection, then try again and sign in. Saved answers are kept and an exam timer keeps running."
    : "Connecting to Skilltimate Learn.";
  actions.hidden = !offline;
  retry.disabled = false;
  if (offline) retry.focus();
}
retry.onclick = () => {
  retry.disabled = true;
  window.shell.retry();
};
document.querySelector("#exit").onclick = () => window.shell.exit();
window.shell.onView(show);
window.shell.view().then(show);
