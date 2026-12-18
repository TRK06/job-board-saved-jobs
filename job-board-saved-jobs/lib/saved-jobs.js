import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";

/** Stores saved job IDs in a JSON file, keeping mutations ordered per instance. */
export class SavedJobsStore {
  #filePath;
  #queue = Promise.resolve();

  constructor(filePath) {
    this.#filePath = resolve(filePath);
  }

  #run(operation) {
    const result = this.#queue.then(operation, operation);
    this.#queue = result.catch(() => {});
    return result;
  }

  async #readIds() {
    try {
      const contents = await readFile(this.#filePath, "utf8");
      const ids = JSON.parse(contents);
      if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
        throw new Error("Saved jobs file must contain an array of job IDs");
      }
      return [...new Set(ids)];
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }

  async #writeIds(ids) {
    await mkdir(dirname(this.#filePath), { recursive: true });
    const temporaryPath = `${this.#filePath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, `${JSON.stringify(ids, null, 2)}\n`, "utf8");
      await rename(temporaryPath, this.#filePath);
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => {});
      throw error;
    }
  }

  getIds() {
    return this.#run(() => this.#readIds());
  }

  add(jobId) {
    return this.#run(async () => {
      const ids = await this.#readIds();
      const alreadySaved = ids.includes(jobId);
      if (!alreadySaved) {
        ids.push(jobId);
        await this.#writeIds(ids);
      }
      return { alreadySaved };
    });
  }

  remove(jobId) {
    return this.#run(async () => {
      const ids = await this.#readIds();
      const updatedIds = ids.filter((id) => id !== jobId);
      const removed = updatedIds.length !== ids.length;
      if (removed) await this.#writeIds(updatedIds);
      return { removed };
    });
  }
}
