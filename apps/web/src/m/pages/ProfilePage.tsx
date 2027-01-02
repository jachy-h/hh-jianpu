import React, { useEffect, useMemo, useState } from 'react';
import { APP_VERSION } from '../../config';
import { getAllMScores } from '../catalog';
import { getMDefaultInstrumentKey, getMInstrument } from '../config';
import { formatCalibrationOffset } from '../../utils/instrumentCalibration';
import { serializeMyScoresBackup } from '../../services/myScores';
import { communityText as communityCopy, isCommunitySyntheticEmail } from '../../communityScoresConfig';
import CommunityAvatar from '../../components/CommunityScores/CommunityAvatar';
import { useMStore } from '../store';
import { Button, Icon, Sheet, Switch } from '../ui';
import { BrandMark, SectionHeader, TonePill, TopBar } from '../components/Chrome';
import { InstrumentPickerSheet } from '../components/InstrumentPickerSheet';
import { MAccountAuthSheet } from '../components/AccountAuthSheet';
import { MAccountEmailSheet } from '../components/AccountEmailSheet';
import { PracticeHeatmap } from '../components/PracticeHeatmap';
import { usePersonalPracticeState } from '../../hooks/usePersonalPracticeState';
import { syncPersonalPracticeNow } from '../../services/practicePersonal';
import { signOutMCommunity, type MAccountAuthMode } from '../account';
import { M_ACCOUNT_COPY } from '../accountConfig';
import { useMCommunityAccount } from '../useMCommunityAccount';
import {
  detectInstallPlatform,
  hasMInstallPrompt,
  isInAppBrowser,
  isStandaloneMode,
  promptMInstall,
  subscribeMInstallPrompt,
} from '../pwa';
import { M_PWA_COPY } from '../pwaConfig';
import type { MInstrumentId } from '../types';

const INSTALL_SHARE_TOKEN = '{share}';

const renderInstallStep = (step: string): React.ReactNode => {
  const parts = step.split(INSTALL_SHARE_TOKEN);
  if (parts.length === 1) return step;
  return parts.map((part, index) => (
    <React.Fragment key={index}>
      {part}
      {index < parts.length - 1 && (
        <span className="m-install-share-label">
          <Icon name="ios_share" className="m-install-share-icon" />
          共享
        </span>
      )}
    </React.Fragment>
  ));
};

