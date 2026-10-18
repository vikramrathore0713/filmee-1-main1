export function predictStore(seed: Record<string, any> = {}) {
  const records = new Map<string, any>(Object.entries(structuredClone(seed)));
  let chain = Promise.resolve();
  const queries: string[] = [];
  const db: any = {
    doc: (path: string) => ({
      path,
      id: path.split("/").at(-1),
      get: async () => ({
        id: path.split("/").at(-1),
        exists: records.has(path),
        data: () => structuredClone(records.get(path)),
      }),
    }),
    collection: (path: string) => {
      const orders: any[] = [];
      let limit = Infinity,
        after: any[] | undefined;
      const query: any = {
        aggregate: (fields: Record<string, any>) => ({ get: async () => {
          const result = await query.get();
          const data = Object.fromEntries(Object.entries(fields).map(([key, field]) => {
            const values = result.docs.map((doc: any) => doc.data()[field._field])
              .filter((value: any) => typeof value === "number");
            return [key, field.aggregateType === "count" ? result.size :
              values.length ? values.reduce((sum: number, value: number) => sum + value, 0) / values.length : null];
          }));
          return { data: () => data };
        } }),
        orderBy: (field: any, direction: string) => {
          orders.push([
            typeof field === "string" ? field : "__name__",
            direction,
          ]);
          return query;
        },
        limit: (value: number) => {
          limit = value;
          return query;
        },
        startAfter: (...values: any[]) => {
          after = values;
          return query;
        },
        get: async () => {
          queries.push(path);
          let docs = [...records]
            .filter(
              ([key]) =>
                key.startsWith(path + "/") &&
                key.slice(path.length + 1).split("/").length === 1,
            )
            .map(([key, value]) => ({
              id: key.split("/").at(-1)!,
              data: () => structuredClone(value),
            }));
          const values = (doc: any) =>
            orders.map(([field]) =>
              field === "__name__" ? doc.id : doc.data()[field],
            );
          const compare = (a: any[], b: any[]) => {
            for (let i = 0; i < orders.length; i++) {
              const sign = a[i] < b[i] ? -1 : a[i] > b[i] ? 1 : 0;
              if (sign) return orders[i][1] === "desc" ? -sign : sign;
            }
            return 0;
          };
          docs.sort((a, b) => compare(values(a), values(b)));
          if (after)
            docs = docs.filter((doc) => compare(values(doc), after!) > 0);
          docs = docs.slice(0, limit);
          return { docs, size: docs.length, empty: !docs.length };
        },
      };
      return query;
    },
    batch: () => {
      const paths: string[] = [];
      return {
        delete: (ref: any) => paths.push(ref.path),
        commit: async () => {
          paths.forEach((path) => records.delete(path));
        },
      };
    },
    recursiveDelete: async (ref: any) => {
      for (const path of records.keys())
        if (path === ref.path || path.startsWith(ref.path + "/"))
          records.delete(path);
    },
    runTransaction: (fn: any) => {
      const work = chain.then(async () => {
        const writes: any[] = [];
        const result = await fn({
          get: (ref: any) => ref.get(),
          set: (ref: any, value: any) =>
            writes.push([ref.path, structuredClone(value)]),
        });
        for (const [path, value] of writes) records.set(path, value);
        return result;
      });
      chain = work.catch(() => {});
      return work;
    },
  };
  return { db, records, queries };
}
