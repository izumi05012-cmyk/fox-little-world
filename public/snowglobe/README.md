# 长白山水晶球

从仓库根目录运行 `python3 -m http.server 8000`，用浏览器打开 `http://localhost:8000/snowglobe/preview.html`。预览自带 Three.js r128、GLTFLoader 和 OrbitControls，拖动可旋转，双指可缩放。手机动作传感器需要浏览器支持和安全上下文（HTTPS 或 localhost），页面也提供「摇下雪」按钮。

## 零件

所有 GLB 均自带所需材质与纹理。Y 轴向上，小屋的门、门牌的字与底座的刻字都朝 +Z。以雪盘底面为 y=0，玻璃球球心 y=1.35，半径 2.25。

| 文件 | 摆放及控制 |
| --- | --- |
| `snowfield.glb` | 雪地圆盘半径 1.8，原始中心雪面 y=0.16，后山在 −Z 一侧。 |
| `pine-tall.glb`、`pine-mid.glb`、`pine-small.glb` | 三种独立树形，高约 1.5、1.1、0.8。树根贴地。 |
| `snowman.glb` | 蓝条纹围巾、木枝手和胡萝卜鼻，高约 0.67。 |
| `lamp.glb` | 灯罩是独立的 `bulb` 网格，可用 `getObjectByName('bulb')` 取材质并切换发光。 |
| `sign.glb` | 中文木门牌，字面已嵌入纹理。 |
| `glass.glb`、`base.glb` | 玻璃与刻有「12·03」的木座共用原点。玻璃用透明材质与曲面高光。 |
| `house-lite.glb` | 原小屋由 499,622 减至 50,000 个三角面，文件 3,525,584 字节，内嵌三张 PBR 纹理。暖窗在正立面左侧，门在右侧，烟囱在左上方。 |

原屋来自仓库默认分支 `codex/cottage-assets-v3` 的 `3d/d821c953226ddce7fdd43a087b18fb46.glb`。组合预览里的摆位、视角与照明集中在 `preview.js`。

## 接入摇雪

```js
import { createSnow } from './snow.js';
import { bindShake } from './shake.js';

const snow = createSnow(scene, 2.25);
const motion = bindShake(sensorButton, () => snow.shake());
manualButton.addEventListener('click', () => snow.shake());

// 每帧传入相隔的秒数
snow.update(dt);

// 离开场景时
motion.dispose();
snow.dispose();
```

默认使用页面上的 `THREE`。通过 ES 模块导入 Three.js 时，可在第三个参数传 `{ THREE, centerY, floorY }`。对场景传入球心高度，对已经移到球心的分组传 `centerY: 0`；`floorY` 是世界坐标中的雪面高度。

## 验证

`node snowglobe/tests/snow.mjs` 检查雪花运动、边界、传感器许可和连续摇晃去重。装有 Playwright 和 Chromium 时，`node snowglobe/tests/preview.cjs` 检查手机与桌面加载、旋转、灯光和摇雪，并输出截图到 `snowglobe/previews/`。
