import assert from "node:assert/strict";
import test from "node:test";
import {
  getSignedImageUrls,
  SIGN_BATCH_SIZE,
} from "../src/lib/product-images.ts";

test("more than 1000 image paths are signed in batches, not rejected", async () => {
  const batches: number[] = [];
  const supabase = {
    storage: {
      from: () => ({
        async createSignedUrls(paths: string[]) {
          batches.push(paths.length);
          // Supabase Storage rejects a request with more than 1000 paths.
          if (paths.length > 1000)
            return { data: null, error: new Error("body/paths must NOT have more than 1000 items") };
          return {
            data: paths.map((path) => ({ path, signedUrl: `signed:${path}`, error: null })),
            error: null,
          };
        },
      }),
    },
  };
  const paths = Array.from({ length: 1044 }, (_, i) => `p${i}/thumb.webp`);
  const urls = await getSignedImageUrls(supabase as never, paths);
  assert.equal(urls.size, 1044);
  assert.equal(urls.get("p1043/thumb.webp"), "signed:p1043/thumb.webp");
  assert.ok(batches.every((size) => size <= SIGN_BATCH_SIZE));
  assert.deepEqual(batches, [500, 500, 44]);
});
