export function wrapPostcardTitle(title: string, charsPerLine = 9): string[] {
  const characters = Array.from(title);
  const lines = [characters.slice(0, charsPerLine).join('')];
  if (characters.length > charsPerLine) {
    lines.push(characters.slice(charsPerLine, characters.length > charsPerLine * 2 ? charsPerLine * 2 - 1 : charsPerLine * 2).join('')
      + (characters.length > charsPerLine * 2 ? '…' : ''));
  }
  return lines;
}
