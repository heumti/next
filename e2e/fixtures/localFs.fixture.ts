import { expect, Page } from '@playwright/test';

/**
 * In-memory File System Access API for headless Chromium, so specs exercise the real
 * window.showDirectoryPicker / FileSystemDirectoryHandle code paths of the main-screen data folder
 * (그림일기 -> <root>/diary, 독서토론 -> <root>/bookclub).
 * The tree is exposed as window.__VISITOR_LOCAL_FS__ ({ kind, name, children | content: Uint8Array }).
 * It lives in page memory, so keep navigation inside the SPA after picking the folder.
 */
export async function installMockLocalFs(page: Page, rootName: string) {
  await page.addInitScript((name: string) => {
    type FileNode = { kind: 'file'; name: string; content: Uint8Array; lastModified: number };
    type DirNode = { kind: 'directory'; name: string; children: Record<string, FileNode | DirNode> };
    const rootTree: DirNode = { kind: 'directory', name, children: {} };
    (window as unknown as Record<string, unknown>).__VISITOR_LOCAL_FS__ = rootTree;

    function makeFileHandle(node: FileNode) {
      return {
        kind: 'file',
        name: node.name,
        async getFile() {
          return new File([node.content], node.name, { lastModified: node.lastModified });
        },
        async createWritable() {
          const chunks: BlobPart[] = [];
          return {
            async write(chunk: BlobPart) {
              chunks.push(chunk);
            },
            async close() {
              node.content = new Uint8Array(await new Blob(chunks).arrayBuffer());
              node.lastModified = Date.now() + Math.random();
            },
          };
        },
      };
    }

    function makeHandle(node: FileNode | DirNode): any {
      return node.kind === 'directory' ? makeDirHandle(node) : makeFileHandle(node);
    }

    function makeDirHandle(node: DirNode): any {
      return {
        kind: 'directory',
        name: node.name,
        async queryPermission() {
          return 'granted';
        },
        async requestPermission() {
          return 'granted';
        },
        async getDirectoryHandle(childName: string, opts?: { create?: boolean }) {
          if (!node.children[childName]) {
            if (!opts?.create) throw new DOMException('Not found', 'NotFoundError');
            node.children[childName] = { kind: 'directory', name: childName, children: {} };
          }
          return makeHandle(node.children[childName]);
        },
        async getFileHandle(childName: string, opts?: { create?: boolean }) {
          if (!node.children[childName]) {
            if (!opts?.create) throw new DOMException('Not found', 'NotFoundError');
            node.children[childName] = {
              kind: 'file',
              name: childName,
              content: new Uint8Array(),
              lastModified: Date.now(),
            };
          }
          return makeHandle(node.children[childName]);
        },
        async removeEntry(childName: string) {
          delete node.children[childName];
        },
        async *values() {
          for (const child of Object.values(node.children)) yield makeHandle(child);
        },
        async *entries() {
          for (const child of Object.values(node.children)) yield [child.name, makeHandle(child)];
        },
      };
    }

    (window as unknown as Record<string, unknown>).showDirectoryPicker = async () =>
      makeDirHandle(rootTree);
  }, rootName);
}

/** On the dashboard: choose the data folder and wait until diary/bookclub sub folders exist. */
export async function pickMainDataFolder(page: Page, rootName: string) {
  const card = page.getByTestId('data-directory-settings');
  await expect(card).toBeVisible();
  await page.getByTestId('data-directory-pick-btn').click();
  await expect(page.getByTestId('data-directory-status')).toContainText(rootName);
  await expect(card).toContainText(`${rootName}/diary`);
  await expect(card).toContainText(`${rootName}/bookclub`);
}
