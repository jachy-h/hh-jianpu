import React, { useState, useSyncExternalStore } from 'react';
import { productAnalyticsText as copy } from '../../productAnalyticsConfig';
import { getProductAnalyticsPreference, setProductAnalyticsPreference, subscribeProductAnalyticsPreference } from '../../services/productAnalytics';

export const ProductAnalyticsPreference: React.FC = () => {
  const preference = useSyncExternalStore(subscribeProductAnalyticsPreference, getProductAnalyticsPreference);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (preference === 'unavailable') return null;

  const handleChange = async (enabled: boolean) => {
    setBusy(true);
    setFailed(!await setProductAnalyticsPreference(enabled));
    setBusy(false);
  };

  return (
    <details className="mx-auto my-4 w-full max-w-xl rounded-lg border border-divider bg-paper px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium text-ink">{copy.title}</summary>
      <p className="mt-2 text-secondary">{copy.description}</p>
      <p className="mt-2 text-secondary">{copy.scope}</p>
      <label className="mt-3 flex items-center gap-2 font-medium text-ink">
        <input type="checkbox" checked={preference === 'on'} disabled={busy}
          className="size-4 accent-ink" onChange={event => void handleChange(event.currentTarget.checked)} />
        {copy.preference}
      </label>
      {preference === 'withdrawing' && <p role="status" className="mt-2 text-secondary">{copy.withdrawing}</p>}
      {failed && <p role="alert" className="mt-2 text-secondary">{copy.unavailable}</p>}
    </details>
  );
};
