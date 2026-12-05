import { getDatabase } from './db';
import type { Supermarket } from '../../types/entities';

interface SupermarketRow {
  id: string;
  name: string;
  logo_key: string;
}

function rowToSupermarket(row: SupermarketRow): Supermarket {
  return { id: row.id, name: row.name, logoKey: row.logo_key };
}

export class SqliteSupermarketRepository {
  async getAll(): Promise<Supermarket[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<SupermarketRow>('SELECT * FROM supermarkets ORDER BY name ASC;');
    return rows.map(rowToSupermarket);
  }

  async upsert(supermarket: Supermarket): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO supermarkets (id, name, logo_key)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, logo_key=excluded.logo_key;`,
      [supermarket.id, supermarket.name, supermarket.logoKey],
    );
  }
}

export const sqliteSupermarketRepository = new SqliteSupermarketRepository();
