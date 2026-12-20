# SpineGuard Calis — Kiểm tra form L4-L5/L5-S1 bằng Camera AI

Web app tĩnh chạy 100% trên trình duyệt (MediaPipe Pose Landmarker), không cần server/backend, không tải video lên mạng.

## Tính năng chính
- **Bộ lọc `Không dụng cụ`:** 1 bấm ẩn các bài cần xà đơn (`Chin-up`, `Dead Hang`) để tập tay không mọi lúc mọi nơi.
- **9 bài AI Camera chuyên sâu:**
  - `Push-up` (góc ngang 90°): phát hiện võng lưng dưới (`< -12°`) & chổng mông (`> 16°`), đếm rep chuẩn/lỗi.
  - `Squat tay không` (góc ngang 90°): giới hạn an toàn ngang song song, báo lỗi đổ lưng quá gắt (`> 35°`) và xuống quá sâu dễ cụp lưng (`< 65°`).
  - `Wall Sit` (góc ngang 90°): đếm giờ tự động khi tựa lưng thẳng (`<= 15°`) và gối trong khoảng `75°–110°`.
  - `Plank` (góc ngang 90°): tự động dừng đồng hồ khi võng lưng hoặc nhô mông (hỗ trợ cả Plank gối).
  - `Side Plank` (chính diện trước/sau): bài McGill Big 3 ổn định cột sống ngang, bắt lỗi sệ hông (`< -10°`) và đẩy hông quá cao (`> 16°`), hỗ trợ cả Plank nghiêng gối.
  - `Split Squat / Reverse Lunge` (góc ngang 90°): phát hiện đổ thân người về trước (`> 18°`).
  - `Glute Bridge` (góc ngang 90°): cảnh báo ưỡn lưng quá đường thẳng vai–hông–gối (`> +8°`).
  - `Bird-Dog` (góc ngang 90°): cảnh báo đá chân quá cao gây võng thắt lưng (`> +12°`).
  - `Chin-up` (góc ngang 90°, cần xà): phát hiện vung chân/kipping và rụt vai sát tai (bảo vệ cổ tránh tê tay trái).
- **5 bài Timer phục hồi** (dễ nhiễu nếu dùng camera 2D): `McGill Curl-Up`, `Dead Bug`, `Prone Y-T-W (không tạ)`, `Dead Hang` (cần xà), `90-90 Giải áp thắt lưng`.
- **2 chế độ kiểm tra**: Live Camera (cảnh báo tiếng bíp + giọng nói tiếng Việt) và Upload Video (tua chậm `0.25x / 0.5x / 1x` + timeline nhảy thẳng tới giây sai).
- **MediaPipe chạy cục bộ:** bộ WASM và model `pose_landmarker_lite.task` đã được đóng gói sẵn trong `public/mediapipe/` để không bị chặn bởi trình chặn quảng cáo / CDN chậm.
- **Lưu trữ cục bộ**: lưu lịch sử vào `localStorage`, hỗ trợ Export/Import JSON.

## Chạy cục bộ trên máy tính
```bash
npm install
npm run dev
```
Mở `http://localhost:5173` trên Chrome/Brave/Safari.

## Chạy test & build sản phẩm
```bash
npm test
npm run typecheck
npm run build
```

## Deploy miễn phí lên HTTPS để dùng camera trên điện thoại
Trình duyệt điện thoại (iOS Safari / Android Chrome) chặn quyền camera trên `http://` mạng LAN. Đưa thư mục này lên HTTPS theo 1 trong 3 cách:

### 1. Vercel (nhanh nhất, đã có sẵn `vercel.json`)
```bash
npx vercel
```
Hoặc push repo lên GitHub rồi import vào [vercel.com](https://vercel.com) (Framework preset: **Vite**).

### 2. Cloudflare Pages
- Tạo project mới trên Cloudflare Pages kết nối GitHub repo.
- Build command: `npm run build`
- Build output directory: `dist`

### 3. GitHub Pages
- Dự án đã cấu hình sẵn `base: './'` trong `vite.config.ts`.
- Build thư mục `dist/` và deploy bằng GitHub Actions hoặc `gh-pages`.

## Cách thêm bài tập mới (mở rộng dạng plugin)
1. Tạo file phân tích mới tại `src/exercises/analyzers/<ten-bai>.ts` export hàm `create<TenBai>Analyzer(): ExerciseAnalyzer`.
2. Khai báo thêm object `ExerciseDefinition` (kèm `equipment: 'bodyweight' | 'bar'`) vào mảng `AI_EXERCISES` (hoặc `TIMER_EXERCISES`) trong `src/exercises/registry.ts`.
3. Toàn bộ giao diện chọn bài, bộ lọc, camera, video review, âm thanh và lịch sử sẽ tự động nhận bài mới.
