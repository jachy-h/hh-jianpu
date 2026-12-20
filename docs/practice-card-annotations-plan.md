# 分享／打印练习卡增加唱名与节奏线

状态：已实施并通过自动化与浏览器验收。 [实施进度](practice-card-annotations-progress.md)

## 推荐交互

在「分享/打印-练习卡」弹窗的插画选择下方增加两个独立开关「唱名」和「节奏线」。每次打开时均默认关闭，沿用现有练习卡外观。切换开关后，所有页使用同一设置重新排版，预览从第一页开始。新预览生成期间暂时禁用打印和导出。

唱名显示在简谱数字上方。节奏线显示在歌词下方，无词时放在谱行下方。沿用蓝色折线和箭头，保留休止的空心箭头。静态卡片省略播放高亮、小球和跑步小猫。

## 排版规则

四种开关组合都使用现有的自然排版。唱名和节奏线使用排好后的坐标，保留音符间距和换行。开启标注后只增加所需的纵向留白，页数可能随之增加。 [练习卡分页](../apps/web/src/components/Player/result-templates/postcardScore.ts)

节奏线保留拍点、细分和箭头方向。横向宽度随谱面调整，允许和真实时值不成比例。每小节以自然排版中的音符、休止和延长线位置为锚点，让音符的结束箭头落在下一拍内事件的边界或小节结束处。折点落在相邻符号之间时，根据该区间的拍位插值。拍号仍决定每拍的划分，休止用空心箭头，延音按持续到结束的方式绘制。

自然排版的《送别》目前是 7 行、1 页，《爱尔兰画眉》是 11 行、1 页。开启标注后沿用各自的自然分行，按新增的行高重新计算分页。

## 实施方式

1. **把设置传入练习卡生成流程。** 开关只接入完整练习卡入口。把当前设置与曲谱、插画一起交给生成任务，沿用现有任务序号，快速切换时只接纳最后一次请求的结果。 [练习卡弹窗](../apps/web/src/components/ShareCard/ShareCardModal.tsx) · [练习卡 PNG 生成](../apps/web/src/components/ShareCard/exportPracticePostcard.ts)
2. **先排标注，再分页。** 自然排版并居中后，从最终符号坐标计算标注位置，复用已有的唱名映射、记谱时值和箭头绘制规则。单声部按符号累计拍位，双声部以共同拍点合并锚点，上下声部分别标唱名，整组共享一条节奏线。使用纸面专用字号、线宽和间距，考虑歌词、圆滑线和奏法符号的占用。分页将标注高度计入整行，续页保留生效拍号和原谱小节编号。 [练习卡横向居中](../apps/web/src/components/Player/result-templates/postcardHorizontalLayout.ts) · [歌词行距](../apps/web/src/components/Player/result-templates/postcardLyrics.ts)
3. **让预览、PNG、PDF 和打印共用输出。** 将标注画进练习卡的 SVG，字色、字号和线宽写在 SVG 内，确保序列化后样式仍然保留。弹窗的图片预览、PNG 下载和复制、PDF 与 A4 打印继续使用同一组已生成页面。纸面蓝色需在灰度打印中仍清晰，休止靠空心形状区分。 [练习卡纸面](../apps/web/src/components/Postcard/PostcardPaper.tsx) · [SVG 序列化](../apps/web/src/components/Postcard/postcardExport.ts) · [PDF 导出](../apps/web/src/components/ShareCard/exportPracticePostcardPdf.ts) · [A4 打印](../apps/web/src/components/ShareCard/printShareCard.ts)

## 验收

- 测试两项开关的四种组合，核对符号横坐标和分行与未标注的自然排版一致。《送别》关闭标注时仍是 7 行、1 页。开启标注后核对全谱小节和续页页脚。
- 用附点、延长线、休止、6/8 变拍及双声部曲谱，核对拍点分组、箭尖与符号边界的对齐，以及唱名与谱面符号的避让。
- 核对每页预览、PNG、PDF 和 A4 打印一致，检查灰度可读性、连续切换、关闭再打开和失败重试。
