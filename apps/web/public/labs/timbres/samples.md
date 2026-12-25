# Labs 实录音色来源

网页使用实录单音。标有循环点的采样可随曲谱延长。

- 口琴：[Harmonica multisample notes](https://freesound.org/people/j_e_f_f_g/packs/20090/)，j_e_f_f_g，CC0。选取六个单音，转为单声道并校准音高和循环点。
- C 调口琴：使用 VCSL Hohner Super 64 半音阶口琴的 Normal 持续音（CC0），按实测音高映射并交叉淡化循环接点。
- 洞箫：xserra 的 [xiao-1.wav](https://freesound.org/people/xserra/sounds/161912/)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。从独奏录音剪取八个单音，转为单声道，校准音高并交叉淡化循环接点。
- 笛子：f-r-a-g-i-l-e 的 [Dizi Flute Chops 2](https://freesound.org/people/f-r-a-g-i-l-e/sounds/594071/)，CC0。从录音选取六个单音，转为单声道并校准音高和循环点。
- 古典吉他：[FreePats Spanish Classical Guitar](https://github.com/freepats/spanish-classical-guitar)，samples 目录的自然音（CC0）。
- 小提琴：[VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE)，Strings/Solo Violin/Arco Vib 的弱奏采样（CC0）。

钢琴复用项目的自然钢琴音色。

## 一键伴奏实验室

- 古筝（guzheng）来自 Pufermufin 的 [LOVELY CHINESE GUZHENG PLUCKED.wav](https://freesound.org/people/Pufermufin/sounds/396868/)，[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。选取 D3、F3、G3、A3、C4、D4、F4、G4、A4、C5 十个拨弦音。
- 古琴（guqin）来自 RafaelCaro 的 [Guqin-open-strings.wav](https://freesound.org/people/RafaelCaro/sounds/176266/)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。选取 C2、D2、F2、G2、A2、C3、D3 七个散音。
- 两套采样取自 Freesound 的公开高质量 MP3 预览。按起音切分，衰减相邻弦余音及低频杂音，依谐波估算基频并校准至 A4 = 440 Hz，平衡响度并淡出，转为单声道 24 kHz、16 bit WAV。古筝保留原录音的自然衰减。古琴保留真实拨弦起音，从每根弦淡出前的录音提取泛音频率、振幅与相位，交叉淡入逐渐衰减的共鸣，补足至 2.55 秒。两套音源均不循环延音。
