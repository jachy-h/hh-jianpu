# V16 连唱采样

本目录使用本地 SoulX-Singer 和 M4Singer 参考音频，仅供非商业实验。先在 base 子目录依次运行 render.py、guided.py、build.py 生成单音库，再运行 pairs.py 和 legato.py 生成基础练声。返回本目录运行 render.py、extra.py 和 build.py 生成连唱库。将 base 下 v16-f、v16-m 的 FLAC 和 JSON 一起复制到 apps/web/public/labs/solfege。

两次练声采用不同起点和随机种子，女声 re 分别用 EY0 与 EH1。按稳定音高、音准与可用长度筛选，连续基频落稳附近定位元音，根据起音能量估算提前量，压缩保留相对句内力度。运行时按实际音程和变调幅度择优选样，直接使用片段内的原始音高变化。无需运行推理服务。

将两个 v16-*-pairs.flac 和同名 JSON 一并复制到 apps/web/public/labs/solfege。测试在 apps/web/src/__tests__/v16.test.ts。切勿把 takes 和 extra 原始练声打包到 Web。

仅为波形相关性至少 0.92、音高偏差不超过 55 音分且标准差不超过 18 音分的元音制作循环。循环前以 45 毫秒交叉淡化，最多补两个周期，超长音回退单音。
