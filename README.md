# YouTube Human Comment Assistant (Comment Studio)

Extension Chrome Manifest V3 tạo 5 bình luận tự nhiên cho một video YouTube, luôn kèm bản dịch Việt hoặc Anh. Extension không tự đăng bình luận.

## Cài đặt

1. Tải code về (**Code → Download ZIP**) và giải nén.
2. Mở `chrome://extensions`, bật **Developer mode**.
3. Chọn **Load unpacked** và trỏ tới thư mục vừa giải nén. Nếu đã cài bản cũ, bấm **Reload** rồi tải lại trang YouTube.
4. Bấm icon extension, dán **Gemini API key** rồi bấm **Thêm key**. Chưa có key thì bấm **Lấy key miễn phí**.

Nhập được tối đa 10 key, mỗi dòng một key. Key lưu trong bộ nhớ của extension trên máy đó và chỉ gửi tới Google.

Cách khác cho team: chép `config.example.js` thành `config.js` rồi điền key. File này là tùy chọn và không được đưa lên git.

## Sử dụng

1. Trên YouTube, bấm **nút tròn màu xanh**. Có thể kéo nút sang chỗ khác, vị trí được ghi nhớ.
2. Dán tiêu đề video.
3. Dán **Transcript** hoặc **Mô tả**. Chỉ cần một trong hai; có cả hai thì extension dùng cả hai.
4. Bấm **Tạo bình luận**. Có thể thu nhỏ cửa sổ trong lúc chờ; nút tròn hiện dấu tích khi xong.

- **Điền vào YouTube**: đưa câu vào ô bình luận của video, bạn tự kiểm tra và bấm đăng.
- **Tạo lại**: viết bộ câu mới, không phân tích lại video.
- Chuyển sang video khác thì nội dung cũ được xóa.

| Dữ liệu | Giới hạn |
|---|---|
| Tiêu đề | 3–500 ký tự |
| Transcript | 40–150.000 ký tự |
| Mô tả | 20–10.000 ký tự |

## Giọng văn

- Không có một kiểu viết cố định. Gemini xác định loại video và không khí bình luận (nhạc, nấu ăn, game, tin tức, tưởng niệm...) rồi viết theo đó.
- Với mỗi câu, Gemini hình dung một người xem cụ thể và ý họ chợt nghĩ, rồi mới viết thứ họ sẽ gõ.
- Bước đọc soát loại câu sai với video hoặc tự bịa trải nghiệm cá nhân, và chấm độ giống người thật để chọn.
- Popup có ô **Gợi ý giọng văn**. Để trống thì giọng tự thay đổi theo từng video.
- Khi chỉ có mô tả, prompt yêu cầu không nhận là đã xem một cảnh cụ thể.

## Cách hoạt động

`Tiêu đề + transcript/mô tả` → phân tích thành Evidence Pack (kèm lời nói nguyên văn và ẩn ý) → viết 10 bình luận → đọc soát → chọn 5 câu → hiển thị.

**Chạy đến khi có kết quả.** Hết quota, quá tải, mất mạng hay thiếu câu đều được thử lại, không giới hạn số lần:

- Xoay mọi tổ hợp key × model. Vòng sau bắt đầu bằng model khác.
- Quá 8 giây chưa xong thì gọi thêm model khác song song, lấy kết quả về trước.
- Model vừa quá tải và key vừa hết quota được xếp xuống cuối trong 2 phút.
- Câu đã đạt được giữ lại, vòng sau chỉ viết phần thiếu.
- Giữa các vòng lỗi có nghỉ 1–10 giây để quota kịp hồi.

Chỉ dừng khi bấm **Dừng**, đổi video, hoặc gặp lỗi không thể tự hết: mọi key đều sai hay bị chặn, hoặc Gemini từ chối nội dung vì chính sách an toàn.

## Cấu trúc

- `background.js`: prompt, gọi Gemini, xoay key/model, lọc và chọn kết quả.
- `content.js`, `content.css`: nút nổi và cửa sổ trên YouTube.
- `popup.*`: cài đặt ngôn ngữ, giọng văn, kiểm tra kết nối.
- `scripts/ui-batch-preview.html`: xem giao diện với dữ liệu giả (mở qua một HTTP server cục bộ).

## Kiểm tra

```powershell
node --test tests/background.test.js
```

```powershell
node scripts/live-generation-test.js drama cooking --show
```

Lệnh thứ hai gọi Gemini thật và tốn quota. Các mẫu có sẵn: `drama`, `cooking`, `music`, `review`, `memorial`, `gaming`.
