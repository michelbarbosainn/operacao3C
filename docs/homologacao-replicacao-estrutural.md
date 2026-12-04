# Replicação estrutural — homologação

Produção: somente leitura. Homologação: operacao3C-homolog (`sinytzdvqrgztwxcvccd`).

## Evidências
Comparação por MD5 das definições de catálogo: 72 tabelas (RLS e force RLS), 623 colunas, 207 constraints, 107 índices, 39 sequências (parâmetros, não valores correntes), 93 funções, 6 triggers. Definições coincidem exceto defaults de recipient em pcd_v91_email_queue e pcd_v92_outbox, omitidos intencionalmente. 20 políticas public comparadas por igualdade das definições.

## Isolamento
72 tabelas RLS; zero tabelas ou funções public com privilégios verificados para anon/authenticated; zero auth.users, buckets e tabelas public em publications. Funções de integração têm EXECUTE revogado também de service_role. Não foram copiados dados reais nem credenciais.

## Pendências
Exportar scripts de migração para repositório; revisar grants e SECURITY DEFINER; criar usuários fictícios e storage isolado; preparar dados sintéticos e calendário; testar dependências e regras financeiras, concorrência, integrações simuladas; configurar Preview fail-closed; aplicar e testar A3.2 somente em homologação; A4 Realtime; aprovação explícita antes de produção. Igualdade estrutural não equivale a homologação funcional. Nenhuma alteração em main.
