const closeButton = document.querySelector("#closeButton");

init();

closeButton.addEventListener("click", async () => {
  await sendMessage({ type: "closeStretchWindow" });
});

async function init() {
  const state = await sendMessage({ type: "getState" });
  document.documentElement.dataset.theme = state.theme === "dark" ? "dark" : "light";
}

function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }

      if (!response?.ok) {
        reject(new Error(response?.error || "Unknown extension error"));
        return;
      }

      resolve(response.result);
    });
  });
}
