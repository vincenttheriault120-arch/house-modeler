import { getSetting, setSetting } from './browserRepo';
import type { DirHandle } from './folderRepo';

/**
 * Picking and remembering the projects folder on this computer. The browser
 * keeps the folder handle (in IndexedDB), but asks again for permission after
 * a reload: that needs a click, so the home screen shows a Reconnect button.
 */

type Permission = 'granted' | 'denied' | 'prompt';

interface PermissionHandle extends DirHandle {
  queryPermission(o: { mode: 'readwrite' }): Promise<Permission>;
  requestPermission(o: { mode: 'readwrite' }): Promise<Permission>;
}

type PickerWindow = Window & {
  showDirectoryPicker?: (o: { id?: string; mode?: 'readwrite'; startIn?: string }) => Promise<PermissionHandle>;
};

const HANDLE_KEY = 'projectsFolder';

/**
 * Chrome can leave a remembered folder's permission check hanging, e.g. after
 * a reboot when the folder isn't reachable yet. Startup waits on that check, so
 * give up after a moment and let the person reconnect with a click instead of
 * showing a blank page.
 */
export const FOLDER_CHECK_MS = 3000;

/** Long enough to read and answer Chrome's "Allow" prompt. */
export const RECONNECT_MS = 30000;

export const NOT_ANSWERING =
  "Chrome isn't answering about this folder. Quit Chrome completely and reopen it, then try Reconnect again. " +
  'If the folder is on a cloud or external drive, check that the drive is available. Projects saved in this browser still open.';

export function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** Chrome and Edge on a computer; not Safari, Firefox or phones. */
export function folderSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as PickerWindow).showDirectoryPicker === 'function';
}

export type FolderState =
  | { status: 'unsupported' }
  | { status: 'none' }
  | { status: 'needs-permission'; name: string }
  | { status: 'ready'; name: string; handle: DirHandle };

export async function loadFolder(): Promise<FolderState> {
  if (!folderSupported()) return { status: 'unsupported' };
  const handle = await withTimeout(getSetting<PermissionHandle>(HANDLE_KEY), FOLDER_CHECK_MS, undefined);
  if (!handle) return { status: 'none' };
  const perm = await withTimeout(handle.queryPermission({ mode: 'readwrite' }), FOLDER_CHECK_MS, 'prompt' as Permission);
  return perm === 'granted' ? { status: 'ready', name: handle.name, handle } : { status: 'needs-permission', name: handle.name };
}

/** Ask again after a reload. Must run from a click. */
export async function reconnectFolder(): Promise<FolderState> {
  const handle = await getSetting<PermissionHandle>(HANDLE_KEY);
  if (!handle) return { status: 'none' };
  const perm = await withTimeout(handle.requestPermission({ mode: 'readwrite' }), RECONNECT_MS, 'hung' as const);
  if (perm === 'hung') throw new Error(NOT_ANSWERING);
  return perm === 'granted' ? { status: 'ready', name: handle.name, handle } : { status: 'needs-permission', name: handle.name };
}

/** Let the person pick the folder. Must run from a click. Returns null if they cancel. */
export async function pickFolder(): Promise<FolderState | null> {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker) return { status: 'unsupported' };
  try {
    const handle = await picker({ id: 'house-modeler-projects', mode: 'readwrite', startIn: 'documents' });
    await setSetting(HANDLE_KEY, handle);
    return { status: 'ready', name: handle.name, handle };
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null;
    throw e;
  }
}

export async function forgetFolder(): Promise<void> {
  await setSetting(HANDLE_KEY, undefined);
}
