type Point = readonly [number, number];
type Pose = { name: string; description: string; fingers: string; mark?: Point };

// Schematic indexed fingers: thumb, index, middle, ring, pinky.
const poses: Pose[] = [
  { name: '掌心移动', description: '右掌控制瞄准', fingers: '11111', mark: [62,52] },
  { name: '拇指与中指捏合', description: '右手射击，松开复位', fingers: '21200', mark: [58,31] },
  { name: '竖起拇指', description: '左手换弹', fingers: '10000' },
  { name: '握拳', description: '左手持续开镜，松开退出', fingers: '00000' },
  { name: 'V 字', description: '左手切换设备', fingers: '01100' },
  { name: 'OK 手势', description: '左手检视设备', fingers: '22111', mark: [53,28] },
];

const base: Point[] = [[50,55],[56,45],[62,42],[68,44],[73,48]];
const extended: Point[] = [[34,32],[50,18],[61,11],[72,18],[84,33]];
const tucked: Point[] = [[61,57],[55,54],[61,51],[67,53],[72,56]];
const joints = (from: Point, to: Point): Point => [(from[0]+to[0])/2, (from[1]+to[1])/2-1];

export function drawGuide(host: HTMLElement) {
  for (const pose of poses) {
    const plate = document.createElement('div');
    plate.className = 'pose';
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 150;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(2,2);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.fillStyle = '#354a3f';
      ctx.strokeStyle = '#89a696';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(54,69);
      ctx.lineTo(48,58);
      for (const point of base) ctx.lineTo(...point);
      ctx.lineTo(76,59);
      ctx.lineTo(69,69);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      base.forEach((point, index) => {
        const segment = pose.fingers[index];
        const end = segment === '2' ? pose.mark! : segment === '1' ? extended[index] : tucked[index];
        const middle = segment === '2' ? (index === 0 ? [46,40] : [end[0]+6,end[1]-8]) as Point : joints(point, end);
        ctx.strokeStyle = segment === '2' ? '#ffcf87' : segment === '1' ? '#c1dbcd' : '#839e90';
        ctx.lineWidth = index === 0 ? 4.1 : 3.6;
        ctx.beginPath();
        ctx.moveTo(...point);
        ctx.lineTo(...middle);
        ctx.lineTo(...end);
        ctx.stroke();
      });
      if (pose.mark) {
        ctx.beginPath();
        ctx.strokeStyle = '#ffc26b';
        ctx.lineWidth = 1;
        ctx.arc(...pose.mark, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const title = document.createElement('strong');
    title.textContent = pose.name;
    const text = document.createElement('small');
    text.textContent = pose.description;
    plate.append(canvas, title, text);
    host.append(plate);
  }
}
