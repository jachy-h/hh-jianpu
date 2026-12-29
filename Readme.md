# 🎵 哈哈简谱 (hh-jianpu)

**哈哈简谱（hh-jianpu，Add Seven - Numbered Musical Notation）** 是一个开源（AGPL-3.0-only）的网页端动态简谱工具：支持简谱文本编辑与实时排版、跟谱播放、慢放循环与移调，以及浏览器内图片识谱（OMR）；适用于音乐学习、课堂教学，以及口琴、竹笛、洞箫、笛子等乐器的跟谱练习，可在电脑、平板和手机浏览器中使用，无需安装。

- **在线使用 / 官网（Demo）**：<https://hh-jianpu.jinyu.cool/>
- **开源仓库**：<https://github.com/jachy-h/hh-jianpu>
- **许可**：AGPL-3.0-only

## English

**hh-jianpu (Add Seven - Numbered Musical Notation)** is an open-source (AGPL-3.0-only), browser-based dynamic jianpu (numbered musical notation) tool. It supports text-based jianpu editing with live layout, synchronized playback with note highlighting, slow practice, section looping, transposition, and in-browser optical music recognition (OMR) from jianpu images. It is designed for music learners, classroom teaching, and practice on instruments such as harmonica, bamboo flute (dizi), xiao, and tin whistle, and runs on desktop, tablet, and mobile browsers without installation.

- **Live demo / website**: <https://hh-jianpu.jinyu.cool/>
- **Source code**: <https://github.com/jachy-h/hh-jianpu>
- **License**: AGPL-3.0-only

**Core features**

- Text-to-score jianpu editor with live rendering: lyrics, upper/lower duet voices, time-signature changes, repeats, slurs, ornaments, and Chinese folk performance symbols.
- Synchronized playback with current note and measure highlighting, adjustable tempo, metronome, pre-count, and timbres; slow practice, section looping, transposition, and staff/jianpu comparison.
- In-browser OMR: paste or drop a jianpu screenshot, recognize it locally without uploading the image, preview the melody, then check and edit lyrics and notes.
- Instrument practice for harmonica, bamboo flute, xiao, and tin whistle with fingering diagrams and microphone pitch feedback, plus recording score and practice history.
- Practice card export (PNG, PDF, or A4 print), community score sharing, local browser storage, and local folder backup.
- Classroom pages and experimental labs for solfege, sight-singing, accompaniment, timbre preview, and score layout.

---

## ✨ 主要功能

- **简谱编辑与预览**：纯文本输入，实时渲染；支持歌词、上下双声部、变拍号、反复、圆滑线、装饰音、民乐演奏符号等写法，也支持五线谱与简谱对照。
- **跟谱播放**：播放时高亮当前音符与小节，可调整速度、节拍器、预备拍和音色。内置钢琴、口琴、C 调口琴、古典吉他、小提琴等音色，采样不可用时会自动回退到合成音。
- **练习工具**：慢速练习、选段循环、循环间歇、移调与指法查看、竹笛入门练习，以及口琴、洞箫、笛子的乐器跟谱。
- **录音评分与回看**：用麦克风录制演奏，按音准、完整度和演奏覆盖率给出评分，并回看音高偏差与历次练习记录。
- **我的谱子**：编辑内容自动保存到当前浏览器；支持导入、导出 JSON / JSONC 曲谱和旧版备份包，也可以将曲谱同步保存到本地文件夹。
- **分享与社区**：生成并下载练习卡（图片、PDF 或 A4 打印），把曲谱分享到社区，按标签浏览其他乐友的谱子，查看社区练习记录。
- **图片识谱**：粘贴或拖入简谱截图，在浏览器内完成转写；图片不上传，可以先试听旋律，再核对和编辑歌词。
- **实验室**：音色试听、移调对照、曲谱排版、唱名与节奏、五线谱等实验性小工具，可从页面顶部的「实验室」进入。
- **多端适配**：桌面端与手机端分别提供顺手的分栏、播放条和跟谱界面。

---

## 🚀 快速开始

打开 <https://hh-jianpu.jinyu.cool/>，点击「新建曲谱」或从示例曲谱开始，然后把下面这段贴进编辑器：

```jianpu
---
标题: 小星星
调号: C
拍号: 4/4
速度: 100
---
Q 1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 - |
C 一 闪 一 闪 亮 晶 晶
```

点击底部的播放按钮即可听到旋律。编辑内容会自动保存到当前浏览器，不用手动点保存。

---

## 📖 简谱怎么写

音符、休止符和时值用数字与符号直接书写，符号请使用英文输入法：

