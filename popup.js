const elements = {
  nextReminder: document.querySelector("#nextReminder"),
  statusCard: document.querySelector("#statusCard"),
  settingsCard: document.querySelector("#settingsCard"),
  settingsButton: document.querySelector("#settingsButton"),
  settingsPanel: document.querySelector("#settingsPanel"),
  notificationMode: document.querySelector("#notificationMode"),
  windowMode: document.querySelector("#windowMode"),
  lightTheme: document.querySelector("#lightTheme"),
  darkTheme: document.querySelector("#darkTheme"),
  intervalMinutes: document.querySelector("#intervalMinutes"),
  intervalSeconds: document.querySelector("#intervalSeconds"),
  toggleButton: document.querySelector("#toggleButton")
};

let countdownTimer = null;
let currentState = null;
let isRefreshingState = false;

document.addEventListener("DOMContentLoaded", init);
elements.toggleButton.addEventListener("click", toggleReminder);
elements.settingsButton.addEventListener("click", toggleSettingsPanel);
elements.notificationMode.addEventListener("click", () => saveSettingsPatch({ mode: "notification" }));
elements.windowMode.addEventListener("click", () => saveSettingsPatch({ mode: "window" }));
elements.lightTheme.addEventListener("click", () => saveSettingsPatch({ theme: "light" }));
elements.darkTheme.addEventListener("click", () => saveSettingsPatch({ theme: "dark" }));

async function init() {
  const state = await sendMessage({ type: "getState" });
  render(state);
}

async function toggleReminder() {
  const shouldStart = !currentState?.enabled;
  setBusy(elements.toggleButton, true, shouldStart ? "시작 중" : "중지 중");
  const state = await sendMessage({
    type: "saveSettings",
    payload: buildSettingsPayload({
      enabled: shouldStart,
    })
  });

  const nextState = shouldStart
    ? await sendMessage({ type: "runReminderNow" })
    : state;

  render(nextState);
  elements.toggleButton.disabled = false;
  elements.toggleButton.textContent = nextState.enabled ? "중지" : "시작";
}

async function saveSettingsPatch(patch) {
  const state = await sendMessage({
    type: "saveSettings",
    payload: buildSettingsPayload(patch)
  });

  render(state);
}

function render(state) {
  currentState = state;
  document.documentElement.dataset.theme = state.theme === "dark" ? "dark" : "light";
  const seconds = Number(state.intervalSeconds || 2700);
  elements.intervalMinutes.value = String(Math.floor(seconds / 60));
  elements.intervalSeconds.value = String(seconds % 60);
  elements.statusCard.hidden = !state.enabled;
  elements.settingsCard.hidden = state.enabled;
  elements.toggleButton.textContent = state.enabled ? "중지" : "시작";
  elements.toggleButton.classList.toggle("danger", state.enabled);
  elements.notificationMode.classList.toggle("selected", state.mode !== "window");
  elements.windowMode.classList.toggle("selected", state.mode === "window");
  elements.lightTheme.classList.toggle("selected", state.theme !== "dark");
  elements.darkTheme.classList.toggle("selected", state.theme === "dark");

  window.clearInterval(countdownTimer);
  updateCountdown();
  if (state.enabled) {
    countdownTimer = window.setInterval(updateCountdown, 1000);
  }
}

function toggleSettingsPanel() {
  elements.settingsPanel.hidden = !elements.settingsPanel.hidden;
}

function updateCountdown() {
  if (!currentState?.enabled) {
    elements.nextReminder.classList.add("is-text");
    elements.nextReminder.textContent = "꺼짐";
    return;
  }

  if (!currentState.nextReminderAt) {
    elements.nextReminder.classList.add("is-text");
    elements.nextReminder.textContent = "곧 시작";
    return;
  }

  const remainingMs = currentState.nextReminderAt - Date.now();
  if (remainingMs <= 0) {
    refreshStateFromBackground();
    return;
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  elements.nextReminder.classList.remove("is-text");
  elements.nextReminder.textContent = `${minutes}:${String(seconds).padStart(2, "0")}`;
}

async function refreshStateFromBackground() {
  if (isRefreshingState) return;
  isRefreshingState = true;

  try {
    const state = await sendMessage({ type: "getState" });
    if (state.nextReminderAt !== currentState?.nextReminderAt || state.enabled !== currentState?.enabled) {
      render(state);
    }
  } finally {
    isRefreshingState = false;
  }
}

function readIntervalSeconds() {
  const minutes = clamp(Number(elements.intervalMinutes.value), 0, 1440);
  const seconds = clamp(Number(elements.intervalSeconds.value), 0, 59);
  return Math.max(minutes * 60 + seconds, 30);
}

function buildSettingsPayload(patch = {}) {
  return {
    enabled: patch.enabled ?? Boolean(currentState?.enabled),
    intervalSeconds: readIntervalSeconds(),
    mode: patch.mode ?? currentState?.mode ?? "notification",
    theme: patch.theme ?? currentState?.theme ?? "light"
  };
}

function setBusy(button, isBusy, label) {
  button.disabled = isBusy;
  button.textContent = label;
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(Math.round(value), min), max);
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
