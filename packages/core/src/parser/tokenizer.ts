// ============================================================
// Tokenizer — 将简谱文本拆分为 Token 流
// ============================================================

export type TokenType =
  | 'FRONTMATTER_SEPARATOR' // --- (YAML frontmatter separator)
  | 'METADATA_KEY'   // 标题:, 调号:, 拍号:, 速度:
  | 'METADATA_VALUE' // 元信息值
  | 'NOTE'           // 1-7
  | 'REST'           // 0
  | 'TIE'            // -
  | 'REPEAT_BOTH'    // :||: 结束并开始反复
  | 'REPEAT_START'   // ||: 前反复
  | 'REPEAT_END'     // :|| 后反复
  | 'BARLINE'        // |
  | 'TIME_SIGNATURE' // @3/4@ 变拍号标记
  | 'OCTAVE_UP'      // ' (高八度标记)
  | 'OCTAVE_DOWN'    // , (低八度标记)
  | 'UNDERLINE'      // / (减时线)
  | 'DOT'            // . 后缀（附点）
  | 'FOLK'
  | 'STACCATO'       // ! 短顿音后缀
  | 'SHARP'          // #
  | 'FLAT'           // b (在音符前)
  | 'SLUR_START'     // ( 圆滑线开始
  | 'SLUR_END'       // ) 圆滑线结束
  | 'INTRO_START'    // [ 前奏开始（渲染为小括号，不占歌词位）
  | 'INTRO_END'      // ] 前奏结束
  | 'BREATH'         // v 换气记号
  | 'GRACE_PREFIX'   // ^ 倚音前缀
  | 'TRILL'          // ~ 波音、tr 持续颤音
  | 'MELODY_MARKER'  // Q 旋律标记
  | 'LYRICS_MARKER'  // C 歌词标记
  | 'LYRICS_TEXT'    // 歌词内容
  | 'NEWLINE'        // 换行
  | 'EOF'            // 结束
  | 'ERROR';         // 无法识别

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  column: number;
  offset: number;
  /** 此 token 前是否有空格/制表符（用于连音组分隔判断） */
  hasSpaceBefore?: boolean;
  /** 歌词段号，从 1 开始。 */
  lyricVerse?: number;
}

/** 元信息关键字映射 - 用于识别元信息行 */
const METADATA_KEYS = new Set(['标题', '调号', '拍号', '速度', 'title', 'key', 'time', 'tempo', '声部']);

