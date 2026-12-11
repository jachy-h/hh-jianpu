import React, { useEffect, useRef, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { getFilesystemSyncState } from '../../services/myScores';
import { useStore } from '../../store/useStore';
import ButtonTip from '../ui/ButtonTip';

const DesktopUpdates: React.FC = () => {
  const mounted = useRef(false);
  const pending = useRef<Update | null>(null);
  const [version, setVersion] = useState('');
  const [readyVersion, setReadyVersion] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    mounted.current = true;
    if (isTauri()) {
      void getVersion().then(value => {
        if (mounted.current) setVersion(value);
      }).catch(() => undefined);
    }
    return () => {
      mounted.current = false;
      void pending.current?.close().catch(() => undefined);
      pending.current = null;
    };
  }, []);

  const handleCheck = async () => {
    setBusy(true);
    setStatus('正在检查更新…');
    let update: Update | null = null;
    try {
      update = await check({ timeout: 15_000 });
      if (!mounted.current) return;
      if (!update) {
        setStatus('已是最新版。');
        return;
      }
      setStatus(`正在下载 ${update.version}…`);
      await update.download(undefined, { timeout: 180_000 });
      if (!mounted.current) return;
      pending.current = update;
      setReadyVersion(update.version);
      setStatus('更新已下载并通过签名验证。');
    } catch (error) {
      if (mounted.current) {
        setStatus(String(error).includes('endpoint')
          ? '此版本的更新地址不可用。'
          : '更新检查或下载失败，请稍后重试。');
      }
    } finally {
      if (update && pending.current !== update) await update.close().catch(() => undefined);
      if (mounted.current) setBusy(false);
    }
  };

  const handleInstall = async () => {
    const update = pending.current;
    if (!update) return;
    const { saveStatus, isAutoSaving } = useStore.getState();
    const syncStatus = getFilesystemSyncState().status;
    if (isAutoSaving || saveStatus === 'saving' || syncStatus === 'saving') {
      setStatus('曲谱正在保存，完成后再安装。');
      return;
    }
    if (saveStatus === 'error' || syncStatus === 'error') {
      setStatus('曲谱保存失败，请先重试保存或导出备份。');
      return;
    }
    if (saveStatus === 'duplicate') {
      setStatus('曲谱修改尚未保存，请先处理重复曲谱提示或导出备份。');
      return;
    }
    setBusy(true);
    setStatus('正在启动安装程序…');
    try {
      await update.install();
    } catch {
      if (mounted.current) setStatus('启动安装失败，请重试。');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  if (!version) return null;
  return (
    <section aria-label="桌面版更新" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
      <span>桌面版 {version}</span>
      {readyVersion ? (
        <ButtonTip tipContent="关闭应用并安装已下载的版本" onClick={handleInstall} disabled={busy} variant="secondary" size="sm">
          安装 {readyVersion}
        </ButtonTip>
      ) : (
        <ButtonTip tipContent="检查并下载发布源上的新版本" onClick={handleCheck} disabled={busy} variant="nude" size="sm">
          检查更新
        </ButtonTip>
      )}
      <span role="status">{status}</span>
    </section>
  );
};

export default DesktopUpdates;
