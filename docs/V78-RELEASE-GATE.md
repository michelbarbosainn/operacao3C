# INNOVA — V7.8 Enterprise Reliability | V8.0 gate
Data: 26/12/2026. Auditoria inicial somente leitura; nenhum acesso ou dado foi alterado.

## Testes e deploy
- Executar `node tests/run-regression.mjs` (inclui navegador Playwright).
- `node tests/run-regression.mjs --unit` exclui explicitamente o navegador e não substitui QA mobile/desktop.
- Verificar Vercel preview, status de checks e produção. Validar sessão autenticada em ambiente de homologação, cada perfil de acesso, cada filial, nota por plano e fluxos de escrita usando dados de teste.
- Os testes legados foram alinhados ao período de mês completo já implementado e à contribuição direta preliminar de Londrina; não houve alteração de cálculo.
- Não publicar V8.0 como homologada enquanto a matriz de acessos, a recuperação/backup e os fluxos autenticados críticos não tiverem evidência.

## Segurança e recuperação
Antes da aprovação empresarial: revisar os advisors no painel privado do projeto, inventariar privilégios e dependências das RPCs, testar a matriz de acessos por filial em homologação, validar integrações e simular restauração de backup em cópia isolada. Não revogar privilégios em massa nem afrouxar RLS. Resultados detalhados da auditoria devem ficar fora do repositório público.

## Pontos restantes para V8.0
- Torre: contagens confiáveis de ocorrências, canhotos e custos no mesmo escopo.
- Visão 360°: auditoria de eventos com data/hora real e vínculo ao fechamento; sem inferir entrega ou quitação.
- Inteligência: métricas históricas comparáveis, custos por motorista e projeções com cobertura explícita.
- Busca: clientes e demais cadastros, em escopo autorizado.
- QA autenticado, matriz de permissões e recuperação verificada.
