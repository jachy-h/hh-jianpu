import React from 'react';
import { Accordion, AccordionItem } from '../components/ui/Accordion';

const questions = {
  harmonica: [
    { title: '怎么吹准孔？', answer: <p>在练习模式里看当前音符的孔位与吹吸提示，吹奏后等待音准读数稳定；偏高时放松气流，偏低时保持孔位并适当集中气流，反复对照孔位图和音准尺。</p> },
    { title: '吹和吸怎么分？', answer: <p>孔位图上面一行是吹、下面一行是吸；简谱数字本身只表示音阶，具体孔位和吹吸要查指法图。</p> },
    { title: '推键什么时候按？', answer: <p>音高前面有 <code>#</code> 或孔位图显示“按推键”时按住推键；不需要升半音时松开。</p> },
    { title: '支持 10 孔或 24 孔口琴吗？', answer: <p>当前只支持 12 孔半音阶口琴（C 调）。10 孔、24 孔或其他口琴的指法尚未收录。</p> },
  ],
  xiao: [
    { title: '八孔洞箫和六孔笛子有什么区别？', answer: <p>洞箫通常用八孔（七孔正面、一孔背面），笛子多为六孔；两者的指法、吹口和音色不同，教室里的指法图不能混用。</p> },
    { title: '筒音作 5 是什么意思？', answer: <p>八个音孔全部按住时的筒音，在简谱 <code>1=G</code> 中对应低音 5（D4）。</p> },
    { title: '背孔怎么按？', answer: <p>背面的第 8 孔由拇指按住或打开，指法图用数字 8 标出；先把背孔和正面孔的位置对应清楚，再看图练习。</p> },
    { title: '为什么有些高音要超吹？', answer: <p>高音区继续使用较低音区的指法，通过气息和风口控制进入高八度；每个音的具体指法以指法图和练习提示为准。</p> },
    { title: '支持大 G 调低音笛或其他调吗？', answer: <p>当前只支持八孔 G 调洞箫；其他调性和大 G 调七孔低音笛暂未收录。</p> },
  ],
};

export const InstrumentFaq: React.FC<{ readonly instrument: keyof typeof questions }> = ({ instrument }) => (
  <Accordion type="multiple" className="classroom-faq">
    {questions[instrument].map(({ title, answer }) => (
      <AccordionItem key={title} value={title} title={title}>{answer}</AccordionItem>
    ))}
  </Accordion>
);
