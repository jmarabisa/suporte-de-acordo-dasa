import { redirect } from "next/navigation";

export default function Home({ searchParams }: { searchParams: Record<string, string> }) {
  const qs = new URLSearchParams();
  for (const k of ["as", "as_grupo"]) if (searchParams[k]) qs.set(k, searchParams[k]);
  redirect("/casos" + (qs.toString() ? `?${qs}` : ""));
}
