import React, { useMemo, useState } from 'react';
import { getAllMScores } from '../catalog';
import { getMDefaultInstrumentKey, getMInstrument } from '../config';
import { formatCalibrationOffset } from '../../utils/instrumentCalibration';
import { serializeMyScoresBackup } from '../../services/myScores';
import { useMStore } from '../store';
import { Button, Icon, Switch } from '../ui';
import { BrandMark, SectionHeader, TonePill, TopBar } from '../components/Chrome';
import { InstrumentPickerSheet } from '../components/InstrumentPickerSheet';
import type { MInstrumentId } from '../types';

export const ProfilePage: React.FC = () => {
  const preferences = useMStore(state => state.preferences);
  const myScores = useMStore(state => state.myScores);
  const updatePreferences = useMStore(state => state.updatePreferences);
  const notify = useMStore(state => state.notify);
  const [pickerOpen, setPickerOpen] = useState(false);
  const instrument = getMInstrument(preferences.instrumentId, preferences.instrumentKey);
  const calibration = preferences.instrumentCalibration;
  const allScores = useMemo(() => getAllMScores(myScores), [myScores]);

  const handlePickInstrument = (id: MInstrumentId) => {
    const keepCalibration = id === preferences.instrumentId;
    const instrumentKey = keepCalibration ? preferences.instrumentKey : getMDefaultInstrumentKey(id);
    updatePreferences({
      instrumentId: id,
      instrumentKey,
      instrumentCalibration: keepCalibration ? preferences.instrumentCalibration : null,
    });
    notify(`已记住主修乐器：${getMInstrument(id, instrumentKey).short}`);
  };

  const handleExport = () => {
    try {
      const text = serializeMyScoresBackup();
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `hh-jianpu-m-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      notify(`已导出 ${myScores.length} 首本地曲谱备份`);
    } catch {
      notify('导出备份失败，请检查浏览器存储状态');
    }
  };

  const handleWakeLock = (next: boolean) => {
    updatePreferences({ wakeLock: next });
    notify(next ? '看谱时将自动保持屏幕常亮' : '已关闭屏幕常亮');
  };

  return (
    <div className="m-page m-page--profile">
      <TopBar>
        <h1 className="m-page-title">我的</h1>
        <span className="m-top-version">hh-jianpu M</span>
      </TopBar>

      <div className="m-page-scroll">
        <section className="m-section">
          <div className="m-profile-card">
            <BrandMark size={30} />
            <div className="m-profile-copy">
              <strong>哈哈乐友</strong>
              <span>本地谱库 {allScores.length} 首 · 主修 {instrument.short}</span>
            </div>
            <TonePill tone="blue">本地存储</TonePill>
          </div>
        </section>

        <section className="m-section">
          <SectionHeader title="看谱与练习偏好" />
          <div className="m-setting-group">
            <Button variant="ghost" className="m-setting-row m-setting-row--button" onClick={() => setPickerOpen(true)}>
              <span className="m-setting-copy">
                <strong>默认练习乐器</strong>
                <span>
                  {calibration
                    ? `已校准 ${preferences.instrumentKey} 调 · ${formatCalibrationOffset(calibration.offsetCents)}`
                    : `当前 ${preferences.instrumentKey} 调 · 跟练时自动展示对应指法`}
                </span>
              </span>
              <span className="m-setting-value">{instrument.short}<Icon name="chevron_right" /></span>
            </Button>
            <div className="m-setting-row">
              <span className="m-setting-copy">
                <strong>夜间深色谱面</strong>
                <span>弱光环境练琴更护眼</span>
              </span>
              <Switch checked={preferences.darkMode} label="夜间深色谱面" onChange={value => updatePreferences({ darkMode: value })} />
            </div>
            <div className="m-setting-row">
              <span className="m-setting-copy">
                <strong>看谱时屏幕常亮</strong>
                <span>浏览器支持 Wake Lock 时自动开启</span>
              </span>
              <Switch checked={preferences.wakeLock} label="看谱时屏幕常亮" onChange={handleWakeLock} />
            </div>
            <div className="m-setting-row">
              <span className="m-setting-copy">
                <strong>跟练自动预备拍倒计时</strong>
                <span>留出 4 拍拿起乐器准备的时间</span>
              </span>
              <Switch checked={preferences.countIn} label="跟练自动预备拍倒计时" onChange={value => updatePreferences({ countIn: value })} />
            </div>
          </div>
        </section>

        <section className="m-section">
          <SectionHeader title="数据与帮助" />
          <div className="m-setting-group">
            <Button variant="ghost" className="m-setting-row m-setting-row--button" onClick={handleExport}>
              <span className="m-setting-copy">
                <strong>导出本地曲谱备份 (JSON)</strong>
                <span>同一域名下与桌面版共用本地曲谱数据</span>
              </span>
              <Icon name="download" />
            </Button>
            <a
              className="m-setting-row m-setting-row--link"
              href="/?desktop=1"
              target="_blank"
              rel="noreferrer"
            >
              <span className="m-setting-copy">
                <strong>专业制谱 / 高级打印排版</strong>
                <span>推荐在电脑浏览器访问完整桌面版</span>
              </span>
              <span className="m-setting-value">PC 专属<Icon name="open_in_new" /></span>
            </a>
          </div>
        </section>

        <p className="m-profile-footnote">M 站强调极速找谱、单手操作与清晰的手机读谱。桌面版保留完整编辑、社区与打印能力。</p>
      </div>

      <InstrumentPickerSheet placement="center" open={pickerOpen} onClose={() => setPickerOpen(false)} value={instrument.id} onPick={handlePickInstrument} />
    </div>
  );
};
