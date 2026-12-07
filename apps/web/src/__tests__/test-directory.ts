/** 模拟 File System Access API 的目录，支持曲谱/录音子目录、二进制文件与失败注入。 */
export class TestDirectory {
  readonly files = new Map<string, string>();
  readonly blobs = new Map<string, Blob>();
  readonly directories = new Map<string, TestDirectory>();
  readonly writes: string[] = [];
  readonly deletes: string[] = [];
  failWrites = false;
  failDeletes = false;

  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!this.files.has(name) && !this.blobs.has(name) && !options?.create) {
      throw new DOMException('NotFound', 'NotFoundError');
    }
    const content = this.blobs.get(name) ?? new Blob([this.files.get(name) ?? '']);
    return {
      kind: 'file', name,
      getFile: async () => ({
        text: () => content.text(),
        size: content.size,
        slice: (start?: number, end?: number, type?: string) => content.slice(start, end, type),
        arrayBuffer: () => content.arrayBuffer(),
      }),
      createWritable: async () => ({
        write: async (data: string | Blob) => {
          if (this.failWrites) throw new Error('NotAllowedError');
          this.writes.push(name);
          if (typeof data === 'string') {
            this.blobs.delete(name);
            this.files.set(name, data);
          } else {
            this.files.delete(name);
            this.blobs.set(name, data);
          }
        },
        close: async () => undefined,
      }),
    };
  }

  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    if (!this.directories.has(name) && !options?.create) throw new DOMException('NotFound', 'NotFoundError');
    if (!this.directories.has(name)) this.directories.set(name, new TestDirectory());
    return this.directories.get(name)!;
  }

  async removeEntry(name: string, options?: { recursive?: boolean }) {
    if (this.failDeletes) throw new Error('NotAllowedError');
    if (this.files.has(name) || this.blobs.has(name)) {
      this.deletes.push(name);
      this.files.delete(name);
      this.blobs.delete(name);
      return;
    }
    if (this.directories.has(name)) {
      if (!options?.recursive) throw new DOMException('Directory not empty', 'InvalidModificationError');
      this.deletes.push(name);
      this.directories.delete(name);
      return;
    }
    throw new DOMException('NotFound', 'NotFoundError');
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<[string, unknown]> {
    for (const name of new Set([...this.files.keys(), ...this.blobs.keys()])) {
      yield [name, await this.getFileHandle(name)];
    }
    for (const name of [...this.directories.keys()]) {
      yield [name, { kind: 'directory', name }];
    }
  }
}
