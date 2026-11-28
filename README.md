# einas_dashboard

INAS, IP — Sistema de Monitoria de Pagamentos (painel web ligado à base de dados Oracle do e-INAS).

## Estrutura
- `client/` — Frontend (React + Vite)
- `server/` — Backend / API (Node.js + Express + oracledb em modo Thin)
- `gerar-deploy.mjs` — Gera o pacote de implantação na pasta `deploy/`
- `baixar-node-linux.mjs` — Obtém o Node.js portátil para Linux x64 (embutido no pacote)

## Desenvolvimento
```bash
npm run install:all
cp server/.env.example server/.env   # ajustar dados da base de dados Oracle
npm run dev:server                   # API em http://localhost:8762
npm run dev:client                   # Frontend em http://localhost:5173
```

## Gerar pacote para servidor Linux
```bash
npm run deploy:linux
```
Resultado: `deploy/inas-monitoria-pagamentos-linux-x64.tar.gz` (auto-contido, inclui Node.js portátil).
No servidor: descompactar, editar `config.env` e executar `./iniciar.sh` (porta 8762).
