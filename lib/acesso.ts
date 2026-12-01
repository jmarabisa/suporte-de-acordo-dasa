import { detalheCaso, buscarCaso, ErroNegocio } from "./repo";
import type { UsuarioAtual } from "./auth";

/** A Dasa só enxerga caso que já foi liberado para ela; para os outros grupos o caso "não existe". */
export async function casoVisivel(usuario: UsuarioAtual, id: string) {
  const caso = await buscarCaso(id);
  if (!caso || (usuario.grupo === "dasa" && caso.estagio !== "dasa")) throw new ErroNegocio("Caso não encontrado.");
  return caso;
}
export { detalheCaso };
