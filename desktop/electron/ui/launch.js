const button = document.querySelector("#start");
const statusLine = document.querySelector("#status");
button.onclick = async () => {
  button.disabled = true;
  statusLine.textContent = "Connecting to Skilltimate Learn…";
  const result = await window.exams.start().catch(() => "unavailable");
  const messages = {
    unsupported:
      "Windows Take a Test is missing. Use a supported PC or contact your lab administrator.",
    unavailable:
      "Could not open secure mode. Check your connection or contact your instructor. No exam started.",
    started:
      "Continue in the Windows security prompt. If you cancelled, you can try again.",
  };
  statusLine.textContent = messages[result] || "Secure mode is not available.";
  if (result === "started")
    await new Promise((resolve) => setTimeout(resolve, 3500));
  button.disabled = false;
};