| 想要 | 写法 | 说明 |
|------|------|------|
| 写音符 | `1 2 3 4 5 6 7` | 哆、来、咪、发、嗦、啦、西 |
| 停一拍 | `0` | 休止符 |
| 唱短一点 | `1/`、`1//` | 八分音符、十六分音符 |
| 唱长一点 | `1 -` | 每个 `-` 延长一拍；`1 - - -` 共四拍 |
| 加附点 | `1.` | 时值乘以 1.5 |
| 高八度 / 低八度 | `1'`、`1,` | `1'` 高八度，`1,` 低八度；低音不要写成 `1.` |
| 升降音 | `#4`、`b7` | 升半音、降半音 |
| 小节线 / 结束线 | `\|`、`\|\|` | 分隔小节、结束全曲 |
| 反复 | `\|\|: ... :\|\|` | 反复段两条竖线之间可再分小节 |
| 中途变拍 | `@3/4@` | 写在上一小节的小节线之后 |
| 圆滑线 | `(5 3)` | 从起音前开括号，到末音后闭括号 |
| 前奏 / 尾奏 | `[5 6 7 1']` | 括号内的音符不占歌词位 |
| 装饰音 / 波音 | `^4/`、`~1` | 倚音、波音等装饰写法 |
| 换气 | `v` | 标记换气位置，不占时值 |
| 歌词 | `C 一 闪 一 闪` | `_` 表示该音不唱词，`(多个字)` 表示一个字音唱多个字 |
| 上下双声部 | `Q[upper]` / `Q[lower]` | 两声部各写一条旋律行，小节数与反复边界保持一致 |

开头两行 `---` 之间可以填写元信息，例如 `标题`、`调号`、`拍号`、`速度`、`作词`、`作曲`。不写时默认 C 调、4/4 拍、每分钟 120 拍。

需要完整语法、按键盘速查输入符号，或查看民乐符号（如 `1{推弓}{一指}`）的写法时，点击应用内的「帮助」按钮即可查阅。

---

## 💾 保存、备份与分享

- **自动保存**：编辑内容会保存到当前浏览器。清理浏览器网站数据可能导致曲谱丢失，重要曲谱建议设置文件夹备份。
- **本地文件夹备份**：在「我的谱子 → 更改存储位置」选择本地文件夹，曲谱会同步保存为可再次导入的 `.jsonc` 文件。浏览器重启或清除权限后按提示重新授权即可。
- **换设备**：在另一台设备打开站点，点击「导入曲谱」，选择或拖入之前导出的 JSON / JSONC 文件或旧版备份包。内容相同的曲谱会自动跳过，内容不同的会保留原谱并新增导入副本。
- **分享到社区**：在「我的谱子」中选择曲谱，通过「分享/打印」生成练习卡，或把曲谱发布到社区。社区曲谱按完整源码去重，发布后源码公开可查看；发布者在本地修改后可更新同一首社区曲谱（版本递增，链接和练习记录保持不变）。打开社区曲谱会自动在「我的谱子」保存一份带本地 ID 的只读副本并自动同步后续更新；确认修改后会保存为自己的版本、不再自动同步，但保留来源信息，重新分享时会发布为注明来源的新社区曲谱。
- **打印与分享练习卡**：支持下载图片、下载 PDF、复制图片和 A4 打印，适合打印出来练习或分享给朋友。

---

## ❓ 常见问题

| 问题 | 先这样检查 |
|------|------------|
| 没有声音 | 检查系统音量和播放栏静音设置；钢琴等采样加载失败时，可切换为「原声（合成音）」 |
| 提示小节拍数不对 | 4/4 拍每小节应有 4 拍，例如 `1 2 3 4` 或 `1 2 3 -`；检查是否漏了音符、休止符或延长线 |
| 低音怎么写成了一拍多 | 低八度用 `1,`，`1.` 是附点音符 |
| 歌词对不上音符 | 没有歌词的音符用 `_` 占位；休止符和延长线不需要配词 |
| 想上传图片识谱 | 进入「实验室 → 图片识谱」，粘贴或拖入截图即可，识别在浏览器内完成 |
| 修改后找不到之前的版本 | 发布者可在「我的谱子 → 分享/打印」中把本地修改更新到原社区曲谱；其他人确认修改后会保存为自己的本地版本，社区原曲谱更新不会覆盖你的修改，需要时可重新分享为注明来源的新曲谱 |

更多使用方法见应用内的「帮助」页面，或阅读[新手入门](docs/user-guide/getting-started.md)与[简谱语法指南](docs/user-guide/notation-syntax.md)。产品与功能常见问题见[帮助页「遇到问题」](https://hh-jianpu.jinyu.cool/help#faq)。

---

## 🙏 贡献者

感谢每一位为本项目做出贡献的人：

- [Jachy](https://github.com/jachy-h)（维护者）
- [Dingbai](https://github.com/Dingbai)
- dingye

---

## 🏷️ GitHub Topics 建议

在 GitHub 仓库的 **About → Topics** 中建议添加：

`jianpu` · `numbered-musical-notation` · `music-notation` · `omr` · `sheet-music` · `music-editor` · `web-audio` · `typescript` · `react` · `open-source`

---

## 🛠 开发者

开发、测试、架构与发布文档见 [docs/](docs/)，版本变更记录见 [CHANGELOG.md](CHANGELOG.md)。问题反馈与功能建议请前往 [GitHub Issues](https://github.com/jachy-h/hh-jianpu/issues)。

---

## 📄 License

本项目以 [GNU Affero General Public License v3.0 (AGPL-3.0-only)](LICENSE) 发布。

你可以在遵守 AGPLv3 的前提下免费使用、修改和分发本项目（包括商业用途）；如果修改后通过网络向用户提供服务，也需要按 AGPLv3 向用户提供对应源代码。

仓库内的第三方字体、音频采样、VexFlow 与 jpeditor 等内容仍遵循各自目录中的原始许可。

**Made with ❤️ for music learners**
