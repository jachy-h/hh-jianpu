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
    '主屏幕应用与浏览器分开保存本地数据，已保存曲谱可通过导出备份与「小工具 → 导入曲谱文件」迁移。',
  iosHint: '需在 Safari 中打开本页；微信、小红书等内置浏览器无法添加到主屏幕。',
  iosSteps: [
    '点击底部的{share}，或点「⋯」再点{share}，或点网址左边的三条杠再点{share}（不同 iOS 版本略有区别）',
    '点击「添加到主屏幕」',
    '确认「作为 Web App 打开」开启，点「添加」',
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
  inAppShort: '请先在浏览器中打开本页，再添加到桌面',
  inAppNotice: '当前在内置浏览器中，无法直接添加到主屏幕。',
  inAppSteps: [
    '点击右上角菜单，选择「在浏览器中打开」或「复制链接」',
    '在 Safari 或系统浏览器中打开本页',
    '回到「我的 → 安装到桌面」按引导添加',
  ],
} as const;
