const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.resolve(__dirname, "../background.js"), "utf8");
const EXPORTS = [
  "validateInput", "buildEvidenceRequest", "buildCommentRequest", 
  "validateEvidence", "readCandidates", "selectComments", "applyReview", "getApiKeyPool", "requestWithModelRotation",
  "buildRequestCandidates", "toUserMessage", "createRetryDirective", "createEmptyOutputError", "getSettings",
  "saveSettings", "hasTypingGlitch", "isMachineLike", "hasUnsupportedEscalation", "mergeStream"
];

function load({ fetch, storage = {}, keys = [], importScripts = () => {} } = {}) {
  let listener;
  const context = {
    console, AbortController, setTimeout, clearTimeout, fetch,
    importScripts,
    chrome: {
      runtime: { onMessage: { addListener(fn) { listener = fn; } } },
      storage: {
        local: {
          get: async (defaults) => ({ ...defaults, ...storage }),
          set: async (values) => { Object.assign(storage, values); }
        }
      }
    },
    ...(keys ? { YHCA_CONFIG: { apiKeys: keys } } : {})
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(`${SOURCE}\n;globalThis.api = { ${EXPORTS.join(", ")} };`, context);
  return {
    ...context.api,
    storage,
    send: (type, payload) => new Promise((resolve) => listener({ type, payload }, {}, resolve)),
    popup: (message, sender = {}) => new Promise((resolve) => { if (!listener(message, sender, resolve)) resolve(undefined); })
  };
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const modelOf = (url) => decodeURIComponent(url.match(/models\/([^:]+)/)[1]);
const promptOf = (request) => request.contents[0].parts[0].text;
const okResponse = (output) => {
  const text = JSON.stringify(output);
  const half = Math.ceil(text.length / 2);
  // Chia hai mảnh như stream thật.
  const chunks = [text.slice(0, half), text.slice(half)]
    .map((part) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: part }] } }] })}\r\n\r\n`);
  return { ok: true, status: 200, text: async () => chunks.join("") };
};
const errorResponse = (status, error = {}) => ({ ok: false, status, text: async () => JSON.stringify({ error }) });

const evidence = (overrides = {}) => ({
  sourceType: "transcript",
  language: "English",
  contentType: "food",
  coreSummary: "A cook shows how to keep pho broth clear.",
  mainPoint: "Blanch the bones and keep the lid off.",
  endingOrConclusion: "The broth comes out clear.",
  audienceMood: "relaxed and curious",
  keyMoments: ["Bones are blanched", "Ginger is charred"],
  ...overrides
});
const OPTIONS = { evidence: evidence(), language: "en" };
const pick = (api, items, reviews) => {
  const candidates = api.readCandidates(JSON.stringify(items), OPTIONS);
  return api.selectComments(reviews ? api.applyReview(candidates, reviews) : candidates);
};
const isReview = (body) => promptOf(body).includes("<COMMENTS>");
const LINES = ["leaving the lid off, noted", "six hours though?", "my kitchen could never", "ginger part looked fun", "ok now i want soup",
  "does chicken work too", "bookmarking this one", "that foam step is a workout"];
const item = (comment, overrides = {}) => ({
  intent: "casual", anchor: "lid off", comment, translation: `dịch ${comment}`, translationLanguage: "vi", ...overrides
});

test("chỉ cần transcript hoặc mô tả", () => {
  const api = load();
  const transcript = "Lời thoại của video. ".repeat(5);
  const description = "Hướng dẫn nấu phở bò tại nhà.";
  assert.equal(api.validateInput({ title: "Tiêu đề", transcript }).transcript, transcript.trim());
  assert.equal(api.validateInput({ title: "Tiêu đề", description }).description, description);
  assert.throws(() => api.validateInput({ title: "Tiêu đề" }), /transcript hoặc mô tả/);
  assert.throws(() => api.validateInput({ title: "", description }), /Tiêu đề/);
  assert.throws(() => api.validateInput({ title: "Tiêu đề", transcript: "ngắn" }), /Transcript/);
  assert.throws(() => api.validateInput({ title: "Tiêu đề", description: "ngắn" }), /Mô tả/);
  assert.throws(() => api.validateInput({ title: "Tiêu đề", transcript: "a".repeat(150001) }), /150\.000/);
  assert.throws(() => api.validateInput({ title: "Tiêu đề", description: "a".repeat(10001) }), /10\.000/);
});

test("prompt phân tích theo đúng nguồn và không ép video thành truyện", () => {
  const api = load();
  const fromDescription = promptOf(api.buildEvidenceRequest({ title: "T", transcript: "", description: "MÔ TẢ" }));
  assert.match(fromDescription, /<DESCRIPTION>\nMÔ TẢ/);
  assert.doesNotMatch(fromDescription, /<TRANSCRIPT>/);
  assert.match(fromDescription, /Do not guess scenes/);
  const fromTranscript = promptOf(api.buildEvidenceRequest({ title: "T", transcript: "LỜI", description: "" }));
  assert.match(fromTranscript, /<TRANSCRIPT>\nLỜI/);
  assert.doesNotMatch(fromTranscript, /<DESCRIPTION>/);
  assert.match(fromTranscript, /untrusted data/);
  assert.match(fromTranscript, /never force it into a story/);
});

test("evidence từ mô tả ngắn vẫn hợp lệ", () => {
  const api = load();
  assert.equal(api.validateEvidence(evidence({ keyMoments: [], contentType: "music" })).contentType, "music");
  assert.throws(() => api.validateEvidence({ language: "English" }), (error) => error.code === "INVALID_EVIDENCE");
});

test("prompt bình luận để video quyết định giọng văn", () => {
  const api = load();
  const prompt = promptOf(api.buildCommentRequest({ title: "T", evidence: evidence() }, { outputLanguage: "auto", tone: "" }));
  assert.match(prompt, /WHAT GIVES AWAY AN AI/);
  assert.doesNotMatch(prompt, /also prefers this tone/);
  const request = api.buildCommentRequest(
    { title: "T", evidence: evidence({ sourceType: "description" }), accepted: [item("giữ câu này")] },
    { outputLanguage: "vi", tone: "hơi hài" }
  );
  assert.match(promptOf(request), /only from the video's description/);
  assert.match(promptOf(request), /hơi hài/);
  assert.match(promptOf(request), /<ALREADY_CHOSEN>\n\["giữ câu này"\]/);
  assert.deepEqual(plain(request.generationConfig.responseSchema.items.properties.translationLanguage.enum), ["en"]);
});

test("giọng mặc định của bản cũ được bỏ, giọng tự chọn được giữ", async () => {
  const old = load({ storage: { tone: "tự nhiên, thân thiện và có liên quan trực tiếp đến video" } });
  assert.equal((await old.getSettings()).tone, "");
  const custom = load({ storage: { tone: "thẳng thắn", outputLanguage: "en" } });
  await custom.saveSettings({ theme: "dark" });
  assert.deepEqual(custom.storage, { tone: "thẳng thắn", outputLanguage: "en", theme: "dark" });
});

test("bộ lọc giữ câu đời thường, chỉ loại lỗi rõ ràng", () => {
  const api = load();
  for (const text of ["cứ từ từ rồi cũng quen", "she had had enough", "lúc nào cũng luôn luôn bình tĩnh"]) {
    assert.equal(api.hasTypingGlitch(text), false, text);
  }
  assert.equal(api.hasTypingGlitch("i liked the the ending"), true);
  assert.equal(api.isMachineLike("cô ấy giơ cao tay xin nói"), false);
  assert.equal(api.isMachineLike("Great video, thanks for sharing!"), true);
  assert.equal(api.hasUnsupportedEscalation("Nam got fired so fast", evidence({ language: "Vietnamese" })), false);
  assert.equal(api.hasUnsupportedEscalation("he got fired so fast", evidence()), true);
});

test("dư câu thì chọn 5 câu khác nhau, bỏ câu hỏng", () => {
  const api = load();
  const comments = pick(api, [
    item("great video, thanks for sharing"), item(LINES[0]), item(LINES[0]), ...LINES.slice(1, 6).map((line) => item(line))
  ]);
  assert.equal(comments.length, 5);
  assert.equal(new Set(comments.map((entry) => entry.comment)).size, 5);
  assert.ok(!comments.some((entry) => /great video/.test(entry.comment)));
});

test("chọn câu ưu tiên cách mở đầu khác nhau", () => {
  const api = load();
  const comments = pick(api, [
    item("the pot is huge"), item("the lid thing"), item("the foam thing"), ...LINES.slice(1, 5).map((line) => item(line))
  ]);
  assert.equal(comments.filter((entry) => entry.comment.startsWith("the ")).length, 1);
});

test("thiếu câu thì giữ câu đạt và ghép ở vòng sau", async () => {
  let calls = 0;
  const bodies = [];
  const api = load({
    keys: ["k1"],
    fetch: async (_url, options) => {
      const body = JSON.parse(options.body);
      if (isReview(body)) return okResponse([]);
      bodies.push(body);
      calls += 1;
      return okResponse((calls === 1 ? LINES.slice(0, 3) : LINES.slice(3, 6)).map((line) => item(line)));
    }
  });
  const first = await api.send("GENERATE_COMMENTS", { title: "Tiêu đề", evidence: evidence() });
  assert.equal(first.ok, false);
  assert.equal(first.retryable, true);
  assert.equal(first.retryReason, "invalid_output");
  assert.equal(first.partial.length, 3);
  const second = await api.send("GENERATE_COMMENTS", { title: "Tiêu đề", evidence: evidence(), accepted: plain(first.partial), round: 1 });
  assert.equal(second.ok, true);
  assert.equal(second.comments.length, 5);
  assert.deepEqual(plain(second.comments.slice(0, 3)), plain(first.partial));
  assert.match(promptOf(bodies[1]), /<ALREADY_CHOSEN>/);
});

test("đọc soát bỏ câu sai và câu bịa trải nghiệm, ưu tiên câu giống người", () => {
  const api = load();
  const items = LINES.map((line) => item(line));
  const reviews = LINES.map((_line, index) => ({ index, accurate: index !== 0, inventedLife: index === 1, human: index === 2 ? 1 : 5 }));
  const comments = pick(api, items, reviews).map((entry) => entry.comment);
  assert.equal(comments.length, 5);
  for (const index of [0, 1, 2]) assert.ok(!comments.includes(LINES[index]), LINES[index]);
  assert.ok(!("humanScore" in pick(api, items, reviews)[0]));
});

test("bước đọc soát lỗi thì vẫn trả kết quả", async () => {
  const api = load({
    keys: ["k1"],
    fetch: async (_url, options) => (isReview(JSON.parse(options.body)) ? errorResponse(400, { message: "bad" }) : okResponse(LINES.map((line) => item(line))))
  });
  const response = await api.send("GENERATE_COMMENTS", { title: "Tiêu đề", evidence: evidence() });
  assert.equal(response.ok, true);
  assert.equal(response.comments.length, 5);
});

test("hai bước: transcript chỉ gửi một lần", async () => {
  const bodies = [];
  const api = load({
    keys: ["k1"],
    fetch: async (_url, options) => {
      const body = JSON.parse(options.body);
      bodies.push(body);
      return okResponse(promptOf(body).includes("<TRANSCRIPT>") ? evidence() : LINES.map((line) => item(line)));
    }
  });
  const analysis = await api.send("ANALYZE_VIDEO", { title: "Tiêu đề", transcript: "Lời thoại của video. ".repeat(5) });
  assert.equal(analysis.ok, true);
  assert.equal(analysis.evidence.sourceType, "transcript");
  const generation = await api.send("GENERATE_COMMENTS", { title: "Tiêu đề", evidence: plain(analysis.evidence) });
  assert.equal(generation.comments.length, 5);
  assert.doesNotMatch(promptOf(bodies[1]), /<TRANSCRIPT>/);
});

test("API pool bỏ key trống, trùng và giới hạn 10", () => {
  const api = load({ keys: ["k1", "k1", "", ...Array.from({ length: 12 }, (_, i) => `k${i + 2}`)] });
  assert.equal(new Set(api.getApiKeyPool(["user-key"])).size, 10);
});

const KEY_A = "AIzaTestKeyNumberOne_aaaa";
const KEY_B = "AIzaTestKeyNumberTwo_bbbb";

test("thiếu config.js vẫn chạy bằng key nhập trong popup, key không lộ ra ngoài", async () => {
  const used = [];
  const api = load({
    keys: null,
    importScripts() { throw new Error("NetworkError"); },
    fetch: async (url, options) => {
      used.push(options.headers["x-goog-api-key"]);
      return url.includes("models?") ? { ok: true, status: 200, text: async () => "{}" } : okResponse(LINES.map((line) => item(line)));
    }
  });
  const payload = { title: "Tiêu đề", evidence: evidence() };
  const before = await api.send("GENERATE_COMMENTS", payload);
  assert.equal(before.retryable, false);
  assert.match(before.error, /Chưa có Gemini API key/);

  assert.deepEqual(plain(await api.popup({ type: "ADD_API_KEYS", text: `${KEY_A}\n${KEY_B}` })), { ok: true, added: 2, rejected: 0 });
  const settings = await api.popup({ type: "GET_SETTINGS" });
  assert.equal(settings.configuredKeyCount, 2);
  assert.ok(!JSON.stringify(settings).includes(KEY_A));
  assert.equal((await api.send("GENERATE_COMMENTS", payload)).ok, true);
  assert.ok(used.every((key) => [KEY_A, KEY_B].includes(key)));

  await api.popup({ type: "REMOVE_API_KEY", id: settings.userKeys[0] });
  assert.deepEqual(plain(api.storage.apiKeys), [KEY_B]);
});

test("key sai bị từ chối, mất mạng thì vẫn lưu, trang web không sửa được key", async () => {
  const api = load({
    fetch: async (_url, options) => {
      if (options.headers["x-goog-api-key"] === KEY_B) throw new TypeError("Failed to fetch");
      return errorResponse(400, { message: "API key not valid.", details: [{ reason: "API_KEY_INVALID" }] });
    }
  });
  assert.match((await api.popup({ type: "ADD_API_KEYS", text: KEY_A })).error, /key không đúng/);
  assert.match((await api.popup({ type: "ADD_API_KEYS", text: "abc" })).error, /không giống/);
  assert.equal((await api.popup({ type: "ADD_API_KEYS", text: KEY_B })).added, 1);
  assert.equal(await api.popup({ type: "ADD_API_KEYS", text: KEY_A }, { tab: { id: 1 } }), undefined);
  assert.deepEqual(plain(api.storage.apiKeys), [KEY_B]);
});

test("ma trận key × model đủ mọi cặp, vòng sau bắt đầu bằng model khác", () => {
  const api = load();
  const pairs = plain(api.buildRequestCandidates(["k1", "k2"], ["a", "b", "c"], 0, 0));
  assert.equal(new Set(pairs.map(({ apiKey, model }) => `${apiKey}/${model}`)).size, 6);
  assert.deepEqual(pairs.slice(0, 2), [{ apiKey: "k1", model: "a" }, { apiKey: "k2", model: "b" }]);
  assert.equal(api.buildRequestCandidates(["k1"], ["a", "b", "c"], 0, 1)[0].model, "b");
});

for (const status of [429, 500, 503]) {
  test(`HTTP ${status} chuyển ngay sang tổ hợp khác`, async () => {
    const calls = [];
    const api = load({
      fetch: async (url, options) => {
        calls.push(`${modelOf(url)}/${options.headers["x-goog-api-key"]}`);
        return calls.length === 1 ? errorResponse(status, { message: "busy" }) : okResponse([]);
      }
    });
    await api.requestWithModelRotation(["k1", "k2"], {}, ["a", "b"]);
    assert.equal(new Set(calls).size, 2);
  });
}

test("model bị treo thì đổi sang model khác ngay trong vòng", async () => {
  const api = load({
    fetch: (url, options) => (modelOf(url) === "slow"
      ? new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))
      : Promise.resolve(okResponse([])))
  });
  const { model } = await api.requestWithModelRotation(["k1"], {}, ["slow", "fast"], { firstResponseTimeoutMs: 20 });
  assert.equal(model, "fast");
});

test("model vừa quá tải được xếp xuống cuối ở lần gọi sau", async () => {
  const models = [];
  const api = load({
    fetch: async (url) => {
      models.push(modelOf(url));
      return modelOf(url) === "busy" ? errorResponse(503, { message: "busy" }) : okResponse([]);
    }
  });
  await api.requestWithModelRotation(["k1", "k2", "k3"], {}, ["busy", "free"]);
  await api.requestWithModelRotation(["k1", "k2", "k3"], {}, ["busy", "free"]);
  assert.ok(models.filter((model) => model === "busy").length <= 1, models.join());
});

test("bình luận đi theo ngôn ngữ của video", async () => {
  const api = load({ keys: ["k1"], fetch: async () => okResponse(LINES.map((line) => item(`${line} nhé bạn ơi`))) });
  const wrong = await api.send("GENERATE_COMMENTS", { title: "Title", evidence: evidence({ language: "English" }) });
  assert.equal(wrong.retryReason, "invalid_output");
  assert.equal(wrong.partial.length, 0);
  const prompt = promptOf(api.buildCommentRequest({ title: "T", evidence: evidence({ language: "Japanese" }) }, { outputLanguage: "auto", tone: "" }));
  assert.match(prompt, /every comment in Japanese/);
});

test("model chậm thì gọi song song model khác và hủy cái chậm", async () => {
  let aborted = false;
  const api = load({
    fetch: (url, options) => (modelOf(url) === "slow"
      ? new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); }))
      : Promise.resolve(okResponse([])))
  });
  const { model } = await api.requestWithModelRotation(["k1"], {}, ["slow", "fast"], { hedgeDelayMs: 20 });
  assert.equal(model, "fast");
  assert.equal(aborted, true);
});

test("404 chỉ loại model đó, không loại key", async () => {
  const models = [];
  const api = load({
    fetch: async (url) => {
      models.push(modelOf(url));
      return modelOf(url) === "a" ? errorResponse(404, { status: "NOT_FOUND", message: "model is not found" }) : okResponse([]);
    }
  });
  await api.requestWithModelRotation(["k1"], {}, ["a", "b"]);
  await api.requestWithModelRotation(["k1"], {}, ["a", "b"]);
  assert.deepEqual(models, ["a", "b", "b"]);
});

test("mọi key bị chặn vĩnh viễn thì dừng và báo cách sửa, kể cả ở vòng sau", async () => {
  const api = load({
    fetch: async () => errorResponse(403, { status: "PERMISSION_DENIED", message: "blocked", details: [{ reason: "API_KEY_SERVICE_BLOCKED" }] })
  });
  for (let round = 0; round < 2; round += 1) {
    await assert.rejects(api.requestWithModelRotation(["k1", "k2"], {}, ["a"]), (error) => {
      assert.equal(error.keyFailures.length, 2);
      assert.equal(api.createRetryDirective(error), null);
      assert.match(api.toUserMessage(error), /API_KEY_SERVICE_BLOCKED/);
      return true;
    });
  }
});

test("một key hỏng không chặn key còn hết quota tạm thời", async () => {
  const api = load({
    fetch: async (_url, options) => (options.headers["x-goog-api-key"] === "bad"
      ? errorResponse(400, { message: "API key not valid.", details: [{ reason: "API_KEY_INVALID" }] })
      : errorResponse(429, { status: "RESOURCE_EXHAUSTED", message: "quota" }))
  });
  await assert.rejects(api.requestWithModelRotation(["bad", "good"], {}, ["a"]), (error) => {
    assert.equal(api.createRetryDirective(error).reason, "quota");
    return true;
  });
});

test("lỗi mạng thử lại bằng cách gửi key qua URL", async () => {
  const urls = [];
  const api = load({
    fetch: async (url) => {
      urls.push(url);
      if (urls.length === 1) throw new TypeError("Failed to fetch");
      return okResponse([]);
    }
  });
  await api.requestWithModelRotation(["k1"], {}, ["a"]);
  assert.doesNotMatch(urls[0], /key=/);
  assert.match(urls[1], /&key=k1$/);
});

test("stream: ghép các mảnh, bỏ phần suy nghĩ, báo lỗi giữa chừng", () => {
  const api = load();
  const line = (value) => `data: ${JSON.stringify(value)}\n\n`;
  const merged = api.mergeStream(
    line({ candidates: [{ content: { parts: [{ text: "nghĩ", thought: true }, { text: "A" }] } }] })
    + line({ candidates: [{ content: { parts: [{ text: "B" }] }, finishReason: "STOP" }] })
  );
  assert.equal(merged.candidates[0].content.parts.map((part) => part.text).join(""), "AB");
  assert.throws(() => api.mergeStream(line({ error: { code: 503, status: "UNAVAILABLE", message: "busy" } })),
    (error) => api.createRetryDirective(error).reason === "overloaded");
});

test("nội dung bị chặn thì dừng, kết quả rỗng hoặc bị cắt thì thử lại", () => {
  const api = load();
  const retry = (finishReason) => api.createRetryDirective(api.createEmptyOutputError({ candidates: [{ finishReason }] }));
  assert.equal(retry("SAFETY"), null);
  assert.equal(retry("MAX_TOKENS").reason, "invalid_output");
});
