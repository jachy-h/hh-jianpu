---
name: frontend-design
description: 新建或修改哈哈简谱 Web 页面、组件、布局、样式和交互时使用。按仓库设计规范复用现有组件。
license: Complete terms in LICENSE.txt
---

项目的组件和视觉规范优先于通用设计建议。

## 哈哈简谱的界面约定

- 所有交互统一使用 apps/web/src/index.css 中的过渡变量。按钮、选项、表单、链接的悬停、焦点与选中反馈使用 --hh-action-duration（140ms），切换标签、弹窗、菜单和内容面板使用 --hh-panel-duration（180ms），统一采用 --hh-motion-ease。
- 优先使用公共控件和语义角色。自定义切换内容按当前选项设置 key 并复用 hh-panel-enter。仅淡入内容，不改变布局尺寸和滚动位置，不使用 transition: all。尊重 prefers-reduced-motion，播放游标、倒计时与音符高亮保持实时同步。

- 沿用项目现有视觉风格和语义色板。字号、圆角、按钮高度与间距取自 `ui-tokens.css` 和 `docs/ui-design-system.md`。实验室标题复用 `LabHeader`。
- 同一工具栏中的按钮与表单控件使用同一尺寸。成对的面板共用标题栏高度和边距，左右边缘对齐页标题。图标按钮保留可读名称、键盘焦点和禁用状态。
- 在真实预览里检查主站桌面布局。涉及 M 站时，在 `/m/` 验证手机尺寸与触控交互。检查标题及内容边缘、同组控件高度、长标签换行、交互反馈及横向溢出。

## 组件选择与检查

1. 先读 `docs/ui-design-system.md`，检查 `apps/web/src/components/ui/` 的实际实现和同类页面。旧页面中的手写控件不能作为继续复制的依据。
2. 按钮、文本框、多行输入、卡片和徽标复用 `components/ui/shadcn.tsx` 的 Button、Input、Textarea、Card、Badge。下拉选择、弹窗和提示使用 `components/ui` 的 Select、Modal、Tooltip。标签页检查 `components/ui/Tabs.tsx`。实验室标题使用 `components/Labs/LabHeader.tsx`。
3. 先选已有变体和尺寸，能力不足先扩展共享组件。缺失的通用控件放入组件库。禁止用局部 CSS 重做已有控件，或用可点击 div 绕开按钮语义。
4. 文件、颜色、范围、隐藏输入、复选框和单选框等特殊原生输入无需套用文本框样式。其他确需原生行为的情况，仅在对应行使用 `eslint-disable-next-line hh/reuse-ui -- 具体原因`，并验证键盘和焦点行为。
5. 运行 `pnpm --filter @hh-jianpu/web lint`，修复组件复用违规，不生成批量豁免文件。
