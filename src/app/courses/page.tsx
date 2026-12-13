import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
export default async function Catalog() {
  redirect((await getSession()) ? "/learn/courses" : "/");
}
