export function terms(question) {
  const words =
    question
      .normalize("NFKC")
      .toLowerCase()
      .match(/[a-z0-9]+|[\p{Script=Han}]+/gu) ?? [];
  const tokens = words.flatMap((w) =>
    /^[a-z0-9]/.test(w)
      ? [w]
      : Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)),
  );
  return [...new Set(tokens)].slice(0, 64);
}

export function cards(rows) {
  const sources = [],
    references = {};
  for (const { kind, original_id, sku, title, body } of rows.slice(0, 20)) {
    const id = "S" + (sources.length + 1);
    sources.push({ id, title, text: body });
    references[id] = {
      kind,
      originalId: original_id,
      sku: sku?.trim() || null,
      href: "#" + kind + "-" + encodeURIComponent(original_id),
    };
  }
  return { sources, references };
}

export function vector(values) {
  if (
    values.length !== 384 ||
    !values.every(Number.isFinite) ||
    !values.some(Boolean)
  )
    throw Error("無效的 E5 向量");
  return JSON.stringify(Array.from(values));
}

// Run only on a trusted local writer connection with a scoped user context.
export async function sync(db, inventory, model) {
  const { rows } = await db.query(
    `select d.* from private.rag_documents d
    left join private.rag_vectors v on (v.inventory_id,v.kind,v.original_id,v.content_version,v.model)=
      (d.inventory_id,d.kind,d.original_id,d.content_version,$2)
    where d.inventory_id=$1
    and v.embedding is null order by d.kind,d.original_id limit 8`,
    [inventory, model.version],
  );
  if (!rows.length) return 0;
  const inputs = rows.map((r) => "passage: " + r.title + "\n" + r.body);
  let batch;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      batch = (await model.encode(inputs)).map(vector);
      if (batch.length !== rows.length) throw Error("向量筆數錯誤");
      break;
    } catch (error) {
      if (attempt) throw error;
    }
  }
  for (const [i, r] of rows.entries()) {
    await db.query(
      `insert into private.rag_vectors
      select inventory_id,kind,original_id,$4,content_version,$6::extensions.vector
      from private.rag_documents where inventory_id=$1 and kind=$2 and original_id=$3 and content_version=$5
      on conflict(inventory_id,kind,original_id,model) do update
      set embedding=excluded.embedding,content_version=excluded.content_version`,
      [
        inventory,
        r.kind,
        r.original_id,
        model.version,
        r.content_version,
        batch[i],
      ],
    );
  }
  return rows.length;
}

export async function search(db, inventory, question, model, signal) {
  signal?.throwIfAborted();
  const tokens = terms(question);
  let q = null;
  if (model && tokens.length) {
    try {
      q = vector((await model.encode(["query: " + question], signal))[0]);
    } catch {
      q = null;
    }
  }
  signal?.throwIfAborted();
  const { rows } = await db.query(
    "select * from public.rag_search($1,$2,$3,$4)",
    [inventory, tokens, model?.version ?? null, q],
  );
  return {
    mode: rows.some((r) => r.semantic) ? "混合搜尋" : "純文字搜尋",
    ...cards(rows),
  };
}

// Run under the current user's role immediately before returning a response.
// Discard the entire response if a cited passage changed or became inaccessible.
export async function stillCurrent(db, inventory, result) {
  const requested = result.sources.map((s) => ({
    kind: result.references[s.id].kind,
    original_id: result.references[s.id].originalId,
    title: s.title,
    body: s.text,
  }));
  const { rows } = await db.query(
    `select count(*)::int as matches
    from jsonb_to_recordset($2::jsonb) r(kind text,original_id text,title text,body text)
    join private.rag_documents d using(kind,original_id,title,body)
    where d.inventory_id=$1`,
    [inventory, JSON.stringify(requested)],
  );
  return rows[0].matches === requested.length;
}
