import { execFile } from "node:child_process";
import { promisify } from "node:util";

export function localModel(revision) {
  if (!revision) return null;
  if (!/^[0-9a-f]{40}$/.test(revision))
    throw Error("E5_REVISION 須為完整 commit SHA");
  const name = "intfloat/multilingual-e5-small";
  return {
    version: name + "@" + revision,
    async encode(inputs, signal) {
      signal?.throwIfAborted();
      const processResult = promisify(execFile)(
        "python3",
        [
          "-c",
          `
import json, sys
from sentence_transformers import SentenceTransformer
model = SentenceTransformer(sys.argv[1], revision=sys.argv[2], local_files_only=True, device="cpu")
assert model.get_sentence_embedding_dimension() == 384
print(json.dumps(model.encode(json.load(sys.stdin), normalize_embeddings=True).tolist()))
`,
          name,
          revision,
        ],
        {
          signal,
          timeout: 10000,
          env: { ...process.env, HF_HUB_OFFLINE: "1" },
        },
      );
      processResult.child.stdin
        .on("error", () => {})
        .end(JSON.stringify(inputs));
      return JSON.parse((await processResult).stdout);
    },
  };
}
