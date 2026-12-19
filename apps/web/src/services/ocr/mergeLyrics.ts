const melodyLine = /^Q\s+\S/;
const lyricLine = /^C\d*\s+\S/;

/** 歌词只合并到完全一致的谱行。保留草稿的元信息、注释和空行。 */
export function mergeRecognizedLyrics(draft: string, full: string): string | null {
  const edited = draft.split('\n');
  if (edited.some(line => lyricLine.test(line.trim()))) return null;
  const rows = full.split('\n').reduce<Array<{ notation: string; lyrics: string[] }>>((result, line) => {
    const notation = line.trim();
    if (melodyLine.test(notation)) result.push({ notation, lyrics: [] });
    else if (lyricLine.test(notation)) result[result.length - 1]?.lyrics.push(line);
    return result;
  }, []);
  const melody = edited.filter(line => melodyLine.test(line.trim()));
  if (melody.length !== rows.length || !rows.some(row => row.lyrics.length)
      || melody.some((line, index) => line.trim() !== rows[index].notation)) return null;
  let row = 0;
  return edited.flatMap(line => melodyLine.test(line.trim()) ? [line, ...rows[row++].lyrics] : [line]).join('\n');
}
