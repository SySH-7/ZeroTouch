# ZeroTouch · 零触点

[English](README.md) | **简体中文**

ZeroTouch 是一款运行在浏览器中的非接触式射击靶场。使用普通摄像头和实时手部追踪，在工业训练场中体验街机或沉浸视角，也可以使用键鼠操作。

![ZeroTouch 主菜单](docs/screenshots/menu.jpg)

![ZeroTouch 自由靶场](docs/screenshots/arcade.jpg)

## 游戏操作

- **街机模式**：移动右手掌心控制准星。
- **沉浸模式**：移动右手掌心控制观察方向，准星固定在屏幕中央。
- 右手拇指与中指捏合射击，松开后可再次射击。
- 左手竖拇指换弹，持续握拳开镜，做 V 字手势切换设备，做 OK 手势检视设备。
- 在主菜单选择 **Connect camera** 并允许摄像头权限。将右手掌心放在舒适的中间位置，再点击 **Calibrate center** 进行校准。
- 界面默认使用英文。点击主菜单或设置中的 **简体中文** 即可切换语言。

自由靶场会记录射击次数、命中次数、命中率和连击。结束训练时可以查看本次统计，也可以在暂停菜单中重置统计。

## 键鼠操作

| 输入 | 操作 |
| --- | --- |
| 移动鼠标 | 瞄准或观察 |
| 鼠标左键 | 射击 |
| 鼠标右键 | 开镜 |
| R | 换弹 |
| Q | 切换设备 |
| F | 检视 |
| Esc | 暂停 |

## 本地运行

需要 Node.js 22.12 或更高版本以及 pnpm。首次运行会下载官方 MediaPipe 手部模型，并验证文件的 SHA-256 摘要。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

访问 http://127.0.0.1:4176/。摄像头需要在 localhost 或 HTTPS 环境下使用。手势追踪在浏览器本地运行，模型、WASM、字体和三维素材由站点自身提供。

```sh
pnpm check
node --test tests/gesture.test.ts
pnpm build
pnpm preview
```

## 当前版本

这是一个早期自由靶场原型，包含两种视角和两种虚构脉冲设备。摄像头追踪效果会受到光照、距离和设备性能影响。限时挑战、在线成绩和多人游戏尚未包含在此原型中。

项目使用 TypeScript、Vite、Three.js、MediaPipe 和 Web Audio。素材来源和许可信息见 [第三方说明](THIRD_PARTY_NOTICES.md)。
