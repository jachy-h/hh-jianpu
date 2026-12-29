import { Upload } from 'lucide-react';
import '../features/recording-enhancement/studio.css';
import { isWebM } from '../features/recording-enhancement/webm';
import { Button } from '../components/ui/shadcn';
import Select from '../components/ui/Select';
import { useEffect, useState } from 'react';
import { LabHeader } from '../components/Labs/LabHeader';
import { Listening } from '../features/recording-enhancement/Listening';
import { useRecordingOutput } from '../features/recording-enhancement/RecordingOutput';
import { loadAllRecordingClips, type StoredRecording } from '../services/recordings';

function Preview({ clip }: { clip: { id: string; blob: Blob; fileName?: string } }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const original = URL.createObjectURL(clip.blob);
    setUrl(original);
    return () => URL.revokeObjectURL(original);
  }, [clip.blob]);
  const output = useRecordingOutput({ ...clip, url });
  if (output.report && output.enhanced && url) {
    return <Listening original={output.previewUrl ?? url} enhanced={output.enhanced} report={output.report} download={output.download} />;
  }
  const failure = isWebM(clip.blob)
    ? '无法读取 WebM 音轨，请确认文件包含声音且浏览器支持该编码。'
    : '无法分析，请检查音频格式或更换文件。';
  return (
    <>
      <p role="status">{output.failed ? failure : '正在增强并分析六项音质指标…'}</p>
      {output.failed && url && <audio className="w-full" controls src={url} aria-label="试听原声" />}
    </>
  );
}

export default function RecordingEnhancementLabPage() {
  const [clips, setClips] = useState<StoredRecording[]>([]);
  const [version, setVersion] = useState(0);
  const [upload, setUpload] = useState<File>();
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('正在读取练习录音…');
  useEffect(() => {
    let active = true;
    void loadAllRecordingClips().then(records => {
      if (!active) return;
      setClips(records);
      setStatus('暂无练习录音，可直接上传本地音频。');
    }).catch(() => {
      if (active) setStatus('读取录音失败，请刷新页面重试。');
    });
    return () => { active = false; };
  }, []);

  const clip = upload ? { id: upload.name, blob: upload, fileName: upload.name } : clips[index];
  return (
    <main className="lab-shell sound-lab">
      <LabHeader title="声音增强" description="试听原声和增强版，听完查看音质报告。音频仅在本机处理。" />
      <section className="sound-body">
        <div className={clip ? 'sound-source' : 'sound-source is-empty'}>
          {!clip && <>
            <svg className="sound-art" viewBox="0 0 480 110" aria-hidden="true">
              {Array.from({ length: 80 }, (_, i) => {
                const height = 4 + Math.sin(i / 79 * Math.PI) * (25 + 21 * Math.sin(i / 4) + 17 * Math.cos(i * 2) + 22 * Math.abs(Math.cos(i)));
                return <rect key={i} x={i * 6} y={55 - height / 2} width="4" height={height} rx="2"
                  fill={i < 40 ? 'var(--original)' : 'var(--processed)'} />;
              })}
            </svg>
            <h2>听听增强前后的区别</h2>
            <p>支持 WebM、MP3、WAV、M4A 等格式，WebM 仅分析主音轨。</p>
          </>}
          <label className="sound-upload">
            <Upload size={17} />
            {upload ? '更换音频' : '上传本地音频'}
            <input type="file" accept="audio/*,audio/webm,video/webm,.m4a,.wav,.mp3,.flac,.ogg,.webm"
              className="absolute inset-0 w-full cursor-pointer opacity-0"
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                if (file) { setUpload(file); setVersion(value => value + 1); }
                event.currentTarget.value = '';
              }} />
          </label>
        {upload ? (
          <div className="sound-file">
            <span className="break-all">{upload.name}</span>
            <Button variant="unstyled" size={null} type="button" className="shrink-0 text-link" onClick={() => setUpload(undefined)}>
              {clips.length ? '返回练习录音' : '移除文件'}
            </Button>
          </div>
        ) : clip ? (
          <div className="sound-file">
            练习录音
            <Select ariaLabel="练习录音" value={String(index)} onChange={value => setIndex(Number(value))}
              options={clips.map((item, i) => ({
                value: String(i),
                label: `${new Date(item.createdAt).toLocaleString()} · ${Math.round(item.durationSec)} 秒`,
              }))} />
          </div>
        ) : <p role="status">{status}</p>}
        </div>
        {clip && <Preview key={upload ? `file-${version}` : clip.id} clip={clip} />}
      </section>
    </main>
  );
}
