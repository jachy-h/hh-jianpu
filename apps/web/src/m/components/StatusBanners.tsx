import React, { useEffect, useState } from 'react';
import { M_PWA_COPY } from '../pwaConfig';
import { useMServiceWorker } from '../useMServiceWorker';
import { useOnlineStatus } from '../useOnlineStatus';
import { Button, Icon, IconButton } from '../ui';

/** M 站顶部的离线提示与新版本更新提示。 */
export const MStatusBanners: React.FC = () => {
  const { updateReady, applyUpdate } = useMServiceWorker();
  const online = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!updateReady) setDismissed(false);
  }, [updateReady]);

  if (!updateReady && online) return null;

  return (
    <div className="m-status-banners">
      {updateReady && !dismissed && (
        <div className="m-pwa-banner" role="status">
          <Icon name="system_update" />
          <span className="m-pwa-banner-copy">
            <strong>{M_PWA_COPY.updateTitle}</strong>
            <span>{M_PWA_COPY.updateHint}</span>
          </span>
          <Button variant="primary" size="sm" onClick={applyUpdate}>{M_PWA_COPY.updateAction}</Button>
          <IconButton icon="close" label={M_PWA_COPY.updateLater} tone="muted" size="sm" onClick={() => setDismissed(true)} />
        </div>
      )}
      {!online && (
        <div className="m-offline-banner" role="status">
          <Icon name="cloud_off" />
          <span>{M_PWA_COPY.offlineHint}</span>
        </div>
      )}
    </div>
  );
};
