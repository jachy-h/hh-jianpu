import React, { useCallback, useEffect, useState } from 'react';
import { FolderOpen, HardDrive } from 'lucide-react';
import { Button } from '../ui/shadcn';
import { getStorageLocation, type StorageLocation } from '../../services/storageLocation';
import { changeStorageLocation } from '../../services/changeStorageLocation';
import { formatStorageChangeError, storageLocationText as copy } from '../../storageLocationConfig';
import { useStore } from '../../store/useStore';
import { queuePersonalPracticeSync, refreshPersonalPracticeView } from '../../services/practicePersonal';

/** 个人中心侧栏的本机存储位置小卡片：查看当前位置并更改目录。 */
const LocalStorageLocationCard: React.FC = () => {
  const [location, setLocation] = useState<StorageLocation | null>(null);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void getStorageLocation()
      .then((next) => {
        if (active) setLocation(next);
      })
      .catch(() => {
        if (active) setLocation({ type: 'localStorage' });
      });
    return () => { active = false; };
  }, []);

  const handleChange = useCallback(async () => {
    if (changing) return;
    setChanging(true);
    setError('');
    try {
      const result = await changeStorageLocation();
      setLocation(result.location);
      useStore.getState().refreshMyScores();
      refreshPersonalPracticeView();
      queuePersonalPracticeSync(0);
      if (result.backupError) setError(copy.backupFailed(result.backupError));
    } catch (failure) {
      const message = formatStorageChangeError(failure);
      if (message) setError(message);
    } finally {
      setChanging(false);
    }
  }, [changing]);

  return (
    <section
      aria-labelledby="local-storage-location-title"
      className="rounded-lg border border-divider bg-paper p-4 shadow-[var(--ui-shadow-panel)]"
    >
      <div className="flex items-center gap-1.5">
        <HardDrive size={15} className="text-secondary" aria-hidden />
        <h2 id="local-storage-location-title" className="text-sm font-semibold text-ink">{copy.cardTitle}</h2>
      </div>
      {!location ? (
        <p role="status" className="mt-3 text-xs text-secondary">{copy.loading}</p>
      ) : (
        <>
          <div className="mt-3 rounded-md bg-canvas px-3 py-2">
            <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
              {location.type === 'localStorage' ? (
                <>
                  <HardDrive size={15} className="shrink-0 text-secondary" aria-hidden />
                  {copy.browserLabel}
                </>
              ) : (
                <>
                  <FolderOpen size={15} className="shrink-0 text-secondary" aria-hidden />
                  <span className="min-w-0 break-all">{location.directoryName}</span>
                </>
              )}
            </p>
            <p className="mt-1 text-xs leading-5 text-secondary">
              {location.type === 'localStorage'
                ? copy.browserDescription
                : copy.folderDescription(location.directoryName ?? '')}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            disabled={changing}
            aria-busy={changing}
            onClick={handleChange}
          >
            {changing ? copy.changing : copy.change}
          </Button>
          {error && <p role="alert" className="mt-2 text-xs leading-5 text-error">{error}</p>}
        </>
      )}
    </section>
  );
};

export default LocalStorageLocationCard;
