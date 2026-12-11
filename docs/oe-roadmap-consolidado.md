# INNOVA TMS — Operational Excellence

## Roadmap consolidado — 2026-12-11

- OE 1.0 Foundation: concluir B.4.4–B.4.7, auditoria financeira, baseline de performance, UX e relatório. Guard de homologação deve falhar fechado; não mesclar configuração de teste na main.
- OE 1.1 Performance: medir p95, LCP, INP; paginação e filtros no banco; atualização incremental, concorrência, reconexão e regressão.
- OE 1.2 Financeiro: cálculo autoritativo no servidor, ledger paralelo reconciliado centavo a centavo, adiantamentos avulsos inclusive acima de 50% até saldo disponível, parciais, estornos compensatórios, idempotência, comprovantes opcionais com pendência documental. Não embarcou não gera financeiro.
- OE 1.3 UX: desktop preservado, cartões mobile, navegação e filtros; testar Safari/iPhone e desktop.
- OE 2.0 Torre de Controle: fila de exceções somente leitura inicialmente, links filtrados, escopo por usuário, indicadores com denominadores e datas explícitos.
- OE 2.1 SAC: motivos NÃO DEU TEMPO e FORA DE ROTA já cadastrados em produção; classificação de responsabilidade confirmada na tratativa, sem imputação automática ao motorista.
- OE 2.2 Programação: sugestões explicáveis, disponibilidade persistente, perfil compatível, região, continuidade, custo; decisão humana.
- OE 2.3 Analytics: taxa de embarque, conclusão, primeira tentativa, OTIF quando houver dados suficientes, GM, aging, custos e margem direta; drill-down e reconciliação.
- OE 3.0 Automação: Gmail idempotente, notas sem plano, alertas e canhotos; integrações simuladas em homologação.
- OE 4.0 Multioperações: desenho de segregação por cliente e unidade antes de qualquer migração; preservar regras comerciais específicas.

## Gates
1. Reconciliar main e branch de estabilidade sem perder Gmail ou melhorias recentes.
2. Confirmar isolamento do Preview, autenticação real e permissões seletivas; nenhuma credencial administrativa no frontend.
3. Testes SQL, concorrência real, interface e regressão financeira; dados fictícios.
4. Evidências versionadas, rollback seguro e aprovação explícita antes de produção.

Metas propostas, não medidas: p95 pesquisa <=800 ms, edição <=1 s, LCP <=2.5 s, INP <=200 ms; reduzir tempo de tarefas em 30% e erros em 50% após baseline.

Status: planejamento consolidado; não implica implementação ou homologação das funcionalidades. Foundation B.4.3 implementada mas não validada em navegador; chave pública de homologação e Preview isolado pendentes. Próxima entrega B.4.4.
