/** Gives up on a promise after `ms`, so a slow optional service can't hold up a request. */
export const within = <T>(ms: number, work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`took too long (${ms} ms)`)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
};
