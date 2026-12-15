# 哈哈简谱色彩系统

白色谱纸铺在冷灰页面上。鲜亮蓝用于主要操作，浅蓝用于当前音符，亮蓝用于节拍和进度。猫眼黄与沙金色点缀曲库推荐、品牌图形和分享作品。[交互配色演示](brand-palette.html)

> 2026-12-14 蓝色修订：主按钮、链接和焦点改用 Electric Azure `#285FFC`（`40, 95, 252`），悬停 `#1E56EB`、按下 `#1741C4`。练习次数、双栏焦点小灯、播放按钮和节拍器速度共用这组语义色；Bright Greek 与 Saturated Sky 作为原始色板保留。
>
> 2026-12-14 暖色修订：全局珊瑚/橙色强调改用小猫眼睛的 Cat Eye Yellow `#FFDA5B`（`255, 218, 91`），柔和底使用 `#FFF8DB`。原 Coral、Orange 作为原始色板保留；黄色上使用深色文字。

## 色板

| 颜色 | RGB | 主要用途 |
| --- | --- | --- |
| Golden Sand | `236, 204, 104` | 录音完成的庆祝点缀 |
| Coral | `255, 127, 80` | 原始色板（被猫眼黄替换） |
| Wild Watermelon | `255, 107, 129` | 录音中的停止按钮 |
| Peace | `164, 176, 190` | 深色控件边界 |
| Grisaille | `87, 96, 111` | 辅助文字、已播放音符 |
| Orange | `255, 165, 2` | 原始色板（被猫眼黄替换） |
| Cat Eye Yellow | `255, 218, 91` | 品牌强调、播放倒数、提醒标记 |
| Bruschetta Tomato | `255, 99, 72` | 图片导入错误提示边框 |
| Watermelon | `255, 71, 87` | 录音状态圆点 |
| Bay Wharf | `116, 125, 140` | 控件边界、小节线 |
| Prestige Blue | `47, 53, 66` | 正文、谱字、深色面板 |
| Lime Soap | `123, 237, 159` | 完成提示底色 |
| French Sky Blue | `112, 161, 255` | 当前音符、深色控件焦点 |
| Saturated Sky | `83, 82, 237` | 原始主按钮悬停（色板保留） |
| White | `255, 255, 255` | 谱纸、卡片、弹窗、主按钮文字 |
| City Lights | `223, 228, 234` | 分隔线 |
| UFO Green | `46, 213, 115` | 成功状态标记 |
| Clear Chill | `30, 144, 255` | 播放进度、节拍 |
| Bright Greek | `55, 66, 250` | 原始主蓝（色板保留） |
| Anti-Flash White | `241, 242, 246` | 页面底色、深色控件文字 |
| Twinkle Blue | `206, 214, 224` | 深色控件的辅助文字 |

## 使用方式

- 在[共享颜色入口](../packages/score-view/src/colors.css)管理 `--hh-rgb-palette-*` 原色与面向组件的语义色。普通 CSS 引用 `--hh-*`，透明度使用 `rgba(var(--hh-rgb-*), 透明度)`。Web 的 Tailwind 入口映射 `text-ink`、`bg-canvas` 和 `bg-score-paper` 等现有类。
- 主按钮、辅助按钮、选中控件、轻量按钮与危险操作使用公共控件样式。当前小节、浅色反馈底和状态文字使用满足对比度的派生色。
- 当前音符有深蓝轮廓，循环用长虚线，源码选区用短虚线。录音回看用虚线表示目标音高、实线表示实测音高。局部深色控件与其弹出菜单使用 `dark-*` 和 `on-dark`。
- 分享卡从主题读取实际颜色，再写入 Canvas 和独立 SVG。箫与口琴的录音海报在预览和 PNG 中使用原版 JPG 与各自的字色、图表和排版。编辑器语法、乐器吹吸和识谱诊断图形按各自的标记语义和图例用色。

## 对比度参考

| 前景 / 背景 | 对比度 |
| --- | ---: |
| White / Electric Azure | 5.08:1 |
| White / 主按钮悬停、按下 | 5.86:1、8.11:1 |
| Electric Azure / 浅蓝选中底 | 4.52:1 |
| Prestige Blue / French Sky Blue | 4.82:1 |
| Prestige Blue / Cat Eye Yellow、Golden Sand | 9.03:1、7.84:1 |
| White / Cat Eye Yellow | 1.36:1（不使用白字） |
| Grisaille / Anti-Flash White | 5.67:1 |
| 深绿文字 / 成功底色 | 6.15:1 |
| 深红文字 / 错误底色 | 6.06:1 |
| Clear Chill / White | 3.24:1 |
