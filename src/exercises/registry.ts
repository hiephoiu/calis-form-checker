import { createBirdDogAnalyzer } from './analyzers/birdDog';
import { createChinupAnalyzer } from './analyzers/chinup';
import { createGluteBridgeAnalyzer } from './analyzers/gluteBridge';
import { createPlankAnalyzer } from './analyzers/plank';
import { createPushupAnalyzer } from './analyzers/pushup';
import { createSidePlankAnalyzer } from './analyzers/sidePlank';
import { createSplitSquatAnalyzer } from './analyzers/splitSquat';
import { createSquatAnalyzer } from './analyzers/squat';
import { createWallSitAnalyzer } from './analyzers/wallSit';
import { TIMER_EXERCISES } from './timerExercises';
import type { ExerciseDefinition } from './types';

export { TIMER_EXERCISES };

/**
 * EXTENDING WITH NEW EXERCISES:
 * 1. Create a new analyzer file under `src/exercises/analyzers/<name>.ts`
 *    exporting `create<Name>Analyzer(): ExerciseAnalyzer`.
 * 2. Append an `ExerciseDefinition` object to `AI_EXERCISES` (or `TIMER_EXERCISES`)
 *    below. The UI selector, camera/video review, audio alerts, and history
 *    tracking automatically pick it up from `EXERCISE_REGISTRY`.
 */
