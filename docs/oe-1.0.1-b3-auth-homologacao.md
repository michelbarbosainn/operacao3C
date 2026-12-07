# OE 1.0.1-B.3 — Autenticação em homologação

Data: 2026-12-06. Ambiente exclusivo: operacao3C-homolog.

## Evidências
- 95 funções públicas; 0 executáveis por anon ou authenticated (B.2); 81 executáveis por service_role (B.3).
- 72 tabelas com RLS e sem acesso direto anon/authenticated (B.2).
- 3 registros fictícios auth.users; 0 emails confirmados, identidades ou sessões.
- 0 buckets e 0 tabelas públicas publicadas no Realtime.

## Critérios pendentes
1. Criar contas de teste pelo Auth Admin oficial, com emails distintos dos fixtures; não manipular senhas via SQL. Vincular UUIDs à autorização de homologação e revisar a regra administrativa sem copiar credenciais reais.
2. Verificar isolamento de Preview, Edge, cron, segredos e integrações antes de liberar RPCs.
3. Revisar grants de service_role e conceder somente RPCs necessárias aos testes; registrar rollback.
4. Testar sessões reais: anônimo, autenticado não autorizado, operador, administrador. Verificar consultas, SAC, programação, protocolos e financeiro, incluindo negação de ações administrativas ao operador.
5. Reexecutar Advisor e registrar evidências de regressão.

Referência: https://supabase.com/docs/reference/javascript/auth-admin-createuser

Status: parcial, bloqueado por ausência de ferramenta Auth Admin no conector atual. Nenhuma alteração de banco ou publicação realizada nesta etapa. Não considerar autenticação real ou autorização por perfil homologadas.
