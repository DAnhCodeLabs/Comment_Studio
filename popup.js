const $ = (selector) => document.querySelector(selector);
const languageInput = $("#language");
const toneInput = $("#tone");
const status = $("#status");
const keyInput = $("#api-keys");
const keyStatus = $("#key-status");
const addButton = $("#add-keys");
const themeButton = $("#theme-toggle");
const testButton = $("#test-connection");

$("#extension-version").textContent = `Phiên bản ${chrome.runtime.getManifest().version}`;
applyTheme("light");

loadSettings().then((settings) => {
  languageInput.value = settings.outputLanguage;
  toneInput.value = settings.tone;
  applyTheme(settings.theme);
  if (!settings.configuredKeyCount) keyInput.focus();
}).catch((error) => showStatus(error.message, true));

async function loadSettings() {
  const settings = await send({ type: "GET_SETTINGS" });
  const total = settings.configuredKeyCount;
  $("#key-list").replaceChildren(...settings.userKeys.map(createKeyRow));
  $("#key-help").textContent = total > settings.userKeys.length
    ? `Đang có ${total} key, trong đó ${total - settings.userKeys.length} key từ config.js.`
    : "Key chỉ lưu trên máy này.";
  testButton.disabled = !total;
  return settings;
}

function createKeyRow(id) {
  const row = document.createElement("li");
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Xóa";
  remove.setAttribute("aria-label", `Xóa key ${id}`);
  remove.addEventListener("click", async () => {
    try {
      await request({ type: "REMOVE_API_KEY", id });
      await loadSettings();
      showStatus("Đã xóa key.", false, keyStatus);
    } catch (error) {
      showStatus(error.message, true, keyStatus);
    }
  });
  row.append(id, remove);
  return row;
}

$("#key-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  addButton.disabled = true;
  addButton.textContent = "Đang kiểm tra key…";
  showStatus("", false, keyStatus);
  try {
    const { added, rejected } = await request({ type: "ADD_API_KEYS", text: keyInput.value });
    keyInput.value = "";
    await loadSettings();
    showStatus(`Đã thêm ${added} key.${rejected ? ` Bỏ ${rejected} key không dùng được.` : ""}`, false, keyStatus);
  } catch (error) {
    showStatus(error.message, true, keyStatus);
  } finally {
    addButton.disabled = false;
    addButton.textContent = "Thêm key";
  }
});

$("#settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  save({ outputLanguage: languageInput.value, tone: toneInput.value })
    .then(() => showStatus("Đã lưu cài đặt."))
    .catch((error) => showStatus(error.message, true));
});

themeButton.addEventListener("click", () => {
  const previous = document.body.dataset.theme;
  const theme = previous === "light" ? "dark" : "light";
  applyTheme(theme);
  save({ theme }).catch((error) => {
    applyTheme(previous);
    showStatus(error.message, true);
  });
});

testButton.addEventListener("click", async () => {
  testButton.disabled = true;
  testButton.textContent = "Đang kiểm tra…";
  showStatus("", false, keyStatus);
  try {
    const result = await send({ type: "TEST_CONNECTION" });
    if (!result?.ok) {
      const { code, reason, status: httpStatus } = result?.diagnostic || {};
      const detail = [code || reason, httpStatus].filter(Boolean).join(" ");
      throw new Error(`${result?.error || "Kiểm tra thất bại."}${detail ? ` (${detail})` : ""}`);
    }
    showStatus(`Kết nối tốt, ${result.model} đã phản hồi.`, false, keyStatus);
  } catch (error) {
    showStatus(error.message, true, keyStatus);
  } finally {
    testButton.disabled = false;
    testButton.textContent = "Kiểm tra";
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.theme) applyTheme(changes.theme.newValue);
});

function save(settings) {
  return request({ type: "SAVE_SETTINGS", settings });
}

async function request(message) {
  const result = await send(message);
  if (!result?.ok) throw new Error(result?.error || "Không thực hiện được.");
  return result;
}

function send(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(response);
    });
  });
}

function showStatus(message, isError = false, target = status) {
  target.textContent = message;
  target.classList.toggle("error", isError);
}

function applyTheme(theme) {
  document.body.dataset.theme = theme === "dark" ? "dark" : "light";
  const label = document.body.dataset.theme === "light" ? "Chuyển sang nền tối" : "Chuyển sang nền sáng";
  themeButton.title = label;
  themeButton.setAttribute("aria-label", label);
}
