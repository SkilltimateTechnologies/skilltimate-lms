const button = document.querySelector("#start");
const statusLine = document.querySelector("#status");
button.onclick = async () => {
  button.disabled = true;
  statusLine.textContent = "Opening Windows Take a Test…";
  const result = await window.exams.start().catch(() => "unavailable");
  const messages = {
    unsupported:
      "Windows couldn’t open Take a Test. Ask your instructor for a compatible PC. No exam started.",
    unavailable:
      "Could not connect to Skilltimate. Check your internet connection and try again. No exam started.",
    started: "Continue in Windows Take a Test.",
  };
  statusLine.textContent = messages[result] || "Secure mode is not available.";
  if (result === "started")
    await new Promise((resolve) => setTimeout(resolve, 3500));
  button.disabled = false;
  if (document.hasFocus()) button.focus();
};