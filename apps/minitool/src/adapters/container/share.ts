import { bounded } from './index';

/** 唤起小红书笔记编辑页，发布由用户决定。 */
export async function shareScoreToNote(name: string, image: string): Promise<void> {
  const bridge = window.xhs?.miniTool;
  if (typeof bridge?.postNote !== 'function') throw new Error('请在支持发布笔记的小红书客户端中使用');
  await bounded(bridge.postNote({
    title: Array.from(`哈哈简谱｜一起练《${name}》`).slice(0, 20).join(''),
    content: `今天用「哈哈简谱」练习《${name}》。选一首，慢慢练，一起来练习吧！\n#哈哈简谱 #简谱 #练琴日常`,
    mediaInfo: { image_resources: [{ url: image }] },
  }));
}
