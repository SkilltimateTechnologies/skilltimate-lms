const title = document.querySelector("#title"),
  note = document.querySelector("#note"),
  actions = document.querySelector("#actions"),
  retry = document.querySelector("#retry");
const kept = " Saved answers are kept and an exam timer keeps running.";
const pages = {
  connecting: ["Opening your exam room…", "Connecting to Skilltimate Learn."],
  offline: [
    "Can’t reach Skilltimate",
    "Check your internet connection, then try again and sign in." + kept,
  ],
  stopped: ["The exam page stopped", "Try again and sign in." + kept],
  screens: [
    "Disconnect the extra screen",
    "Exams run on one screen. Unplug or switch off the other display, including AirPlay and Sidecar, then try again." +
      kept,
  ],
  unlocked: [
    "Can’t lock this Mac’s screen",
    "Close other full-screen apps, then try again." + kept,
  ],
};
function show({ view, version }) {
  document.querySelector("#badge").textContent = "Secure Mac · v" + version;
  const page = pages[view] || pages.offline;
  title.textContent = page[0];
  note.textContent = page[1];
  actions.hidden = view === "connecting";
  retry.disabled = false;
  if (!actions.hidden) retry.focus();
}
retry.onclick = () => {
  retry.disabled = true;
  window.shell.retry();
};
document.querySelector("#exit").onclick = () => window.shell.exit();
window.shell.onView(show);
window.shell.view().then(show);
