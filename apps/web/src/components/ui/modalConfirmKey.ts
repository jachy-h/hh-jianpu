export interface DialogConfirmKeyInput {
  readonly key: string;
  readonly spaceConfirm: boolean;
  readonly hasConfirm: boolean;
  readonly isComposing: boolean;
  readonly repeat: boolean;
  readonly interactiveTarget: boolean;
}

/** dialog 变体键盘确认判定：默认仅回车，开启 spaceConfirm 后空格也可确认。 */
export function shouldTriggerDialogConfirm(input: DialogConfirmKeyInput): boolean {
  if (!input.hasConfirm || input.isComposing || input.repeat || input.interactiveTarget) return false;
  return input.key === 'Enter' || (input.spaceConfirm && input.key === ' ');
}
