// API da pesquisa: guarda uma resposta por colaborador no Netlify Blobs.
// GET  /api/respostas  -> lista todas as respostas
// POST /api/respostas  -> grava ou atualiza a resposta do colaborador (chave = nome normalizado)
// DELETE /api/respostas?nome=...  -> apaga uma resposta (exige o cabeçalho x-admin-key = variável ADMIN_KEY)
// DELETE /api/respostas?todas=1   -> apaga todas as respostas (mesma exigência)
import { getStore } from "@netlify/blobs";

const NEC = ["Sim", "Às vezes", "Não"];
const TIPOS = ["AS-IS", "TO-BE", "Entendimento"];

const chave = (nome) =>
  nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, "").trim().replace(/\s+/g, "-");

const numero = (v, min, max) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error("valor fora do intervalo");
  return n;
};

export default async (req) => {
  const store = getStore("pesquisa-desenho-bpmn");

  if (req.method === "GET") {
    const { blobs } = await store.list();
    const rows = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
    return Response.json(rows.filter(Boolean), { headers: { "cache-control": "no-store" } });
  }

  if (req.method === "POST") {
    let d;
    try { d = await req.json(); } catch { return Response.json({ erro: "JSON inválido" }, { status: 400 }); }
    try {
      const nome = String(d.nome || "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (nome.split(" ").length < 2) throw new Error("Informe nome e sobrenome");
      if (!NEC.includes(d.nec)) throw new Error("Resposta da pergunta 1 inválida");
      const tipos = Array.isArray(d.tipos) ? d.tipos.filter((t) => TIPOS.includes(t)) : [];
      const reg = {
        nome,
        nec: d.nec,
        qtd: numero(d.qtd, 0, 50),
        tipos,
        hh: numero(d.hh, 0, 200),
        mm: numero(d.mm, 0, 59),
        atualizado: Date.now(),
      };
      const k = chave(nome);
      if (!k) throw new Error("Nome inválido");
      await store.setJSON(k, reg);
      return Response.json({ ok: true });
    } catch (e) {
      return Response.json({ erro: e.message || "Dados inválidos" }, { status: 400 });
    }
  }

  if (req.method === "DELETE") {
    const senha = (typeof Netlify !== "undefined" && Netlify.env.get("ADMIN_KEY")) || process.env.ADMIN_KEY;
    if (!senha) return Response.json({ erro: "Senha de administrador não configurada no Netlify (ADMIN_KEY)" }, { status: 500 });
    if (req.headers.get("x-admin-key") !== senha) return Response.json({ erro: "Senha de administrador incorreta" }, { status: 401 });
    const url = new URL(req.url);
    if (url.searchParams.get("todas") === "1") {
      const { blobs } = await store.list();
      await Promise.all(blobs.map((b) => store.delete(b.key)));
      return Response.json({ ok: true, apagadas: blobs.length });
    }
    const k = chave(url.searchParams.get("nome") || "");
    if (!k) return Response.json({ erro: "Informe o nome" }, { status: 400 });
    await store.delete(k);
    return Response.json({ ok: true, apagadas: 1 });
  }

  return new Response("Método não permitido", { status: 405 });
};

export const config = { path: "/api/respostas" };
