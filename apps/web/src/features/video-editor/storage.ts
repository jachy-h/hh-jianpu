import { schema, create, type Project } from '@hh-jianpu/video-core';
export type Asset = Project['assets'][number];
const temporary = new Map<string, Blob>();
const uuid = () => crypto.randomUUID();
const db = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('hh-video-projects', 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore('projects', { keyPath: 'projectId' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
async function transact<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
) {
  const conn = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = conn.transaction('projects', mode);
      const req = run(tx.objectStore('projects'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () =>
        reject(tx.error ?? Error('此项目已在其他标签页更新，请重新打开'));
    });
  } finally {
    conn.close();
  }
}
export async function recent() {
  const list: Project[] = await transact('readonly', (s) => s.getAll());
  return list.sort((a, b) => b.modified - a.modified);
}
export async function loadProject(id: string) {
  return schema.parse(await transact('readonly', (s) => s.get(id)));
}
export async function persist(p: Project) {
  const next = schema.parse({
    ...p,
    modified: Date.now(),
    revision: p.revision + 1,
  });
  await transact('readwrite', (s) => {
    const req = s.get(p.projectId);
    req.onsuccess = () => {
      if ((req.result?.revision ?? 0) !== p.revision) {
        s.transaction.abort();
        return;
      }
      s.put(next);
    };
    return req;
  });
  return next;
}
export async function newProject() {
  return persist({
    ...create(uuid()),
    name: '演奏 ' + new Date().toLocaleString('zh-CN', { hour12: false }),
  });
}
async function root() {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(
    'hh-video',
    { create: true },
  );
}
async function folder(id: string) {
  return (await root()).getDirectoryHandle(id, { create: true });
}
export async function removeProject(p: Project) {
  await transact('readwrite', (s) => s.delete(p.projectId));
  await (
    await root()
  )
    .removeEntry(p.projectId, { recursive: true })
    .catch(() => {});
  for (const a of p.assets) temporary.delete(p.projectId + a.id);
}
export async function storeFile(id: string, key: string, file: Blob) {
  try {
    const handle = await (
      await folder(id)
    ).getFileHandle(key, { create: true });
    const writable = await handle.createWritable();
    await file.stream().pipeTo(writable);
    temporary.delete(id + key);
  } catch {
    temporary.set(id + key, file);
  }
}
export function hasTemporary(p: Project) {
  return p.assets.some((a) => temporary.has(p.projectId + a.id));
}
export async function readFile(id: string, key: string): Promise<Blob> {
  const fallback = temporary.get(id + key);
  if (fallback) return fallback;
  const f = await (await (await folder(id)).getFileHandle(key)).getFile();
  if (!f.size) throw Error('素材未保存');
  return f;
}
export async function missingFiles(p: Project) {
  const missing: Asset[] = [];
  for (const a of p.assets)
    try {
      await readFile(p.projectId, a.id);
    } catch {
      missing.push(a);
    }
  return missing;
}
export async function allFiles(p: Project) {
  const files = new Map<string, Blob>();
  for (const a of p.assets)
    try {
      files.set(a.id, await readFile(p.projectId, a.id));
    } catch {
      throw Error('请重新关联 ' + a.name);
    }
  return files;
}
export function download(data: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name.replace(/[\\/:*?"<>|]/g, '-');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function backup(p: Project) {
  const { ZipWriter, BlobWriter, BlobReader, TextReader } =
    await import('@zip.js/zip.js');
  // Do not include removed footage or superseded page images in a shared backup.
  const active = new Set([
    ...p.clips.map((c) => c.asset),
    ...Object.values(p.sheets)
      .flat()
      .map((pg) => pg.asset),
  ]);
  p = { ...p, assets: p.assets.filter((a) => active.has(a.id)) };
  const zip = new ZipWriter(new BlobWriter('application/zip'), {
    level: 0,
    useWebWorkers: false,
  });
  await zip.add('project.json', new TextReader(JSON.stringify(p)));
  for (const [id, file] of await allFiles(p))
    await zip.add(id, new BlobReader(file));
  download(await zip.close(), p.name + '.hhvideo');
}
export async function restore(file: File) {
  const { ZipReader, BlobReader, BlobWriter, TextWriter } =
    await import('@zip.js/zip.js');
  const zip = new ZipReader(new BlobReader(file), {
    useWebWorkers: false,
    checkSignature: true,
  });
  try {
    const entries = new Map(
      (await zip.getEntries()).map((e) => [e.filename, e]),
    );
    function entry(name: string, max: number) {
      const e = entries.get(name);
      if (
        !e ||
        e.directory ||
        e.compressionMethod !== 0 ||
        e.uncompressedSize > max ||
        e.compressedSize !== e.uncompressedSize
      )
        throw Error('项目包缺少有效文件 ' + name);
      return e;
    }
    const p = schema.parse(
      JSON.parse(
        await entry('project.json', 16000000).getData(new TextWriter()),
      ),
    );
    if (
      (p.defaultSheet && !p.sheets[p.defaultSheet]) ||
      new Set(p.assets.map((a) => a.id)).size !== p.assets.length ||
      new Set(p.clips.map((c) => c.id)).size !== p.clips.length ||
      p.clips.some(
        (c) =>
          (c.sheet && !p.sheets[c.sheet]) ||
          !p.assets.some(
            (a) =>
              a.kind === 'video' &&
              a.id === c.asset &&
              c.end <= a.duration &&
              c.end > c.start,
          ) ||
          c.cues.some((q) => q.at < c.start || q.at >= c.end),
      ) ||
      Object.values(p.sheets)
        .flat()
        .some(
          (pg) =>
            !p.assets.some((a) => a.kind === 'image' && a.id === pg.asset),
        )
    )
      throw Error('项目引用无效');
    p.projectId = uuid();
    p.revision = 0;
    try {
      for (const a of p.assets) {
        const blob = await entry(a.id, file.size).getData(new BlobWriter());
        await storeFile(p.projectId, a.id, blob);
      }
      return await persist(p);
    } catch (e) {
      await removeProject(p).catch(() => {});
      throw e;
    }
  } finally {
    await zip.close();
  }
}
