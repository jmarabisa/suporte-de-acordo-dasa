import { rota } from "@/lib/api";
import { listarFila } from "@/lib/repo";
import { audienciasDaFila } from "@/lib/audiencia-repo";
import { veEstagioValidacao } from "@/lib/grupos";
import { templateId } from "@/lib/config";

export const dynamic = "force-dynamic";
export const GET = rota(async (_req, u) => ({
  casos: await audienciasDaFila(await listarFila(veEstagioValidacao(u.grupo) ? undefined : "dasa")),
  templateConfigurado: templateId() != null,
}));
