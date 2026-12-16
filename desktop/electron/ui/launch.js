const button = document.querySelector("#start");
const statusLine = document.querySelector("#status");
button.onclick = async () => {
  button.disabled = true;
  statusLine.textContent = "Connecting to Skilltimate Learn…";
  const result = await window.exams.start().catch(() => "unavailable");
  if (result === "started") return;
  statusLine.textContent =
    "Could not open the exam client. Check your connection and try again.";
  button.disabled = false;
  button.focus();
};
