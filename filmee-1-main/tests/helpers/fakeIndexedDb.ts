type StoreData = Map<IDBValidKey, unknown>;

interface FakeDatabaseData {
  stores: Map<string, StoreData>;
}

const databases = new Map<string, FakeDatabaseData>();

function fireRequest<T>(operation: () => T): IDBRequest<T> {
  const request: Record<string, unknown> = {
    onsuccess: null,
    onerror: null,
    result: undefined,
    error: null,
  };

  queueMicrotask(() => {
    try {
      request.result = operation();
      (request.onsuccess as EventListener | null)?.call(request, new Event("success"));
    } catch (error) {
      request.error = error;
      (request.onerror as EventListener | null)?.call(request, new Event("error"));
    }
  });

  return request as unknown as IDBRequest<T>;
}

function createDatabase(name: string, data: FakeDatabaseData): IDBDatabase {
  const database = {
    objectStoreNames: {
      contains: (storeName: string) => data.stores.has(storeName),
    },
    createObjectStore: (storeName: string) => {
      if (!data.stores.has(storeName)) data.stores.set(storeName, new Map());
      return {};
    },
    transaction: (storeName: string) => ({
      onabort: null,
      objectStore: () => {
        const store = data.stores.get(storeName);
        if (!store) throw new Error(`Object store ${storeName} does not exist`);
        return {
          get: (key: IDBValidKey) => fireRequest(() => store.get(key)),
          put: (value: { userId?: IDBValidKey }) => fireRequest(() => {
            if (value.userId === undefined) throw new Error("Missing userId key");
            store.set(value.userId, structuredClone(value));
            return value.userId;
          }),
          delete: (key: IDBValidKey) => fireRequest(() => {
            store.delete(key);
            return undefined;
          }),
        };
      },
    }),
    close: () => undefined,
    name,
  };

  return database as unknown as IDBDatabase;
}

export function installFakeIndexedDb(): void {
  const indexedDb = {
    open: (name: string) => {
      const request: Record<string, unknown> = {
        onsuccess: null,
        onerror: null,
        onblocked: null,
        onupgradeneeded: null,
        result: undefined,
        error: null,
      };

      queueMicrotask(() => {
        const isNew = !databases.has(name);
        const data = databases.get(name) ?? { stores: new Map<string, StoreData>() };
        databases.set(name, data);
        request.result = createDatabase(name, data);
        if (isNew) {
          (request.onupgradeneeded as EventListener | null)?.call(request, new Event("upgradeneeded"));
        }
        (request.onsuccess as EventListener | null)?.call(request, new Event("success"));
      });

      return request as unknown as IDBOpenDBRequest;
    },
  };

  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: indexedDb,
  });
}

export function resetFakeIndexedDb(): void {
  databases.clear();
}
