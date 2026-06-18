const DEFAULT_STATE = {
  enabled: true,
  intervalSeconds: 2700,
  nextReminderAt: 0,
  mode: "notification",
  theme: "light",
  stretchWindowId: null
};

const NOTIFICATION_ID = "stretch-reminder-now";
const ALARM_NAME = "stretch-reminder";
const STRETCH_WINDOW = {
  width: 300,
  height: 240
};
const SIMPLE_STRETCH = {
  title: "기지개 켜기",
  message: "자리에서 일어나 양팔을 위로 올리고 10초 동안 천천히 기지개를 켜세요."
};

chrome.runtime.onInstalled.addListener(async () => {
  const state = await getState();
  await chrome.storage.local.set({ state: { ...DEFAULT_STATE, ...state } });
  await scheduleNextReminder();
});

chrome.runtime.onStartup.addListener(scheduleNextReminder);

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  const state = await getState();
  if (!state.enabled) return;

  if (state.mode === "window") {
    await openStretchWindow();
  } else {
    await showStretchNotification(state);
  }

  await scheduleNextReminder();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const actions = {
    getState: async () => getState(),
    saveSettings: async () => saveSettings(message.payload),
    runReminderNow: async () => runReminderNow(),
    resetSchedule: async () => scheduleNextReminder(),
    closeStretchWindow: async () => closeStretchWindowFromMessage()
  };

  if (!actions[message.type]) return false;

  actions[message.type]()
    .then((result) => sendResponse({ ok: true, result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));

  return true;
});

async function getState() {
  const { state = {} } = await chrome.storage.local.get("state");
  const nextState = { ...DEFAULT_STATE, ...state };

  if (!Object.prototype.hasOwnProperty.call(state, "intervalSeconds") && Number.isFinite(Number(state.intervalMinutes))) {
    nextState.intervalSeconds = Number(state.intervalMinutes) * 60;
  }

  nextState.intervalSeconds = clampIntervalSeconds(nextState.intervalSeconds);
  nextState.mode = normalizeMode(nextState.mode);
  nextState.theme = normalizeTheme(nextState.theme);

  return nextState;
}

async function saveState(nextState) {
  await chrome.storage.local.set({ state: nextState });
  return nextState;
}

async function saveSettings(settings) {
  const state = await getState();
  const mode = normalizeMode(settings.mode ?? state.mode);
  const nextState = {
    ...state,
    enabled: Boolean(settings.enabled),
    intervalSeconds: clampIntervalSeconds(settings.intervalSeconds),
    mode,
    theme: normalizeTheme(settings.theme ?? state.theme)
  };

  if (!nextState.enabled || mode !== "window") {
    await closeStretchWindow(state.stretchWindowId);
    nextState.stretchWindowId = null;
  }

  await saveState(nextState);
  await scheduleNextReminder();
  return getState();
}

async function scheduleNextReminder() {
  const state = await getState();
  await chrome.alarms.clear(ALARM_NAME);

  if (!state.enabled) {
    await chrome.notifications.clear(NOTIFICATION_ID);
    await closeStretchWindow(state.stretchWindowId);
    await saveState({ ...state, nextReminderAt: 0, stretchWindowId: null });
    return null;
  }

  const intervalSeconds = clampIntervalSeconds(state.intervalSeconds);
  const delayInMinutes = intervalSeconds / 60;
  const nextReminderAt = Date.now() + intervalSeconds * 1000;
  await chrome.alarms.create(ALARM_NAME, { delayInMinutes });
  await saveState({ ...state, intervalSeconds, nextReminderAt });

  return nextReminderAt;
}

async function runReminderNow() {
  const state = await getState();
  if (!state.enabled) return state;

  if (state.mode === "window") {
    await openStretchWindow();
  } else {
    await showStretchNotification(state);
  }

  return getState();
}

async function showStretchNotification(state) {
  await chrome.notifications.clear(NOTIFICATION_ID);
  await chrome.notifications.create(NOTIFICATION_ID, {
    type: "basic",
    iconUrl: "icons/icon-128.png",
    title: SIMPLE_STRETCH.title,
    message: SIMPLE_STRETCH.message,
    priority: 0
  });
}

async function openStretchWindow() {
  const state = await getState();
  if (state.stretchWindowId) {
    try {
      await chrome.windows.update(state.stretchWindowId, { focused: true });
      return getState();
    } catch (_error) {
      await saveState({ ...state, stretchWindowId: null });
    }
  }

  const window = await chrome.windows.create({
    url: chrome.runtime.getURL("stretch.html"),
    type: "popup",
    width: STRETCH_WINDOW.width,
    height: STRETCH_WINDOW.height,
    focused: true
  });

  await saveState({ ...(await getState()), stretchWindowId: window.id ?? null });
  return getState();
}

async function closeStretchWindowFromMessage() {
  const state = await getState();
  await closeStretchWindow(state.stretchWindowId);
  await saveState({ ...state, stretchWindowId: null });
  return getState();
}

async function closeStretchWindow(windowId) {
  if (!windowId) return;

  try {
    await chrome.windows.remove(windowId);
  } catch (_error) {
    // The user may have already closed the stretch window.
  }
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(Math.round(value), min), max);
}

function clampIntervalSeconds(value) {
  return clamp(Number(value), 30, 24 * 60 * 60);
}

function normalizeMode(mode) {
  return mode === "window" ? "window" : "notification";
}

function normalizeTheme(theme) {
  return theme === "dark" ? "dark" : "light";
}
