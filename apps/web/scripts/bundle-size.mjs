import { build } from "vite";
import { gzipSync } from "node:zlib";

// Medición compartida por analyze:bundle y check:bundle (docs/bundle-performance.md).
// Compila en memoria con la configuración de producción: no escribe en dist.
// «Inicial» = las entradas y todo lo que importan estáticamente (sin import()).
// Gzip con node:zlib y su configuración predeterminada.
export async function measureBundle() {
  const result = await build({ logLevel: "silent", build: { write: false } });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap(result => result.output);
  const chunks = outputs.filter(item => item.type === "chunk");
  const byName = new Map(chunks.map(chunk => [chunk.fileName, chunk]));
  const initial = new Set();
  function visit(name) {
    if (initial.has(name)) return;
    initial.add(name);
    for (const dependency of byName.get(name)?.imports ?? []) visit(dependency);
  }
  for (const chunk of chunks.filter(chunk => chunk.isEntry)) visit(chunk.fileName);
  const withoutSourceMap = code => code.replace(/\n?\/\/# sourceMappingURL=.*(?:\n|$)/g, "");
  const measured = chunks.map(chunk => ({ file: chunk.fileName, initial: initial.has(chunk.fileName),
    bytes: Buffer.byteLength(withoutSourceMap(chunk.code)), gzip: gzipSync(withoutSourceMap(chunk.code)).length }));
  const modules = chunks.flatMap(chunk => Object.entries(chunk.modules).map(([name, info]) => ({
    name: name.replaceAll("\\", "/").split("/CONMEBOL/").pop(), renderedBytes: info.renderedLength ?? 0,
  }))).sort((a, b) => b.renderedBytes - a.renderedBytes);
  const initialChunks = measured.filter(chunk => chunk.initial);
  return {
    chunks: measured,
    initialBytes: initialChunks.reduce((total, chunk) => total + chunk.bytes, 0),
    initialGzip: initialChunks.reduce((total, chunk) => total + chunk.gzip, 0),
    totalBytes: measured.reduce((total, chunk) => total + chunk.bytes, 0),
    largestModules: modules.slice(0, 25),
  };
}
