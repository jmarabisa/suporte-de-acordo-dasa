/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite (Postgres embutido do modo demo) carrega arquivos .wasm em runtime: fica fora do bundle.
  // pdfkit lê as métricas de fonte (.afm) do próprio node_modules em runtime: empacotado pelo webpack, o caminho quebra
  // (ENOENT, achado no app da Verzani em 23/09/2026).
  experimental: { serverComponentsExternalPackages: ["@electric-sql/pglite", "pdfkit"] },
};
module.exports = nextConfig;
