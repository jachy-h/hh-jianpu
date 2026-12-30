import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlaybackSettings, StartPlaybackButton } from '../components/Player/PlaybackSettings';
import { shouldTriggerDialogConfirm } from '../components/ui/modalConfirmKey';

function renderSettings() {
  return renderToStaticMarkup(
    <PlaybackSettings
      titleId="playback-settings-title"
      onClose={() => undefined}
      tempo={120}
      practiceSpeed={1}
      instrumentId="piano"
      playDelay={0}
      onPlayDelayChange={() => undefined}
      metronomeEnabled
      setKeyContainer={() => undefined}
      voices={null}
    />,
  );
}

describe('播放设置面板', () => {
  it('显示播放设置及播放控件', () => {
    const html = renderSettings();

    expect(html).toContain('id="playback-settings-title"');
    expect(html).toContain('播放设置');
    expect(html).toContain('播放速度');
    expect(html).toContain('预备拍');
    expect(html).not.toContain('谱面排版');
    expect(html).not.toContain('谱面设置');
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
