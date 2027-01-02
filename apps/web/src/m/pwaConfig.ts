// ============================================================
// pwaConfig.ts — M 站 PWA 安装、离线与更新提示文案
// ============================================================

export const M_PWA_COPY = {
  updateTitle: '发现新版本',
  updateHint: '更新后自动刷新，不影响本地曲谱与练习记录',
  updateAction: '立即更新',
  updateLater: '稍后更新',
  offlineHint: '当前离线，可继续看谱和播放已缓存内容',
  installTitle: '安装到桌面',
  installDescription: '像 App 一样从主屏独立打开，支持离线看谱',
  installAction: '查看安装方法',
  installedTitle: '已安装到桌面',
  installedDescription: '当前正在独立窗口中运行',
  installedTag: '已安装',
  installReadyDescription: '点击后按系统提示完成安装，即可从主屏独立打开',
  installAccepted: '已添加到桌面',
  installDismissed: '已取消安装',
  installUnavailable: '当前浏览器暂不支持一键安装，请按引导手动添加',
  installNote:
    'iPhone 可在 Safari 分享菜单选择「添加到主屏幕」，Android 可在浏览器菜单选择「安装应用」。主屏幕应用与浏览器分开保存本地数据，已保存曲谱可通过导出备份与「小工具 → 导入曲谱文件」迁移。',
  iosSteps: [
    '点击 Safari 底部的「分享」按钮',
    '在菜单中找到「添加到主屏幕」',
    '点击右上角「添加」，之后从主屏独立打开',
  ],
  androidSteps: [
    '点击浏览器右上角菜单（⋮）',
    '选择「安装应用」或「添加到主屏幕」',
    '确认后即可从桌面独立打开',
  ],
  otherSteps: [
    '在浏览器地址栏或菜单中选择「安装应用」',
    '若没有该选项，可通过浏览器菜单寻找「添加到主屏幕」',
  ],
} as const;
