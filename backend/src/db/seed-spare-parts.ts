import { pool } from '../config/database';
import { seedSparePartTemplates, seedWorkshopSpareParts } from '../features/spare-part/spare-part.seed';

/**
 * Idempotent seed script for spare part templates and initial spare parts on existing APPROVED workshops
 * that do not yet have any spare parts.
 */
async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const templates = await seedSparePartTemplates(client);
    const { rows: workshops } = await client.query<{ id: string; name: string; vehicle_types: string[] }>(
      `SELECT id, name, vehicle_types::text[] AS vehicle_types
       FROM workshops
       WHERE status = 'APPROVED'
       ORDER BY created_at ASC`,
    );
    let totalParts = 0;
    let workshopsSeeded = 0;
    for (const [i, w] of workshops.entries()) {
      const added = await seedWorkshopSpareParts(client, w.id, w.vehicle_types, templates, i);
      if (added > 0) {
        totalParts += added;
        workshopsSeeded++;
      }
    }
    await client.query('COMMIT');
    console.log(`Spare parts seed complete: ${templates.length} templates ready, ${totalParts} spare parts added across ${workshopsSeeded} workshop(s).`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
