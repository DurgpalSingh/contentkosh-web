import { readStored, writeStored } from './deviceStorage';
import type { HighlightSnapshot } from './highlights';

export type HighlightSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const SAVE_DELAY_MS = 1200;

type HighlightSyncOptions = {
  /** Identifies the unsaved copy kept on this device. */
  storageKey: string;
  save: (snapshot: HighlightSnapshot) => Promise<unknown>;
  onStatus: (status: HighlightSaveStatus) => void;
};

/** Highlights changed on this device that the server has not confirmed yet. */
export function loadPendingHighlights(storageKey: string): HighlightSnapshot | null {
  return readStored<HighlightSnapshot>(storageKey);
}

/**
 * Saves highlights shortly after each change, one request at a time. Until the
 * server confirms them they are also kept on the device, so nothing is lost offline.
 */
export function createHighlightSync({ storageKey, save, onStatus }: HighlightSyncOptions) {
  let latest: HighlightSnapshot = { version: 2, pages: {} };
  let revision = 0;
  let savedRevision = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activeSave: Promise<boolean> | null = null;

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  /** Changes made while a request is on its way are sent by the next turn of the loop. */
  const sendChanges = async () => {
    while (savedRevision < revision) {
      const sendingRevision = revision;
      await save(latest);
      savedRevision = Math.max(savedRevision, sendingRevision);
    }
  };

  const saveUntilCurrent = (): Promise<boolean> => {
    onStatus('saving');
    return sendChanges().then(
      () => {
        writeStored(storageKey, null);
        onStatus('saved');
        return true;
      },
      (error: unknown) => {
        console.error('Failed to save PDF highlights:', error);
        onStatus('error');
        return false;
      }
    );
  };

  /** Saves now. Resolves to true when the server holds the latest highlights. */
  const flush = (): Promise<boolean> => {
    clearTimer();
    if (activeSave) return activeSave;
    if (savedRevision >= revision) return Promise.resolve(true);
    activeSave = saveUntilCurrent().finally(() => {
      activeSave = null;
    });
    return activeSave;
  };

  return {
    change(snapshot: HighlightSnapshot) {
      latest = snapshot;
      revision += 1;
      writeStored(storageKey, snapshot);
      onStatus('saving');
      clearTimer();
      timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    flush,
    hasUnsavedChanges: () => savedRevision < revision,
    /** Forgets unsaved changes, for when the user chooses to discard them. */
    discard() {
      clearTimer();
      savedRevision = revision;
      writeStored(storageKey, null);
    },
  };
}

export type HighlightSync = ReturnType<typeof createHighlightSync>;