/**
 * 将简谱源文本分词为 Token 数组
 */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let pos = 0;
  let line = 1;
  let column = 1;

  // 先按行处理元信息头
  const lines = source.split('\n');
  let bodyStartLine = 0;

  // 检查是否使用 YAML frontmatter 格式 (以 --- 开头)
  const isFrontmatterFormat = lines[0] && lines[0].trim() === '---';

  if (isFrontmatterFormat) {
    // 解析 YAML frontmatter 格式
    tokens.push({
      type: 'FRONTMATTER_SEPARATOR',
      value: '---',
      line: 1,
      column: 1,
      offset: 0,
    });
    pos += lines[0].length + 1;
    line = 2;

    // 查找结束的 ---
    let frontmatterEndLine = -1;
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---') {
        frontmatterEndLine = i;
        break;
      }
    }

    // 解析 frontmatter 内容
    if (frontmatterEndLine > 1) {
      for (let i = 1; i < frontmatterEndLine; i++) {
        const lineText = lines[i];
        const trimmedLine = lineText.trim();

        // 跳过空行、# 注释、// 注释
        if (trimmedLine === '' || trimmedLine.startsWith('#') || trimmedLine.startsWith('//')) {
          // 空行或注释，跳过
          pos += lines[i].length + 1;
          line++;
          continue;
        }

        const metaMatch = trimmedLine.match(/^([\u4e00-\u9fa5a-zA-Z]+)\s*[:：]\s*(.+)$/);
        if (metaMatch) {
          const key = metaMatch[1];
          const lowerKey = key.toLowerCase();
          // 所有 key: value 形式的行都识别为元信息
          const isMetadataKey = METADATA_KEYS.has(lowerKey) || !['title', 'key', 'time', 'tempo', '标题', '调号', '拍号', '速度'].includes(lowerKey);
          
          if (isMetadataKey) {
            // 计算 key 在原始行中的位置
            const keyStartCol = lineText.indexOf(key) + 1;
            const keyOffset = pos + lineText.indexOf(key);

            tokens.push({
              type: 'METADATA_KEY',
              value: key,
              line: i + 1,
              column: keyStartCol,
              offset: keyOffset,
            });

            // 计算 value 在原始行中的位置
            const valueStartIdx = trimmedLine.indexOf(metaMatch[2]);
            const valueStartCol = lineText.indexOf(trimmedLine) + valueStartIdx + 1;
            const valueOffset = pos + lineText.indexOf(trimmedLine) + valueStartIdx;

            tokens.push({
              type: 'METADATA_VALUE',
              value: metaMatch[2].trim(),
              line: i + 1,
              column: valueStartCol,
              offset: valueOffset,
            });
          }
        }

        pos += lines[i].length + 1;
        line++;
      }

      // 添加结束的 ---
      tokens.push({
        type: 'FRONTMATTER_SEPARATOR',
        value: '---',
        line: frontmatterEndLine + 1,
        column: 1,
        offset: pos,
      });
      pos += lines[frontmatterEndLine].length + 1;
      bodyStartLine = frontmatterEndLine + 1;
      line = bodyStartLine + 1;
    } else {
      // 未找到结束的 ---，从第一行后开始
      bodyStartLine = 1;
    }
  } else {
    // 解析旧格式（无 --- 包裹）
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i].trim();
      if (lineText === '') {
        if (tokens.some(t => t.type === 'METADATA_KEY')) {
          bodyStartLine = i + 1;
          break;
        }
        continue;
      }

      const metaMatch = lineText.match(/^([\u4e00-\u9fa5a-zA-Z]+)\s*[:：]\s*(.+)$/);
      if (metaMatch) {
        const key = metaMatch[1].toLowerCase();
        if (METADATA_KEYS.has(key) || METADATA_KEYS.has(metaMatch[1])) {
          tokens.push({
            type: 'METADATA_KEY',
            value: metaMatch[1],
            line: i + 1,
            column: 1,
            offset: pos,
          });
          tokens.push({
            type: 'METADATA_VALUE',
            value: metaMatch[2].trim(),
            line: i + 1,
            column: metaMatch[1].length + 2,
            offset: pos + metaMatch[1].length + 1,
          });
          bodyStartLine = i + 1;
        } else {
          break;
        }
      } else {
        break;
      }
    }
  }

  // 解析音符主体
  const bodyLines = lines.slice(bodyStartLine);
  line = bodyStartLine + 1;

  // 计算 bodyLines 在原始源文本中的起始 offset（元信息行每行 length + \n）
  pos = 0;
  for (let i = 0; i < bodyStartLine; i++) {
    pos += lines[i].length + 1;
  }

  for (const bodyLine of bodyLines) {
    column = 1;
    let hasSpaceBeforeNext = true; // 跟踪是否遇到过空格
    
    // 检测旋律行（Q 开头）- 跳过 Q 标记但继续解析音符
    let contentOffset = 0; // lineContent[0] 在 bodyLine 中的偏移量
    let lineContent = bodyLine;
    const melodyMarker = bodyLine.match(/^[ \t]*([QP])(?:\[([^\]]*)\])?(?=\s|$)/);
    if (melodyMarker) {
      const markerOffset = bodyLine.indexOf(melodyMarker[1]);
      const markerText = melodyMarker[0].trimStart();
      tokens.push({ type: 'MELODY_MARKER', value: melodyMarker[2] ?? melodyMarker[1], line,
        column: markerOffset + 1, offset: pos + markerOffset });
      contentOffset = markerOffset + markerText.length;
      lineContent = bodyLine.slice(contentOffset);
    }

    const lyricsMarker = bodyLine.match(/^[ \t]*C([1-9]\d?)?(?:\[([^\]]*)\])?(?=\s|$)/);
    if (lyricsMarker) {
      const markerOffset = bodyLine.indexOf('C');
      const lyricsStart = lyricsMarker[0].length;
      const lyricsText = bodyLine.slice(lyricsStart).trim();
      tokens.push({ type: 'LYRICS_MARKER', value: lyricsMarker[2] ?? 'C', lyricVerse: Number(lyricsMarker[1] ?? 1), line,
        column: markerOffset + 1, offset: pos + markerOffset });
      if (lyricsText) {
        const textOffset = bodyLine.indexOf(lyricsText, lyricsStart);
        tokens.push({ type: 'LYRICS_TEXT', value: lyricsText, line,
          column: textOffset + 1, offset: pos + textOffset });
      }
      tokens.push({ type: 'NEWLINE', value: '\n', line, column: bodyLine.length + 1, offset: pos + bodyLine.length });
      line++;
      pos += bodyLine.length + 1;
      continue;
    }

    // 解析音符内容（使用处理后的 lineContent）
    // baseOffset：lineContent[i] 在原始源文本中的实际字节偏移
    const baseOffset = pos + contentOffset;
    column = contentOffset + 1;
    for (let i = 0; i < lineContent.length; i++) {
      const ch = lineContent[i];

      // 记录空格
      if (ch === ' ' || ch === '\t') {
        hasSpaceBeforeNext = true;
        column++;
        continue;
      }

      if (ch === '{') {
        const value = lineContent.slice(i).match(/^[{][^{} |]*[}]?/)![0];
        tokens.push({ type: 'FOLK', value, line, column, offset: baseOffset + i, hasSpaceBefore: hasSpaceBeforeNext });
        i += value.length - 1;
        column += value.length;
        hasSpaceBeforeNext = false;
        continue;
      }
      // 反复记号必须优先于普通小节线按最长匹配识别。
      if (lineContent.startsWith(':||:', i)) {
        tokens.push({ type: 'REPEAT_BOTH', value: ':||:', line, column, offset: baseOffset + i, hasSpaceBefore: hasSpaceBeforeNext });
        hasSpaceBeforeNext = false;
        i += 3;
        column += 3;
      } else if (lineContent.startsWith('||:', i) || lineContent.startsWith(':||', i)) {
        const value = lineContent.slice(i, i + 3);
        tokens.push({ type: value === '||:' ? 'REPEAT_START' : 'REPEAT_END', value,
          line, column, offset: baseOffset + i, hasSpaceBefore: hasSpaceBeforeNext });
        hasSpaceBeforeNext = false;
        i += 2;
        column += 2;
      }
      // 音符 1-7
      else if (ch >= '1' && ch <= '7') {
        tokens.push({ 
          type: 'NOTE', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 休止符
      else if (ch === '0') {
        tokens.push({ 
          type: 'REST', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 延长线
      else if (ch === '-') {
        tokens.push({ 
          type: 'TIE', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 小节线
      else if (ch === '|') {
        const value = lineContent.startsWith('||', i) ? '||' : '|';
        tokens.push({ 
          type: 'BARLINE', 
          value,
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
        i += value.length - 1;
        column += value.length - 1;
      }
      // 圆滑线开始
      else if (ch === '(') {
        tokens.push({ 
          type: 'SLUR_START', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 圆滑线结束
      else if (ch === ')') {
        tokens.push({ 
          type: 'SLUR_END', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 前奏开始
      else if (ch === '[') {
        tokens.push({
          type: 'INTRO_START',
          value: ch,
          line,
          column,
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext
        });
        hasSpaceBeforeNext = false;
      }
      // 前奏结束
      else if (ch === ']') {
        tokens.push({
          type: 'INTRO_END',
          value: ch,
          line,
          column,
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext
        });
        hasSpaceBeforeNext = false;
      }
      // 高八度（'）可以在数字或下划线后面
      else if (ch === "'") {
        // 向后查找：跳过连续的单引号
        let lookAhead = i + 1;
        while (lookAhead < lineContent.length && lineContent[lookAhead] === "'") {
          lookAhead++;
        }
        
        // 向前查找：检查前面是否有数字或下划线（可能跳过其他单引号）
        let lookBehind = i - 1;
        while (lookBehind >= 0 && lineContent[lookBehind] === "'") {
          lookBehind--;
        }
        const prevCh = lookBehind >= 0 ? lineContent[lookBehind] : '';
        
        // 在数字或减时线后面，才是高八度标记
        const isSuffix = (prevCh >= '1' && prevCh <= '7') || prevCh === '/';
        const isPrefix = !isSuffix && (lookBehind < 0 || /[\s|(^~#b]/.test(prevCh));
        if (isSuffix || isPrefix) {
          tokens.push({ 
            type: 'OCTAVE_UP', 
            value: ch, 
            line, 
            column, 
            offset: baseOffset + i,
            hasSpaceBefore: hasSpaceBeforeNext 
          });
          hasSpaceBeforeNext = false;
        }
        else {
          tokens.push({ type: 'ERROR', value: ch, line, column, offset: baseOffset + i });
        }
      }
      // 减时线
      else if (ch === '/') {
        tokens.push({ 
          type: 'UNDERLINE', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 变拍号标记 @3/4@；@ 没有其他含义，不需要额外边界。
      else if (ch === '@') {
        const marker = lineContent.slice(i).match(/^@([^@\s]+)@/);
        if (marker) {
          tokens.push({
            type: 'TIME_SIGNATURE',
            value: marker[1].replace(/／/g, '/'),
            line,
            column,
            offset: baseOffset + i,
            hasSpaceBefore: hasSpaceBeforeNext,
          });
          const length = marker[0].length;
          i += length - 1;
          column += length - 1;
          hasSpaceBeforeNext = false;
        } else {
          tokens.push({ type: 'ERROR', value: ch, line, column, offset: baseOffset + i, hasSpaceBefore: hasSpaceBeforeNext });
          hasSpaceBeforeNext = false;
        }
      }
      // 升号
      else if (ch === '#') {
        tokens.push({ 
          type: 'SHARP', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 短顿音
      else if (ch === '!') {
        tokens.push({ type: 'STACCATO', value: ch, line, column, offset: baseOffset + i, hasSpaceBefore: hasSpaceBeforeNext });
        hasSpaceBeforeNext = false;
      }
      // 逗号：低八度标记（可以在数字或下划线后面）
      else if (ch === ',') {
        // 向前查找：检查前面是否有数字或下划线（可能跳过其他逗号）
        let lookBehind = i - 1;
        while (lookBehind >= 0 && lineContent[lookBehind] === ',') {
          lookBehind--;
        }
        const prevCh = lookBehind >= 0 ? lineContent[lookBehind] : '';
        
        // 在数字或减时线后面，才是低八度标记
        if ((prevCh >= '1' && prevCh <= '7') || prevCh === '/') {
          tokens.push({ 
            type: 'OCTAVE_DOWN', 
            value: ch, 
            line, 
            column, 
            offset: baseOffset + i,
            hasSpaceBefore: hasSpaceBeforeNext 
          });
          hasSpaceBeforeNext = false;
        }
        else {
          tokens.push({ type: 'ERROR', value: ch, line, column, offset: baseOffset + i });
        }
      }
      // 点号：附点或其他用途（下波音等）
      else if (ch === '.') {
        let prefixEnd = i;
        while (prefixEnd < lineContent.length && lineContent[prefixEnd] === '.') prefixEnd++;
        const hasNoteAfterPrefix = prefixEnd < lineContent.length && lineContent[prefixEnd] >= '1' && lineContent[prefixEnd] <= '7';
        let prefixStart = i;
        while (prefixStart > 0 && lineContent[prefixStart - 1] === '.') prefixStart--;
        const hasPrefixBoundary = prefixStart === 0 || /[\s|(^]/.test(lineContent[prefixStart - 1]);
        if (hasNoteAfterPrefix && hasPrefixBoundary) {
          tokens.push({
            type: 'OCTAVE_DOWN',
            value: ch,
            line,
            column,
            offset: baseOffset + i,
            hasSpaceBefore: hasSpaceBeforeNext,
          });
          hasSpaceBeforeNext = false;
        } else {
        tokens.push({ 
          type: 'DOT', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
        }
      }
      // 降号
      else if (ch === 'b') {
        const nextCh = i + 1 < lineContent.length ? lineContent[i + 1] : '';
        if (nextCh >= '1' && nextCh <= '7') {
          tokens.push({ 
            type: 'FLAT', 
            value: ch, 
            line, 
            column, 
            offset: baseOffset + i,
            hasSpaceBefore: hasSpaceBeforeNext 
          });
          hasSpaceBeforeNext = false;
        } else {
          tokens.push({ type: 'ERROR', value: ch, line, column, offset: baseOffset + i });
        }
      }
      // 换气记号
      else if (ch === 'v' || ch === 'V') {
        tokens.push({ 
          type: 'BREATH', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 波音记号
      else if (lineContent.startsWith('tr', i)) {
        tokens.push({ type: 'TRILL', value: 'tr', line, column, offset: baseOffset + i, hasSpaceBefore: hasSpaceBeforeNext });
        hasSpaceBeforeNext = false;
        i++;
        column++;
      }
      else if (ch === '~') {
        tokens.push({ 
          type: 'TRILL', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 倚音前缀
      else if (ch === '^') {
        tokens.push({ 
          type: 'GRACE_PREFIX', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }
      // 其它字符忽略或标记错误
      else {
        tokens.push({ 
          type: 'ERROR', 
          value: ch, 
          line, 
          column, 
          offset: baseOffset + i,
          hasSpaceBefore: hasSpaceBeforeNext 
        });
        hasSpaceBeforeNext = false;
      }

      column++;
    }

    tokens.push({ type: 'NEWLINE', value: '\n', line, column, offset: pos + bodyLine.length });
    pos += bodyLine.length + 1;
    line++;
  }

  tokens.push({ type: 'EOF', value: '', line, column: 1, offset: pos });
  return tokens;
}
