import type { Database } from "../db/connection";

// ENT-034 パーツ（DD-03 `design_part`）と ENT-035 パーツの実例（`design_part_example`）の読み書き
// （DD-01 M22。DD-02 FN-070、FN-071。CR-045）。

export type DesignPartGroupValue = "section" | "element";

export interface DesignPartValues {
  partKey: string;
  nameJa: string;
  nameEn: string;
  description: string;
  group: DesignPartGroupValue;
  order: number;
  examples: {
    entryKey: string;
    title: string;
    url: string;
    image: { type: string; data: Uint8Array };
  }[];
}

export interface DesignPartExampleRow {
  position: number;
  entryKey: string;
  entryId: number | null;
  title: string;
  url: string;
}

export interface DesignPartRow {
  partKey: string;
  nameJa: string;
  nameEn: string;
  description: string;
  group: DesignPartGroupValue;
  order: number;
  updatedAt: string;
  examples: DesignPartExampleRow[];
}

// パーツを作るか置き換える。実例は全部入れ替える（送った順に 1 から番号を振る）。作ったら真。
export function upsertDesignPartRow(
  db: Database,
  values: DesignPartValues,
  now: string,
): boolean {
  const existing = db
    .prepare("SELECT 1 FROM design_part WHERE part_key = ?")
    .get(values.partKey);
  if (existing === undefined) {
    db.prepare(
      `INSERT INTO design_part (part_key, name_ja, name_en, description, part_group, sort_order,
         received_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      values.partKey,
      values.nameJa,
      values.nameEn,
      values.description,
      values.group,
      values.order,
      now,
      now,
    );
  } else {
    db.prepare(
      `UPDATE design_part SET name_ja = ?, name_en = ?, description = ?, part_group = ?,
         sort_order = ?, updated_at = ?
        WHERE part_key = ?`,
    ).run(
      values.nameJa,
      values.nameEn,
      values.description,
      values.group,
      values.order,
      now,
      values.partKey,
    );
    db.prepare("DELETE FROM design_part_example WHERE part_key = ?").run(
      values.partKey,
    );
  }
  const insert = db.prepare(
    `INSERT INTO design_part_example (part_key, position, entry_key, title, url, image_type, image)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  values.examples.forEach((example, index) => {
    insert.run(
      values.partKey,
      index + 1,
      example.entryKey,
      example.title,
      example.url,
      example.image.type,
      example.image.data,
    );
  });
  return existing === undefined;
}

// 並びの順（同じなら名前の順）に全部（DD-02 FN-071 手順 2）。実例は番号の順で、画像の中身は読まない。
export function listDesignPartRows(db: Database): DesignPartRow[] {
  const parts = db
    .prepare(
      `SELECT part_key, name_ja, name_en, description, part_group, sort_order, updated_at
         FROM design_part ORDER BY sort_order, part_key`,
    )
    .all();
  const examples = db
    .prepare(
      `SELECT x.part_key, x.position, x.entry_key, e.entry_id, x.title, x.url
         FROM design_part_example x LEFT JOIN design_entry e ON e.entry_key = x.entry_key
        ORDER BY x.part_key, x.position`,
    )
    .all();
  const byPart = new Map<string, DesignPartExampleRow[]>();
  for (const row of examples) {
    const key = String(row.part_key);
    const list = byPart.get(key) ?? [];
    list.push({
      position: Number(row.position),
      entryKey: String(row.entry_key),
      entryId:
        row.entry_id === null || row.entry_id === undefined
          ? null
          : Number(row.entry_id),
      title: String(row.title),
      url: String(row.url),
    });
    byPart.set(key, list);
  }
  return parts.map((row) => ({
    partKey: String(row.part_key),
    nameJa: String(row.name_ja),
    nameEn: String(row.name_en),
    description: String(row.description),
    group: row.part_group as DesignPartGroupValue,
    order: Number(row.sort_order),
    updatedAt: String(row.updated_at),
    examples: byPart.get(String(row.part_key)) ?? [],
  }));
}

export function findDesignPartImage(
  db: Database,
  partKey: string,
  position: number,
): { type: string; data: Uint8Array } | null {
  const row = db
    .prepare(
      `SELECT image_type, image FROM design_part_example
        WHERE part_key = ? AND position = ?`,
    )
    .get(partKey, position);
  if (row === undefined) return null;
  return { type: String(row.image_type), data: row.image as Uint8Array };
}
