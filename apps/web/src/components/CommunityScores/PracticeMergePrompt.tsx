import { AnimatePresence } from 'motion/react';
import React, { useEffect, useMemo, useState } from 'react';
import { getCommunityAccount } from '../../services/communityScores';
import { usePersonalPracticeState } from '../../hooks/usePersonalPracticeState';
import PracticeMergeDialog from './PracticeMergeDialog';

/** 登录后首次发现未归属本机练习时自动弹出的合并确认入口。 */
const PracticeMergePrompt: React.FC = () => {
  const personalPractice = usePersonalPracticeState();
  const [nickname, setNickname] = useState('');
  const [closedKey, setClosedKey] = useState<string | null>(null);
  const accountId = personalPractice.accountId;
  const preview = personalPractice.mergePreview;
  const promptOpen = personalPractice.mergePromptOpen && accountId !== null && preview !== null;
  const previewKey = promptOpen && preview
    ? `${accountId}:${preview.startDate}:${preview.endDate}:${preview.totalCount}:${preview.sessionCount}:${preview.legacyCount}`
    : null;

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    setNickname('');
    void getCommunityAccount().then((info) => {
      if (active) setNickname(info?.nickname ?? '');
    }).catch(() => undefined);
    return () => { active = false; };
  }, [accountId]);

  const visible = useMemo(
    () => promptOpen && previewKey !== null && closedKey !== previewKey,
    [closedKey, previewKey, promptOpen],
  );
  return (
    <AnimatePresence>
    {visible && accountId && preview && <PracticeMergeDialog
      accountId={accountId}
      preview={preview}
      nickname={nickname}
      onClose={() => setClosedKey(previewKey)}
    />}
    </AnimatePresence>
  );
};

export default PracticeMergePrompt;
