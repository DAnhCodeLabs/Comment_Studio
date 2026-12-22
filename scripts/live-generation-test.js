// Gọi Gemini thật với key trong config.js.
// node scripts/live-generation-test.js [tên mẫu...] [--show]
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const context = {
  console, fetch, AbortController, setTimeout, clearTimeout,
  importScripts() {},
  chrome: {
    runtime: { onMessage: { addListener() {} } },
    storage: { local: { get: async (defaults) => defaults, set: async () => {} } }
  }
};
context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, "config.js"), "utf8"), context);
vm.runInContext(`${fs.readFileSync(path.join(root, "background.js"), "utf8")}
globalThis.api = { analyzeVideo, generateComments, isRetryableGenerationError };`, context);

const SAMPLES = {
  drama: {
    title: "Her husband demanded a divorce before learning who owned the company",
    transcript: "Daniel demanded a divorce at the family dinner and mocked Eleanor for having no career. His mother laughed and told her to leave quietly. Eleanor signed the papers, then revealed that she had founded the company employing Daniel and had kept her identity private. Daniel apologized only after realizing his job was at risk, but Eleanor refused to take him back."
  },
  cooking: {
    title: "Cách nấu phở bò tại nhà nước trong veo",
    description: "Hướng dẫn nấu phở bò tại nhà với xương ống ninh 6 tiếng, gừng và hành nướng, quế hồi rang thơm. Mẹo để nước dùng trong: chần xương trước, vớt bọt liên tục và không đậy nắp khi ninh. 00:00 Chuẩn bị 02:10 Chần xương 05:30 Nướng gừng hành 09:00 Nêm nếm. Đăng ký kênh nhé! #phobo"
  },
  music: {
    title: "3 Hours of Rain on a Tin Roof - Soft Piano for Sleep",
    description: "Soft piano recorded over real rain falling on a tin roof. No talking, no ads in the middle. The screen fades to black after 10 minutes so your room stays dark."
  },
  review: {
    title: "Đừng mua điện thoại này trước khi xem video",
    description: "Đánh giá sau 21 ngày dùng làm máy chính. Máy tự mua, không quảng cáo. 00:00 Điểm dở 03:20 Pin 06:45 Chơi game 09:10 Nên mua không",
    transcript: "Máy này giá tám triệu chín, mình xài làm máy chính đúng hai mươi mốt ngày rồi mới quay. Loa ngoài một bên, xem phim cầm ngang là bịt mất tiếng. Nó cài sẵn mười bốn cái app rác, có hai cái không xóa được. Giờ cái được. Pin sáu nghìn, mình dùng hai ngày thật. Chơi game nửa tiếng đầu ngon, sau đó nóng ở gần camera, tụt khung hình thấy rõ. Nếu mua cho ba mẹ hoặc chạy xe công nghệ thì mua, còn chụp hình đi chơi nhiều thì thêm một triệu rưỡi lấy con kia. Xem xong mình bán lại, lỗ một triệu hai."
  },
  memorial: {
    title: "Tạm biệt thầy Hòa, người lái đò cả đời",
    transcript: "Hôm nay cả làng tiễn thầy Hòa, người đã dạy học ở trường làng suốt bốn mươi năm. Học trò cũ từ nhiều tỉnh về đứng kín sân trường. Một chị kể ngày xưa thầy đạp xe mang sách tới tận nhà cho những bạn phải nghỉ học đi làm đồng. Trống trường được đánh ba hồi lần cuối để chào thầy."
  },
  gaming: {
    title: "I beat the final boss with a dance pad",
    transcript: "Okay so this is attempt two hundred and twelve. The pad keeps missing my left foot, so I taped a coin under the arrow. Phase two, he does the spin, I roll late, no no no, okay we're alive with one hit left. I jump, I heavy attack, and he's down! He's down! My downstairs neighbor is going to hate me."
  }
};

const show = process.argv.includes("--show");
const names = process.argv.slice(2).filter((name) => SAMPLES[name]);

async function untilDone(run, log) {
  for (let round = 0; round < 5; round += 1) {
    try {
      return { rounds: round + 1, ...(await run(round)) };
    } catch (error) {
      if (!context.api.isRetryableGenerationError(error)) throw error;
      log(`  vòng ${round + 1}: ${error.code || error.message.slice(0, 100)}`);
    }
  }
  throw new Error("Chưa có kết quả sau 5 vòng.");
}

async function runSample(name) {
    const lines = [];
    const log = (line) => lines.push(line);
    const sample = SAMPLES[name];
    const startedAt = Date.now();
    log(`\n== ${name}`);
    const { evidence, ...analysis } = await untilDone((round) => context.api.analyzeVideo({ ...sample, round }), log);
    const { comments, ...main } = await untilDone((round) => context.api.generateComments({ title: sample.title, evidence, round }), log);
    log(`  ${analysis.model} (${analysis.rounds} vòng) → ${main.model} (${main.rounds} vòng) · ${comments.length} bình luận · ${((Date.now() - startedAt) / 1000).toFixed(1)}s · ${evidence.contentType}`);
    if (show) comments.forEach((item) => log(`  [${item.intent}] ${item.comment}\n      ↳ ${item.translation}`));
    console.log(lines.join("\n"));
}

Promise.all((names.length ? names : Object.keys(SAMPLES)).map(runSample)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
