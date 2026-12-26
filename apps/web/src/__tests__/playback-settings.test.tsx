import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlaybackSettings, StartPlaybackButton } from '../components/Player/PlaybackSettings';
import { shouldTriggerDialogConfirm } from '../components/ui/modalConfirmKey';

function renderSettings() {
  return renderToStaticMarkup(
    <PlaybackSettings
      titleId="layout-settings-title"
      onClose={() => undefined}
      tempo={120}
      practiceSpeed={1}
      instrumentId="piano"
      playDelay={0}
      onPlayDelayChange={() => undefined}
      metronomeEnabled
      setKeyContainer={() => undefined}
      annotations={null}
      voices={null}
    >
      <p>谱面排版内容</p>
    </PlaybackSettings>,
  );
}

describe('播放设置面板 Tab 指示线', () => {
  it('选中 Tab 用独立平直横线，不再用圆角边框绘制下划线', () => {
    const html = renderSettings();
    const tabStart = html.indexOf('aria-pressed="true"');
    expect(tabStart).toBeGreaterThan(-1);
    const tabEnd = html.indexOf('</button>', tabStart);
    const activeTab = html.slice(html.lastIndexOf('<button', tabStart), tabEnd);

    expect(html.match(/gap-2 py-4 pr-3 text-sm/g)).toHaveLength(2);
    expect(activeTab).toContain('absolute inset-x-0 bottom-0 h-0.5 bg-link');
    expect(activeTab).not.toContain('border-b-2');
    expect(activeTab).not.toContain('aria-pressed:border-link');
  });

  it('未选中 Tab 不渲染指示线', () => {
    const html = renderSettings();
    const inactiveStart = html.indexOf('aria-pressed="false"');
    expect(inactiveStart).toBeGreaterThan(-1);
    const inactiveEnd = html.indexOf('</button>', inactiveStart);
    const inactiveTab = html.slice(inactiveStart, inactiveEnd);

    expect(inactiveTab).not.toContain('absolute inset-x-0 bottom-0');
  });
});

describe('开始播放按钮', () => {
  it('显示开始播放与空格键帽提示', () => {
    const html = renderToStaticMarkup(<StartPlaybackButton onStart={() => undefined} />);

    expect(html).toContain('开始播放');
    expect(html).toContain('<kbd');
    expect(html).toContain('空格');
    expect(html).toContain('aria-keyshortcuts="Space"');
  });
});

describe('dialog 弹窗键盘确认判定', () => {
  const base = {
    key: 'Enter',
    spaceConfirm: false,
    hasConfirm: true,
    isComposing: false,
    repeat: false,
    interactiveTarget: false,
  };

  it('默认只响应回车', () => {
    expect(shouldTriggerDialogConfirm(base)).toBe(true);
    expect(shouldTriggerDialogConfirm({ ...base, key: ' ' })).toBe(false);
  });

  it('开启空格确认后响应空格', () => {
    expect(shouldTriggerDialogConfirm({ ...base, key: ' ', spaceConfirm: true })).toBe(true);
    expect(shouldTriggerDialogConfirm({ ...base, key: 'Enter', spaceConfirm: true })).toBe(true);
  });

  it('交互控件、输入法组合、重复按键或无确认回调时不触发', () => {
    expect(shouldTriggerDialogConfirm({ ...base, key: ' ', spaceConfirm: true, interactiveTarget: true })).toBe(false);
    expect(shouldTriggerDialogConfirm({ ...base, key: ' ', spaceConfirm: true, isComposing: true })).toBe(false);
    expect(shouldTriggerDialogConfirm({ ...base, key: ' ', spaceConfirm: true, repeat: true })).toBe(false);
    expect(shouldTriggerDialogConfirm({ ...base, key: ' ', spaceConfirm: true, hasConfirm: false })).toBe(false);
  });
});