export const AI_EXERCISES: ExerciseDefinition[] = [
  {
    id: 'pushup',
    name: 'Hít đất chuẩn (Push-up)',
    englishName: 'Push-up',
    category: 'push',
    equipment: 'bodyweight',
    mode: 'ai-camera',
    cameraAngle: 'Góc ngang 90°, cách 1–1.5m (Vai–Hông–Gối)',
    l4l5Warning: 'Khóa mông + bụng như tấm ván. Đừng để võng thắt lưng khi mệt.',
    defaultSets: 4,
    defaultTarget: 10,
    targetUnit: 'reps',
    cues: [
      'Đặt điện thoại ngang hông, quay góc nghiêng 90° thấy đủ từ vai đến cổ chân.',
      'Siết chặt mông và bụng trước khi hạ ngực xuống.',
      'Dừng hiệp ngay nếu không giữ được lưng thẳng.',
    ],
    avoid: ['Võng thắt lưng (< -12°)', 'Chổng mông quá cao (> 16°)'],
    createAnalyzer: createPushupAnalyzer,
  },
  {
    id: 'squat',
    name: 'Squat tay không (Bodyweight Squat)',
    englishName: 'Squat',
    category: 'legs',
    equipment: 'bodyweight',
    mode: 'ai-camera',
    cameraAngle: 'Góc ngang 90°, cách 1–1.5m (Vai–Hông–Gối)',
    l4l5Warning: 'Chỉ xuống ngang song song (gối ~85–100°), tránh ngồi quá sâu gây cụp lưng L4-L5.',
    defaultSets: 3,
    defaultTarget: 15,
    targetUnit: 'reps',
    cues: [
      'Đứng nghiêng 90° cách camera 2–2.5m, chân rộng hơn vai một chút.',
      'Mở ngực, siết nhẹ bụng trước khi hạ hông ra sau.',
      'Đẩy gót chân đứng lên, không khóa giật gối quá mạnh.',
    ],
    avoid: ['Đổ lưng về trước quá 35°', 'Ngồi quá sâu (< 65°) dễ cụp xương chậu (butt wink)'],
    createAnalyzer: createSquatAnalyzer,
  },
  {
    id: 'wall-sit',
    name: 'Ngồi tựa tường (Wall Sit)',
    englishName: 'Wall Sit',
    category: 'legs',
    equipment: 'bodyweight',
    mode: 'ai-camera',
    cameraAngle: 'Góc ngang 90°, cách 1–1.5m sát tường',
    l4l5Warning: 'Áp sát toàn bộ lưng vào tường để giảm tải lực cắt lên đĩa đệm L4-L5.',
    defaultSets: 3,
    defaultTarget: 35,
    targetUnit: 'seconds',
    cues: [
      'Tựa lưng phẳng vào tường, bước chân ra trước ~2 bàn chân.',
      'Trượt hông xuống sao cho góc gối gần 90° (đồng hồ tự chạy từ 75°–110°).',
      'Hít thở đều, không đặt hai tay tì đè xuống đùi.',
    ],
    avoid: ['Lưng rời tường / đổ người (> 15°)', 'Hông quá cao (> 110°) hoặc quá thấp (< 75°)'],
    createAnalyzer: createWallSitAnalyzer,
  },
  {
    id: 'plank',
    name: 'Plank chuẩn',
    englishName: 'Plank',
    category: 'core',
    equipment: 'bodyweight',
    mode: 'ai-camera',
    cameraAngle: 'Góc ngang 90°, cách 1–1.5m ngang thảm',
    l4l5Warning: 'Đồng hồ giữ giờ sẽ TỰ DỪNG nếu bạn võng lưng hoặc chổng mông.',
    defaultSets: 3,
    defaultTarget: 30,
    targetUnit: 'seconds',
    cues: [
      'Có thể chống gối nếu thấy thắt lưng bắt đầu run hoặc võng.',
      'Mắt nhìn xuống thảm giữa hai tay, giữ cổ thẳng hàng lưng.',
      'Hít thở ngắn đều, giữ siết mông và bụng suốt hiệp.',
    ],
    avoid: ['Võng thắt lưng (< -12°)', 'Mông nhô quá cao (> 15°)'],
    createAnalyzer: createPlankAnalyzer,
  },
  {
    id: 'side-plank',
    name: 'Plank nghiêng (Side Plank)',
    englishName: 'Side Plank',
    category: 'core',
    equipment: 'bodyweight',
    mode: 'ai-camera',
    cameraAngle: 'Chính diện trước/sau, cách 1–1.5m',
    l4l5Warning: 'Bài trụ cột trong McGill Big 3 giúp ổn định cột sống hai bên mà không gây gập lưng.',
    defaultSets: 2,
    defaultTarget: 25,
    targetUnit: 'seconds',
    cues: [
      'Đặt camera chính diện để thấy toàn bộ đường thẳng đầu – vai – hông – chân.',
      'Có thể co gối (Plank nghiêng gối) nếu cảm thấy nặng hoặc hông bị sệ.',
      'Đổi đều cả hai bên trái và phải mỗi hiệp.',
    ],
    avoid: ['Sệ hông xuống sàn (< -10°)', 'Đẩy hông cong quá cao (> 16°)'],
    createAnalyzer: createSidePlankAnalyzer,
  },
  {
    id: 'split-squat',
    name: 'Split Squat / Reverse Lunge',
    englishName: 'Split Squat',
    category: 'legs',
    equipment: 'bodyweight',
    mode: 'ai-camera',
    cameraAngle: 'Góc ngang 90°, cách 1–1.5m (Vai–Hông–Gối)',
    l4l5Warning: 'Giữ thân người thẳng đứng để tránh lực cắt chèn vào đĩa đệm L4-L5.',
    defaultSets: 3,
    defaultTarget: 10,
    targetUnit: 'reps',
    cues: [
      'Đứng nghiêng 90° cách camera 2–2.5m để thấy đủ vai, hông, gối, cổ chân.',
      'Hạ gối sau thẳng xuống gần sàn, ngực mở tự nhiên.',
      'Có thể cầm tạ 3kg mỗi bên khi tập ở quê.',
    ],
    avoid: ['Đổ thân người về trước quá 18°', 'Gập lưng dưới khi mỏi chân'],
    createAnalyzer: createSplitSquatAnalyzer,
  },
  {
    id: 'glute-bridge',
    name: 'Cầu mông (Glute Bridge)',
    englishName: 'Glute Bridge',
    category: 'legs',
    equipment: 'bodyweight',
    mode: 'ai-camera',
    cameraAngle: 'Góc ngang 90°, cách 1–1.5m ngang thảm',
    l4l5Warning: 'Nâng hông vừa thẳng hàng vai–hông–gối, KHÔNG ưỡn bụng quá cao.',
    defaultSets: 3,
    defaultTarget: 15,
    targetUnit: 'reps',
    cues: [
      'Đẩy lực qua gót chân, siết mông giữ 2 giây ở đỉnh.',
      'Cơ mông khỏe sẽ gánh bớt áp lực cho đĩa đệm L4-L5.',
      'Có thể đặt thêm tạ 3kg lên hông nếu thấy nhẹ.',
    ],
    avoid: ['Ưỡn lưng quá đường thẳng vai–gối (> +8°)'],
    createAnalyzer: createGluteBridgeAnalyzer,
  },
  {
    id: 'bird-dog',
    name: 'Bird-Dog',
    englishName: 'Bird-Dog',
    category: 'core',
    equipment: 'bodyweight',
    mode: 'ai-camera',
    cameraAngle: 'Góc ngang 90°, cách 1–1.5m ngang thảm',
    l4l5Warning: 'Đá chân CHỈ ngang hông, đá cao sẽ làm võng thắt lưng ngay lập tức.',
    defaultSets: 2,
    defaultTarget: 20,
    targetUnit: 'seconds',
    cues: [
      'Chống 4 điểm vuông góc, giữ thắt lưng phẳng như mặt bàn.',
      'Duỗi chéo bên (tay phải – chân trái) chậm rãi và kiểm soát.',
      'Giữ 3–5 giây mỗi nhịp, không lắc hông sang hai bên.',
    ],
    avoid: ['Đá chân cao vượt đường thẳng lưng (> +12°)', 'Ngẩng đầu nhìn thẳng về trước'],
    createAnalyzer: createBirdDogAnalyzer,
  },
  {
    id: 'chinup',
    name: 'Chin-up (Ngửa lòng bàn tay)',
    englishName: 'Chin-up',
    category: 'pull',
    equipment: 'bar',
    mode: 'ai-camera',
    cameraAngle: 'Góc ngang 90°, thấy xà & đùi',
    l4l5Warning: 'Hạ vai xa tai để tránh chèn cổ gây tê tay trái; tuyệt đối không vung chân.',
    defaultSets: 4,
    defaultTarget: 4,
    targetUnit: 'reps',
    cues: [
      'Nắm ngửa lòng bàn tay rộng bằng vai, siết nhẹ mông và bụng khi treo.',
      'Chủ động kéo bả vai xuống xa tai trước khi gập khuỷu tay kéo lên.',
      'Hạ người chậm 2–3 giây để tăng cơ tay trước và kiểm soát lưng.',
    ],
    avoid: ['Vung chân / kipping (góc hông < 145°)', 'Rụt vai sát tai khi kéo'],
    createAnalyzer: createChinupAnalyzer,
  },
];

export const EXERCISE_REGISTRY: ExerciseDefinition[] = [...AI_EXERCISES, ...TIMER_EXERCISES];

export function getExerciseById(id: string): ExerciseDefinition {
  return EXERCISE_REGISTRY.find((ex) => ex.id === id) ?? EXERCISE_REGISTRY[0];
}
