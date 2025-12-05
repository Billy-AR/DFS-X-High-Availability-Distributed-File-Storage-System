import { Pool, QueryResult } from "pg";

const pool = new Pool({
  user: process.env.DB_USER || "user",
  host: process.env.DB_HOST || "localhost",
  database: process.env.DB_NAME || "dbname",
  password: process.env.DB_PASSWORD || "password",
  port: parseInt(process.env.DB_PORT || "5432"),
});

export class Database {
  // Method untuk query SELECT biasa
  public async query<T>(text: string, params?: any[]): Promise<T[]> {
    const client = await pool.connect();
    try {
      const res: QueryResult = await client.query(text, params);
      return res.rows;
    } finally {
      client.release();
    }
  }

  // Method helper untuk INSERT (mengembalikan hasil insert)
  public async insert(table: string, data: Record<string, any>): Promise<any> {
    const keys = Object.keys(data);
    const values = Object.values(data);

    const columns = keys.join(", ");
    // Buat placeholder $1, $2, dst
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(", ");

    const queryText = `INSERT INTO "${table}" (${columns}) VALUES (${placeholders}) RETURNING *`;

    const result = await this.query<any>(queryText, values);
    return result[0];
  }

  // Method helper untuk UPDATE
  public async update(table: string, data: Record<string, any>, where: Record<string, any>): Promise<any> {
    const updates = Object.keys(data).map((key, i) => `"${key}" = $${i + 1}`);
    const values = Object.values(data);

    const whereClause = Object.keys(where)
      .map((key, i) => `"${key}" = $${values.length + i + 1}`)
      .join(" AND ");
    const whereValues = Object.values(where);

    const queryText = `UPDATE "${table}" SET ${updates.join(", ")} WHERE ${whereClause} RETURNING *`;

    const result = await this.query<any>(queryText, [...values, ...whereValues]);
    return result[0];
  }

  public async testConnection(): Promise<boolean> {
    try {
      const client = await pool.connect();
      client.release();
      console.log(`Connected to database at ${process.env.DB_HOST}`);
      return true;
    } catch (err) {
      console.error("Database connection failed:", err);
      return false;
    }
  }
}
