const DB_NAME = 'tiku_offline_queue_v1';
const STORE_NAME = 'dirty_flags';
const FALLBACK_PREFIX = 'tiku_dirty_flag_';
const RETRY_DELAYS_MS = [2000, 5000, 15000, 30000] as const;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function fallbackKey(userId: number): string {
  return `${FALLBACK_PREFIX}${userId}`;
}

export async function markDirty(userId: number): Promise<void> {
  const key = String(userId);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(Date.now(), key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('IDB put failed'));
      };
    });
  } catch {
    try {
      localStorage.setItem(fallbackKey(userId), String(Date.now()));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export async function clearDirty(userId: number): Promise<void> {
  const key = String(userId);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('IDB delete failed'));
      };
    });
  } catch {
    // Fall through to clear localStorage fallback too
  }
  try {
    localStorage.removeItem(fallbackKey(userId));
  } catch {
    // Ignore storage errors
  }
}

export async function isDirty(userId: number): Promise<boolean> {
  const key = String(userId);
  try {
    const db = await openDb();
    const val = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        resolve(req.result);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('IDB get failed'));
      };
    });
    if (val !== undefined) return true;
  } catch {
    // Fall through to localStorage
  }
  try {
    return localStorage.getItem(fallbackKey(userId)) !== null;
  } catch {
    return false;
  }
}

export function getRetryDelayMs(attempt: number): number {
  const idx = Math.min(Math.max(0, attempt), 3);
  return RETRY_DELAYS_MS[idx];
}
