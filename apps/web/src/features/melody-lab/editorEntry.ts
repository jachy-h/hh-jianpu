export const MELODY_LAB_PATH = '/labs/melody';
export const MELODY_LAB_ENTRY = 'melody-lab';
export const MELODY_LAB_EDITOR_ENTRY = new URLSearchParams({ from: MELODY_LAB_ENTRY }).toString();

export function isMelodyLabEditorEntry(search: string) {
  return new URLSearchParams(search).get('from') === MELODY_LAB_ENTRY;
}
