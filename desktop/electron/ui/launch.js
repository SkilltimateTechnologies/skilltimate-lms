const button = document.querySelector("#start");
const statusLine = document.querySelector("#status");
button.onclick = async () => {
  button.disabled = true;
  statusLine.textContent = "Opening Windows Take a Test…";
  const result = await window.exams.start().catch(() => "unavailable");
  const messages = {
    unsupported:
      "Windows Take a Test is missing. Use a supported PC or contact your lab administrator.",
    unavailable:
      "Could not open secure mode. Check your connection or contact your instructor. No exam started.",
    started:
      "Allow secure mode in Windows to sign in. If you chose Normal, try again.",
  };
  statusLine.textContent = messages[result] || "Secure mode is not available.";
  if (result === "started")
    await new Promise((resolve) => setTimeout(resolve, 3500));
  button.disabled = false;
  if (document.hasFocus()) button.focus();
};