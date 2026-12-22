const $ = (selector) => document.querySelector(selector);
const languageInput = $("#language");
const toneInput = $("#tone");
const status = $("#status");
const themeButton = $("#theme-toggle");
const testButton = $("#test-connection");

$("#extension-version").textContent = `Phiên bản ${chrome.runtime.getManifest().version}`;
applyTheme("light");

send({ type: "GET_SETTINGS" }).then((settings) => {
  languageInput.value = settings.outputLanguage;
  toneInput.value = settings.tone;
  applyTheme(settings.theme);
  $("#engine").textContent = settings.configuredKeyCount
    ? `${settings.configuredKeyCount} key, ${settings.models.length} model tự luân phiên`
    : "Chưa có API key trong config.js";
}).catch((error) => showStatus(error.message, true));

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
  showStatus("");
  try {
    const result = await send({ type: "TEST_CONNECTION" });
    if (!result?.ok) {
      const { code, reason, status: httpStatus } = result?.diagnostic || {};
      const detail = [code || reason, httpStatus].filter(Boolean).join(" ");
      throw new Error(`${result?.error || "Kiểm tra thất bại."}${detail ? ` (${detail})` : ""}`);
    }
    showStatus(`Kết nối tốt, ${result.model} đã phản hồi.`);
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    testButton.disabled = false;
    testButton.textContent = "Kiểm tra";
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.theme) applyTheme(changes.theme.newValue);
});

async function save(settings) {
  const result = await send({ type: "SAVE_SETTINGS", settings });
  if (!result?.ok) throw new Error(result?.error || "Không thể lưu.");
}

function send(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(response);
    });
  });
}

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function applyTheme(theme) {
  document.body.dataset.theme = theme === "dark" ? "dark" : "light";
  const label = document.body.dataset.theme === "light" ? "Chuyển sang nền tối" : "Chuyển sang nền sáng";
  themeButton.title = label;
  themeButton.setAttribute("aria-label", label);
}
