import { rota } from "@/lib/api";
import * as g from "@/lib/grupos";
import { isDemoMode } from "@/lib/config";

export const dynamic = "force-dynamic";
export const GET = rota(async (_req, u) => ({
  email: u.email, nome: u.nome, grupo: u.grupo, grupoReal: u.grupoReal, demo: isDemoMode(),
  permissoes: {
    validar: g.podeValidar(u.grupo), corrigir: g.podeCorrigir(u.grupo), liberarAlcada: g.podeLiberarAlcada(u.grupo),
    aprovarAlcada: g.podeAprovarAlcada(u.grupo), editarNegociacao: g.podeEditarNegociacao(u.grupo),
    auditoria: g.podeVerAuditoria(u.grupo), politica: g.podeConfigurarPolitica(u.grupo), sincronizar: g.podeSincronizar(u.grupo),
    processar: g.podeProcessar(u.grupo), corrigirAudiencia: g.podeCorrigirAudiencia(u.grupo),
  },
}));
