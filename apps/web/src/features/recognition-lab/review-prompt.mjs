export function reviewPrompt(draft, messages) {
  return `根据图片复核一行简谱。只返回一行以 Q 加空格开头的哈哈简谱旋律源码。
独立上点写音符后的撇号，下点写逗号，右点才是附点。音符上方的圆滑线写半角圆括号 ()，按完整走向判断起止音。
音符左右印出的小括号表示前奏、过门或尾奏，写成半角方括号，例如原图 (1 2 3 4) 写 [1 2 3 4]。组内的圆滑线仍写 ()，例如 [(1 2) 3 4]。
圆滑线和八度点可以同时存在。减时线紧跟音符写 / 或 //，共享减时线的音符之间不加空格。
保留原图的小节线、反复、音符与时值。不要为凑拍补音或补休止。
只按图更正当前行，若有跨行圆滑线或前奏、过门、尾奏的端点，保留当前行原有的对应括号。
当前源码：${draft}
本地提示：${messages.join('；') || '检查这一行的音高、时值与圆滑线。'}`;
}

export function reviewLine(text) {
  if (typeof text !== "string") throw new Error("云端没有返回谱行。");
  const line = text.split(/\r?\n/).map(line => line.trim()).filter(line => /^Q(?:\s|[：:])/.test(line));
  if (line.length !== 1) throw new Error('云端没有返回唯一的谱行，请重试或手动核对。');
  const source = line[0].replace(/^Q(?:[：:]\s*|\s+)/, 'Q ');
  if (!/^Q [-0-7#b.,'/()[\]~^!vV |:]+$/.test(source) || !/[0-7]/.test(source)) {
    throw new Error('云端返回了无法作为旋律使用的记号。');
  }
  return source;
}
