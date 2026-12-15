import { db } from "@/db";

// App and schema can roll out separately. Only cache success: a migration
// should restore the pages on the next request, without restarting Next.
let ready = false;
export async function examScheduleReady() {
  if (!ready) {
    const result = await db.$client.execute(
      `select count(*) as n from pragma_table_info('exams') where name in ('starts_at','ends_at')`,
    );
    ready = Number(result.rows[0].n) === 2;
  }
  return ready;
}
