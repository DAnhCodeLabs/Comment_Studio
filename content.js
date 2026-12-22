(() => {
  if (document.getElementById("yhca-root")) return;

  const LIMITS = {
    transcript: { min: 40, max: 150000 },
    description: { min: 20, max: 10000 }
  };
  const FAB_STORAGE_KEY = "fabPosition";
  const INTENT_LABELS = {
    praise: "Khen",
    agreement: "Đồng tình",
    question: "Hỏi",
    critique: "Góp ý",
    balanced: "Cân bằng",
    humor: "Vui",
    casual: "Đời thường"
  };

  const icon = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    logo: icon('<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 20 17h-9l-5 4v-4H4a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 4 5.5Z"/><path d="M7 9.5h10M7 13h6"/>'),
    minimize: icon('<path d="m6 9 6 6 6-6"/>'),
    sun: icon('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
    moon: icon('<path d="M20 15.1A8.4 8.4 0 0 1 8.9 4a8.5 8.5 0 1 0 11.1 11.1Z"/>'),
    check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>')
  };

  let lastVideoId = getVideoId();
  let generationSequence = 0;
  let analysisCache = null;
  let activeSource = "transcript";
  let elapsedTimer = 0;
  let toastTimer = 0;

  /* ---------------------------------------------------------------- *
   * Giao diện
   * ---------------------------------------------------------------- */

  const root = document.createElement("div");
  root.id = "yhca-root";
  root.dataset.theme = "light";
  root.dataset.side = "right";
  root.innerHTML = `
    <button class="yhca-fab" type="button" title="Mở Comment Studio (kéo để đổi chỗ)" aria-label="Mở Comment Studio" aria-expanded="false" aria-controls="yhca-panel">
      ${ICONS.logo}
      <span class="yhca-fab-badge" aria-hidden="true">${ICONS.check}</span>
    </button>

    <section class="yhca-panel" id="yhca-panel" role="dialog" aria-label="Comment Studio" inert>
      <header class="yhca-header">
        <span class="yhca-logo">${ICONS.logo}</span>
        <div class="yhca-heading"><strong>Comment Studio</strong><span>Bình luận tự nhiên cho mọi video</span></div>
        <button class="yhca-icon-button" type="button" data-action="theme"><span class="yhca-if-light">${ICONS.moon}</span><span class="yhca-if-dark">${ICONS.sun}</span></button>
        <button class="yhca-icon-button" type="button" data-action="minimize" title="Thu nhỏ" aria-label="Thu nhỏ">${ICONS.minimize}</button>
      </header>

      <form class="yhca-view" data-view="form" novalidate>
        <div class="yhca-scroll">
          <div class="yhca-field">
            <label class="yhca-label" for="yhca-title">Tiêu đề video</label>
            <input class="yhca-input" id="yhca-title" type="text" maxlength="500" autocomplete="off" placeholder="Dán tiêu đề video" />
          </div>

          <div class="yhca-field">
            <span class="yhca-label" id="yhca-source-label">Nội dung video <small>Chỉ cần một trong hai</small></span>
            <div class="yhca-segments" role="tablist" aria-labelledby="yhca-source-label">
              <button type="button" role="tab" id="yhca-tab-transcript" aria-controls="yhca-source-transcript" data-source="transcript">Transcript<i></i></button>
              <button type="button" role="tab" id="yhca-tab-description" aria-controls="yhca-source-description" data-source="description">Mô tả<i></i></button>
            </div>
            <div id="yhca-source-transcript" role="tabpanel" aria-labelledby="yhca-tab-transcript" data-source-panel="transcript">
              <textarea class="yhca-input yhca-source" data-input="transcript" maxlength="${LIMITS.transcript.max}" aria-label="Transcript video" placeholder="Dán bản chép lời của video. Đây là cách cho kết quả sát nội dung nhất."></textarea>
            </div>
            <div id="yhca-source-description" role="tabpanel" aria-labelledby="yhca-tab-description" data-source-panel="description" hidden>
              <textarea class="yhca-input yhca-source" data-input="description" maxlength="${LIMITS.description.max}" aria-label="Mô tả video" placeholder="Dán phần mô tả dưới video. Hợp với nhạc, vlog hoặc video không có lời."></textarea>
            </div>
            <div class="yhca-hint"><span data-source-hint></span><span data-source-count></span></div>
          </div>
        </div>
        <footer class="yhca-footer">
          <p class="yhca-error" role="alert" hidden></p>
          <button class="yhca-button yhca-primary yhca-block" type="submit">Tạo bình luận</button>
        </footer>
      </form>

      <div class="yhca-view" data-view="loading" hidden>
        <div class="yhca-scroll yhca-loading">
          <div class="yhca-loading-title"><strong>Đang tạo nội dung</strong><span data-elapsed>0:00</span></div>
          <ol class="yhca-steps">
            <li data-step="analyze"><i>${ICONS.check}</i><div><strong>Đọc hiểu nội dung video</strong><span></span></div></li>
            <li data-step="comments"><i>${ICONS.check}</i><div><strong>Viết 5 bình luận</strong><span></span></div></li>
          </ol>
          <p class="yhca-note">Hệ thống tự thử lại cho đến khi có kết quả. Bạn có thể thu nhỏ cửa sổ và xem tiếp video.</p>
        </div>
        <footer class="yhca-footer"><button class="yhca-button yhca-block" type="button" data-action="stop">Dừng</button></footer>
      </div>

      <div class="yhca-view" data-view="results" hidden>
        <div class="yhca-results-head">
          <p data-result-title></p>
        </div>
        <div class="yhca-scroll yhca-results"></div>
        <footer class="yhca-footer yhca-footer-row">
          <button class="yhca-button" type="button" data-action="edit">Sửa nội dung</button>
          <button class="yhca-button" type="button" data-action="regenerate">Tạo lại</button>
          <button class="yhca-button yhca-primary" type="button" data-action="new">Video mới</button>
        </footer>
      </div>

      <div class="yhca-toast" role="status"></div>
    </section>`;
  document.documentElement.append(root);

  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];
  const fab = $(".yhca-fab");
  const panel = $(".yhca-panel");
  const form = $("form");
  const titleInput = $("#yhca-title");
  const sourceInputs = { transcript: $('[data-input="transcript"]'), description: $('[data-input="description"]') };
  const errorBox = $(".yhca-error");
  const toast = $(".yhca-toast");

  const actions = {
    theme: toggleTheme,
    minimize: () => setPanelOpen(false),
    stop: stopGeneration,
    edit: () => showView("form"),
    regenerate: () => form.requestSubmit(),
    new: () => { resetSession(); titleInput.focus(); }
  };
  $$("[data-action]").forEach((button) => button.addEventListener("click", actions[button.dataset.action]));
  form.addEventListener("submit", generate);
  form.addEventListener("input", () => { showError(""); updateForm(); });
  bindTabs($$("[data-source]"), (button) => selectSource(button.dataset.source));

  // Không để phím gõ trong cửa sổ kích hoạt phím tắt của YouTube.
  ["keydown", "keyup", "keypress"].forEach((type) => root.addEventListener(type, (event) => {
    if (type === "keydown" && event.key === "Escape" && isPanelOpen()) setPanelOpen(false);
    event.stopPropagation();
  }));
  document.addEventListener("fullscreenchange", () => { root.hidden = Boolean(document.fullscreenElement); });
  document.addEventListener("yt-navigate-finish", () => {
    const videoId = getVideoId();
    // Ra trang chủ hoặc trang tìm kiếm thì giữ nguyên nội dung đang làm.
    if (!videoId || videoId === lastVideoId) return;
    const hadContent = Boolean(titleInput.value || sourceInputs.transcript.value || sourceInputs.description.value);
    lastVideoId = videoId;
    resetSession();
    if (hadContent) showToast("Đã chuyển video, nội dung cũ được xóa.");
  });

  setupFab();
  selectSource("transcript");
  updateForm();
  applyTheme("light");
  sendMessage({ type: "GET_SETTINGS" }).then((settings) => applyTheme(settings?.theme)).catch(() => {});
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.theme) applyTheme(changes.theme.newValue);
  });

  function isPanelOpen() {
    return root.classList.contains("is-open");
  }

  function setPanelOpen(isOpen) {
    root.classList.toggle("is-open", isOpen);
    root.classList.remove("is-done");
    panel.inert = !isOpen;
    fab.inert = isOpen;
    fab.setAttribute("aria-expanded", String(isOpen));
    if (!isOpen) fab.focus({ preventScroll: true });
    else if (root.dataset.view === "form" && !titleInput.value) titleInput.focus({ preventScroll: true });
    else $('[data-action="minimize"]').focus({ preventScroll: true });
  }

  function showView(name) {
    root.dataset.view = name;
    $$("[data-view]").forEach((view) => { view.hidden = view.dataset.view !== name; });
    root.classList.toggle("is-loading", name === "loading");
    clearInterval(elapsedTimer);
    if (name !== "loading") return;
    const startedAt = Date.now();
    const tick = () => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      $("[data-elapsed]").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    };
    tick();
    elapsedTimer = setInterval(tick, 1000);
  }

  function bindTabs(buttons, onSelect) {
    buttons.forEach((button, index) => {
      button.addEventListener("click", () => onSelect(button));
      button.addEventListener("keydown", (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!step) return;
        const next = buttons[(index + step + buttons.length) % buttons.length];
        onSelect(next);
        next.focus();
      });
    });
  }

  function markTab(button, selected) {
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  }

  function selectSource(name) {
    activeSource = name;
    $$("[data-source]").forEach((button) => markTab(button, button.dataset.source === name));
    $$("[data-source-panel]").forEach((item) => { item.hidden = item.dataset.sourcePanel !== name; });
    updateForm();
  }

  function updateForm() {
    const filled = Object.keys(sourceInputs).filter((name) => sourceInputs[name].value.trim());
    $$("[data-source]").forEach((button) => button.classList.toggle("is-filled", filled.includes(button.dataset.source)));
    $("[data-source-hint]").textContent = filled.length === 2 ? "Sẽ dùng cả transcript và mô tả" : "";
    $("[data-source-count]").textContent = `${formatNumber(sourceInputs[activeSource].value.length)} / ${formatNumber(LIMITS[activeSource].max)}`;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add("is-visible");
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3500);
  }

  function applyTheme(theme) {
    root.dataset.theme = theme === "dark" ? "dark" : "light";
    const label = root.dataset.theme === "light" ? "Chuyển sang nền tối" : "Chuyển sang nền sáng";
    const button = $('[data-action="theme"]');
    button.title = label;
    button.setAttribute("aria-label", label);
  }

  async function toggleTheme() {
    const previous = root.dataset.theme;
    const next = previous === "light" ? "dark" : "light";
    applyTheme(next);
    try {
      const result = await sendMessage({ type: "SAVE_SETTINGS", settings: { theme: next } });
      if (!result?.ok) throw new Error(result?.error || "Không thể lưu giao diện.");
    } catch (error) {
      applyTheme(previous);
      showToast(error.message);
    }
  }

  // Nút nổi: bấm để mở, kéo để đổi chỗ. Thả tay thì bám về cạnh gần nhất.
  function setupFab() {
    let drag = null;
    let suppressClick = false;

    const place = (side, bottom) => {
      const maxBottom = Math.max(16, window.innerHeight - fab.offsetHeight - 72);
      root.dataset.side = side === "left" ? "left" : "right";
      root.style.setProperty("--yhca-bottom", `${Math.round(Math.min(Math.max(Number(bottom) || 28, 16), maxBottom))}px`);
    };

    chrome.storage.local?.get({ [FAB_STORAGE_KEY]: null }).then((stored) => {
      const position = stored?.[FAB_STORAGE_KEY];
      if (position) place(position.side, position.bottom);
    }).catch(() => {});

    fab.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const box = fab.getBoundingClientRect();
      drag = { x: event.clientX, y: event.clientY, left: box.left, top: box.top, moved: false };
      suppressClick = false;
      fab.setPointerCapture(event.pointerId);
    });
    fab.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      root.classList.add("is-dragging");
      fab.style.transform = `translate(${dx}px, ${dy}px)`;
    });
    const endDrag = () => {
      if (!drag) return;
      const { moved } = drag;
      drag = null;
      root.classList.remove("is-dragging");
      if (!moved) return;
      suppressClick = true;
      const box = fab.getBoundingClientRect();
      fab.style.transform = "";
      const side = box.left + box.width / 2 < window.innerWidth / 2 ? "left" : "right";
      place(side, window.innerHeight - box.bottom);
      const bottom = parseInt(root.style.getPropertyValue("--yhca-bottom"), 10);
      chrome.storage.local?.set({ [FAB_STORAGE_KEY]: { side, bottom } }).catch(() => {});
    };
    fab.addEventListener("pointerup", endDrag);
    fab.addEventListener("pointercancel", endDrag);
    fab.addEventListener("click", (event) => {
      // Bàn phím (detail = 0) luôn mở được.
      if (suppressClick && event.detail !== 0) {
        suppressClick = false;
        return;
      }
      setPanelOpen(true);
    });
  }

  /* ---------------------------------------------------------------- *
   * Tạo nội dung
   * ---------------------------------------------------------------- */

  function readInput() {
    const title = titleInput.value.replace(/\s+/g, " ").trim();
    const transcript = sourceInputs.transcript.value.trim();
    const description = sourceInputs.description.value.trim();
    const fail = (message, field, source) => {
      showView("form");
      if (source) selectSource(source);
      showError(message);
      field.focus();
      return null;
    };
    if (title.length < 3) return fail("Hãy nhập tiêu đề video.", titleInput);
    if (!transcript && !description) return fail("Hãy dán transcript hoặc mô tả video.", sourceInputs[activeSource]);
    if (!description && transcript.length < LIMITS.transcript.min) {
      return fail(`Transcript quá ngắn, cần ít nhất ${LIMITS.transcript.min} ký tự.`, sourceInputs.transcript, "transcript");
    }
    if (transcript.length < LIMITS.transcript.min && description.length < LIMITS.description.min) {
      return fail(`Mô tả quá ngắn, cần ít nhất ${LIMITS.description.min} ký tự.`, sourceInputs.description, "description");
    }
    return { title, transcript, description };
  }

  // Gọi cho đến khi có kết quả. Chỉ dừng khi người dùng bấm Dừng, đổi video,
  // hoặc gặp lỗi mà thử lại không giải quyết được (key sai, nội dung bị chặn...).
  async function runUntilDone(id, step, type, buildPayload, onPartial) {
    let failuresInARow = 0;
    for (let round = 0; ; round += 1) {
      const response = await sendMessage({ type, payload: { ...buildPayload(), round } });
      if (id !== generationSequence) return null;
      if (response?.ok) return response;
      if (!response?.retryable) throw new Error(response?.error || "Không thể gọi Gemini.");
      onPartial?.(response.partial);
      const badOutput = response.retryReason === "invalid_output";
      failuresInARow = badOutput ? 0 : failuresInARow + 1;
      setStep(step, "active", `${describeRetry(response.retryReason)} Lần thử ${round + 2}.`);
      // Nghỉ ngắn, tăng dần tới 10 giây để quota kịp hồi thay vì gọi dồn.
      await wait(badOutput ? 300 : Math.min(1000 * 2 ** (failuresInARow - 1), 10000));
      if (id !== generationSequence) return null;
    }
  }

  function describeRetry(reason) {
    return {
      quota: "Gemini đang giới hạn lượt gọi, đang đổi key và model.",
      overloaded: "Gemini đang quá tải, đang đổi model.",
      invalid_output: "Đang viết thêm để đủ câu đạt yêu cầu.",
      network: "Mất kết nối, đang thử lại."
    }[reason] || "Gemini chưa phản hồi, đang thử lại.";
  }

  function setStep(name, state, detail = "") {
    const item = $(`[data-step="${name}"]`);
    item.dataset.state = state;
    item.querySelector("span").textContent = detail;
  }

  async function generate(event) {
    event.preventDefault();
    if (root.dataset.view === "loading") return;
    const input = readInput();
    if (!input) return;
    const id = ++generationSequence;

    showError("");
    setStep("analyze", "active");
    setStep("comments", "pending");
    showView("loading");

    try {
      const cacheKey = JSON.stringify([input.title, input.transcript, input.description]);
      if (analysisCache?.key !== cacheKey) {
        const response = await runUntilDone(id, "analyze", "ANALYZE_VIDEO", () => ({
          title: input.title, transcript: input.transcript, description: input.description
        }));
        if (!response) return;
        analysisCache = { key: cacheKey, evidence: response.evidence };
      }
      const { evidence } = analysisCache;
      setStep("analyze", "done");

      setStep("comments", "active");
      let accepted = [];
      const response = await runUntilDone(id, "comments", "GENERATE_COMMENTS",
        () => ({ title: input.title, evidence, accepted }),
        (partial) => { if (partial?.length) accepted = partial; });
      if (!response) return;
      renderResults(input.title, response.comments);
      if (!isPanelOpen()) root.classList.add("is-done");
    } catch (error) {
      if (id !== generationSequence) return;
      showView("form");
      showError(error.message || "Đã có lỗi xảy ra.");
    }
  }

  function stopGeneration() {
    generationSequence += 1;
    showView("form");
    showToast("Đã dừng.");
  }

  function resetSession() {
    generationSequence += 1;
    analysisCache = null;
    form.reset();
    root.classList.remove("is-done");
    showError("");
    selectSource("transcript");
    showView("form");
  }

  /* ---------------------------------------------------------------- *
   * Kết quả
   * ---------------------------------------------------------------- */

  function renderResults(title, comments) {
    $("[data-result-title]").textContent = title;
    $("[data-result-title]").title = title;
    const list = $(".yhca-results");
    list.replaceChildren(...comments.map(createCard));
    showView("results");
    list.scrollTop = 0;
  }

  function createCard(item) {
    const card = element("article", "yhca-card");
    const translation = element("p", "yhca-translation", item.translation);
    translation.lang = item.translationLanguage;
    const buttons = element("div", "yhca-card-actions");
    buttons.append(element("span", "yhca-tag", INTENT_LABELS[item.intent] || INTENT_LABELS.casual));
    buttons.append(createCopyButton("Chép bản dịch", item.translation));
    buttons.append(createCopyButton("Chép", item.comment));
    const fill = element("button", "yhca-button yhca-small yhca-primary", "Điền vào YouTube");
    fill.type = "button";
    fill.addEventListener("click", () => fillYouTubeComment(item.comment));
    buttons.append(fill);
    card.append(element("p", "yhca-comment", item.comment), translation, buttons);
    return card;
  }

  function createCopyButton(label, text) {
    const button = element("button", "yhca-button yhca-small", label);
    button.type = "button";
    let timer = 0;
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        showToast("Không chép tự động được, hãy bôi đen và chép thủ công.");
        return;
      }
      clearTimeout(timer);
      button.textContent = "Đã chép";
      timer = setTimeout(() => { button.textContent = label; }, 1400);
    });
    return button;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  async function fillYouTubeComment(text) {
    showToast("Đang tìm ô bình luận…");
    // YouTube chỉ tải phần bình luận khi cuộn tới, nên phải chờ nó xuất hiện.
    const placeholder = await waitFor(() => {
      const box = document.querySelector("ytd-comment-simplebox-renderer #placeholder-area");
      if (!box) document.querySelector("ytd-comments#comments, ytd-comments")?.scrollIntoView({ block: "start" });
      return box;
    }, 8000);
    if (!placeholder) {
      showToast("Không thấy ô bình luận. Hãy đăng nhập và mở phần bình luận của video.");
      return;
    }
    placeholder.scrollIntoView({ block: "center" });
    placeholder.click();
    const input = await waitFor(() => document.querySelector("ytd-comment-simplebox-renderer #contenteditable-root[contenteditable='true']"), 3000);
    if (!input) {
      showToast("Không mở được ô bình luận. Hãy bấm Chép rồi dán thủ công.");
      return;
    }
    input.focus();
    document.getSelection()?.selectAllChildren(input);
    if (!document.execCommand("insertText", false, text)) input.textContent = text;
    input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    showToast("Đã điền. Hãy kiểm tra rồi tự bấm đăng.");
  }

  /* ---------------------------------------------------------------- *
   * Tiện ích
   * ---------------------------------------------------------------- */

  function sendMessage(message) {
    return new Promise((resolve, reject) => {
      const reloadError = () => new Error("Extension vừa được cập nhật. Hãy tải lại trang YouTube.");
      if (!chrome.runtime?.id) {
        reject(reloadError());
        return;
      }
      try {
        chrome.runtime.sendMessage(message, (response) => {
          const failure = chrome.runtime.lastError?.message;
          if (!failure) resolve(response);
          else if (/context invalidated/i.test(failure)) reject(reloadError());
          // Service worker bị Chrome dừng giữa chừng: coi là lỗi tạm thời để gọi lại.
          else resolve({ ok: false, retryable: true, retryReason: "temporary", error: failure });
        });
      } catch {
        reject(reloadError());
      }
    });
  }

  function getVideoId() {
    const { searchParams, pathname } = new URL(location.href);
    return searchParams.get("v") || pathname.match(/^\/(?:shorts|live)\/([^/]+)/)?.[1] || "";
  }

  async function waitFor(find, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = find();
      if (found || Date.now() >= deadline) return found || null;
      await wait(150);
    }
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function formatNumber(value) {
    return value.toLocaleString("vi-VN");
  }
})();