export const ProfilePage: React.FC = () => {
  const preferences = useMStore(state => state.preferences);
  const myScores = useMStore(state => state.myScores);
  const updatePreferences = useMStore(state => state.updatePreferences);
  const notify = useMStore(state => state.notify);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [canPromptInstall, setCanPromptInstall] = useState(hasMInstallPrompt);
  const [installed, setInstalled] = useState(isStandaloneMode);
  const { status: accountStatus, profile: accountProfile, loginEmail, reload: reloadAccount } = useMCommunityAccount();
  const loggedIn = accountStatus === 'ready' && accountProfile !== null;
  const emailUnbound = isCommunitySyntheticEmail(loginEmail);
  const personalPractice = usePersonalPracticeState();
  const instrument = getMInstrument(preferences.instrumentId, preferences.instrumentKey);
  const calibration = preferences.instrumentCalibration;
  const allScores = useMemo(() => getAllMScores(myScores), [myScores]);
  const installPlatform = detectInstallPlatform();
  const inAppBrowser = isInAppBrowser();
  const installSteps = inAppBrowser
    ? M_PWA_COPY.inAppSteps
    : installPlatform === 'ios'
      ? M_PWA_COPY.iosSteps
      : installPlatform === 'android' ? M_PWA_COPY.androidSteps : M_PWA_COPY.otherSteps;
  const installHint = inAppBrowser
    ? M_PWA_COPY.inAppNotice
    : installPlatform === 'ios' ? M_PWA_COPY.iosHint : undefined;
  const installRowDescription = canPromptInstall
    ? M_PWA_COPY.installReadyDescription
    : inAppBrowser ? M_PWA_COPY.inAppShort : M_PWA_COPY.installDescription;

  useEffect(() => subscribeMInstallPrompt(() => setCanPromptInstall(hasMInstallPrompt())), []);

  useEffect(() => {
    void syncPersonalPracticeNow().catch(() => undefined);
  }, []);

  useEffect(() => {
    const handleInstalled = () => setInstalled(true);
    window.addEventListener('appinstalled', handleInstalled);
    return () => window.removeEventListener('appinstalled', handleInstalled);
  }, []);

  const handleInstall = async () => {
    if (!hasMInstallPrompt()) {
      setInstallGuideOpen(true);
      return;
    }
    const result = await promptMInstall();
    if (result === 'accepted') {
      setInstalled(true);
      notify(M_PWA_COPY.installAccepted);
    } else if (result === 'dismissed') {
      notify(M_PWA_COPY.installDismissed);
    } else {
      setInstallGuideOpen(true);
      notify(M_PWA_COPY.installUnavailable);
    }
  };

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

  const handleAuthenticated = (nickname: string, mode: MAccountAuthMode) => {
    setAuthOpen(false);
    notify(mode === 'register'
      ? M_ACCOUNT_COPY.registerSuccess(nickname)
      : M_ACCOUNT_COPY.loginSuccess(nickname));
  };

  const handleOpenLogout = () => {
    setLogoutError('');
    setLogoutOpen(true);
  };

  const handleLogout = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    setLogoutError('');
    try {
      await signOutMCommunity();
      setLogoutOpen(false);
      notify(M_ACCOUNT_COPY.logoutSuccess);
    } catch {
      setLogoutError(M_ACCOUNT_COPY.logoutError);
    } finally {
      setLogoutBusy(false);
    }
  };

  return (
    <div className="m-page m-page--profile">
      <TopBar>
        <h1 className="m-page-title">我的</h1>
        <span className="m-top-version">哈哈简谱 {APP_VERSION}</span>
      </TopBar>

      <div className="m-page-scroll">
        <section className="m-section">
          <div className="m-profile-card">
            {loggedIn && accountProfile ? (
              <CommunityAvatar avatarUrl={accountProfile.avatar_url} size="md" decorative />
            ) : (
              <BrandMark size={30} />
            )}
            {accountStatus === 'loading' ? (
              <div className="m-profile-copy">
                <strong>{M_ACCOUNT_COPY.loading}</strong>
                <span>本地谱库 {allScores.length} 首 · 主修 {instrument.short}</span>
              </div>
            ) : accountStatus === 'error' ? (
              <>
                <div className="m-profile-copy">
                  <strong>{M_ACCOUNT_COPY.loadError}</strong>
                  <span>本地谱库 {allScores.length} 首 · 主修 {instrument.short}</span>
                </div>
                <Button variant="secondary" size="sm" onClick={reloadAccount}>{M_ACCOUNT_COPY.retry}</Button>
              </>
            ) : loggedIn && accountProfile ? (
              <>
                <div className="m-profile-copy">
                  <strong>{accountProfile.nickname}</strong>
                  <span>本地谱库 {allScores.length} 首 · 主修 {instrument.short}</span>
                </div>
                <TonePill tone="mint">{M_ACCOUNT_COPY.loggedInBadge}</TonePill>
              </>
            ) : (
              <>
                <div className="m-profile-copy">
                  <strong>哈哈乐友</strong>
                  <span>本地谱库 {allScores.length} 首 · 主修 {instrument.short}</span>
                </div>
                {accountStatus === 'ready' ? (
                  <Button variant="primary" size="sm" onClick={() => setAuthOpen(true)}>
                    {communityCopy.login}
                  </Button>
                ) : (
                  <TonePill tone="blue">{M_ACCOUNT_COPY.localBadge}</TonePill>
                )}
              </>
            )}
          </div>
        </section>

        <section className="m-section" aria-label="练习热力图">
          <PracticeHeatmap
            log={personalPractice.log}
            durationLog={personalPractice.durationLog}
            busy={personalPractice.status === 'loading' || personalPractice.syncing}
          />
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
          <SectionHeader title="安装到桌面" />
          <div className="m-setting-group">
            {installed ? (
              <div className="m-setting-row">
                <span className="m-setting-copy">
                  <strong>{M_PWA_COPY.installedTitle}</strong>
                  <span>{M_PWA_COPY.installedDescription}</span>
                </span>
                <TonePill tone="mint">{M_PWA_COPY.installedTag}</TonePill>
              </div>
            ) : (
              <Button
                variant="ghost"
                className="m-setting-row m-setting-row--button"
                onClick={() => { void handleInstall(); }}
              >
                <span className="m-setting-copy">
                  <strong>{M_PWA_COPY.installTitle}</strong>
                  <span>{installRowDescription}</span>
                </span>
                <Icon name="install_mobile" />
              </Button>
            )}
            <p className="m-setting-note">{M_PWA_COPY.installNote}</p>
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
            {loggedIn && (
              <Button
                variant="ghost"
                className="m-setting-row m-setting-row--button"
                onClick={() => setEmailOpen(true)}
              >
                <span className="m-setting-copy">
                  <strong>{communityCopy.loginEmailSection}</strong>
                  <span>{emailUnbound ? communityCopy.loginEmailUnboundHint : communityCopy.loginEmailBoundHint}</span>
                </span>
                <span className="m-setting-value m-setting-value--email">
                  <span className="m-setting-email-text">
                    {emailUnbound ? communityCopy.loginEmailUnbound : loginEmail}
                  </span>
                  <Icon name="chevron_right" />
                </span>
              </Button>
            )}
            {loggedIn && (
              <Button
                variant="ghost"
                className="m-setting-row m-setting-row--button"
                onClick={handleOpenLogout}
              >
                <span className="m-setting-copy">
                  <strong>{M_ACCOUNT_COPY.logout}</strong>
                  <span>{M_ACCOUNT_COPY.logoutHint}</span>
                </span>
                <Icon name="logout" />
              </Button>
            )}
          </div>
        </section>

        <p className="m-profile-footnote">M 站强调极速找谱、单手操作与清晰的手机读谱。桌面版保留完整编辑、社区与打印能力。</p>
      </div>

      <InstrumentPickerSheet placement="center" open={pickerOpen} onClose={() => setPickerOpen(false)} value={instrument.id} onPick={handlePickInstrument} />
      <Sheet
        placement="center"
        open={installGuideOpen}
        onOpenChange={setInstallGuideOpen}
        title={M_PWA_COPY.installTitle}
      >
        {installHint && (
          <p className={inAppBrowser ? 'm-warning-panel m-install-hint' : 'm-setting-note m-install-hint'} role="status">
            {installHint}
          </p>
        )}
        <ol className="m-install-steps">
          {installSteps.map(step => <li key={step}>{renderInstallStep(step)}</li>)}
        </ol>
        <p className="m-setting-note m-install-note">{M_PWA_COPY.installNote}</p>
      </Sheet>
      <MAccountAuthSheet
        open={authOpen}
        onOpenChange={setAuthOpen}
        onAuthenticated={handleAuthenticated}
      />
      <MAccountEmailSheet
        open={emailOpen}
        unbound={emailUnbound}
        onOpenChange={setEmailOpen}
        onUpdated={() => {
          setEmailOpen(false);
          notify(communityCopy.emailUpdateSuccess);
          reloadAccount();
        }}
      />
      <Sheet
        placement="center"
        open={logoutOpen}
        onOpenChange={next => {
          if (!next && logoutBusy) return;
          if (!next) setLogoutError('');
          setLogoutOpen(next);
        }}
        title={communityCopy.accountSignOutConfirmTitle}
        footer={(
          <div className="m-sheet-actions">
            <Button
              variant="secondary"
              block
              disabled={logoutBusy}
              onClick={() => { setLogoutOpen(false); setLogoutError(''); }}
            >
              {communityCopy.cancel}
            </Button>
            <Button
              variant="danger"
              block
              disabled={logoutBusy}
              aria-busy={logoutBusy}
              onClick={() => { void handleLogout(); }}
            >
              {logoutBusy ? communityCopy.accountSigningOut : communityCopy.accountSignOutConfirm}
            </Button>
          </div>
        )}
      >
        <p className="m-sheet-paragraph">{communityCopy.accountSignOutConfirmNotice}</p>
        {logoutError && <p className="m-form-error" role="alert">{logoutError}</p>}
      </Sheet>
    </div>
  );
};
